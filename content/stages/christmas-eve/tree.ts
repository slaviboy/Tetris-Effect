import { BufferAttribute, Group, Matrix4, Mesh, Quaternion, Vector3, type Material } from 'three/webgpu';
import { attribute, dot, float, max, mix, normalize, sin, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { asShown, dotCloud, floatUniform, linear, modelCopies, modelKinds, seeded, z, type ComponentFactory, type CopyPlace, type ModelKind } from '@prismfall/sdk';
import { eveOf, f, inAir, nearLit, releaseEve, seenFrom, sideOf, snowOn, tick, v3, type F, type V3 } from './air';
import { lampLightOn, lampsOf } from './lamps';
import { groundAt } from './land';
import { cornersOf, dressed, meshesOf } from './models';
import { FLOOR, FLOOR_HIGH, TREE } from './place';

const schema = z.object({
  lamps: z.number().int().min(0).max(3000).default(1250),
  baubles: z.number().int().min(0).max(400).default(130),
  /** How much snow lies on its twigs. */
  snow: z.number().min(-1).max(1).default(-0.2),
});
type Params = z.infer<typeof schema>;

export const FILE = '/content/shared/creatures/norway-spruce.glb';
export const TRIM = '/content/shared/creatures/christmas-trim.glb';

const paint = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};
/** The colours of the lamps: gold, red, green, blue. */
const COLORS = ['#ffcf70', '#ff3322', '#46d964', '#4d86ff'] as const;

/** The Christmas tree: a real spruce twenty metres tall, with hundreds of lamps that go on from below as the run goes on, glass baubles, and at last its star. */
export const treeLayer: ComponentFactory<Params> = {
  type: 'christmasTree',
  version: 1,
  description: 'A great spruce in the snow, lit by hundreds of small lamps that go on row by row, with a star on its top.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const c = g.light.color;
    const brightness = floatUniform(1);
    /** All lamps together, and how much they tremble: for the music. */
    const lights = floatUniform(1);
    const twinkle = floatUniform(0.25);
    const presence = floatUniform(1);
    const group = new Group();
    group.name = 'tree';
    const [gltf, trim] = await Promise.all([ctx.assets.loadGLTF(FILE), ctx.assets.loadGLTF(TRIM)]);
    const root = gltf.scene as never as Parameters<typeof meshesOf>[0];
    const meshes = meshesOf(root);
    const corners = meshes.map((m) => cornersOf(m, root));
    const tall = corners.reduce((most, a) => {
      for (let i = 1; i < a.length; i += 3) most = Math.max(most, a[i]!);
      return most;
    }, 0);
    for (const a of corners) for (let i = 0; i < a.length; i++) a[i]! /= tall;
    const leaves = corners.filter((_, i) => /fol/i.test((meshes[i]!.material as Material).name));
    const all = new Float32Array(leaves.reduce((n, a) => n + a.length, 0));
    leaves.reduce((at, a) => (all.set(a, at), at + a.length), 0);
    const share = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const lamps = lampsOf(all, Math.round(p.lamps * share), share === 1 ? 0.0235 : 0.031);

    const foot = groundAt(TREE) - 0.25;
    const place = new Matrix4().compose(new Vector3(TREE.x, foot, TREE.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), TREE.yaw), new Vector3(TREE.high, TREE.high, TREE.high));
    /** 1 where the lamps at a height (share of the tree's) already burn. */
    const burns = (up: F): F => f(smoothstep(up.sub(0.012), up.add(0.012), g.lit));
    /** A light that runs up through the lamps after a block has landed. */
    const running = (up: F): F => f(smoothstep(0.13, 0, up.sub(g.runAt).abs()).mul(g.run));
    const upOf = (at: V3): F => f(at.y.sub(foot).div(TREE.high).clamp(0, 1));
    /** How bright a colour is now: they breathe against each other, slowly. */
    const breath = [0, 1, 2, 3].map((k) => f(sin(g.time.mul(0.9 + k * 0.23).add(k * 1.7)).mul(twinkle).mul(0.45).add(1)));
    const strength = (up: F): F => f(burns(up).mul(lights).mul(running(up).mul(1.6).add(1).add(g.cheer.mul(0.9))));

    const materials: Material[] = [];
    meshes.forEach((source, i) => {
      const geometry = source.geometry.clone();
      const own = corners[i]!;
      geometry.setAttribute('glow', new BufferAttribute(lampLightOn(own, lamps), 4, true));
      const leafy = /fol/i.test((source.material as Material).name);
      const material = dressed(
        source,
        f(presence),
        (s) => {
          const root4 = varying(attribute<'vec4'>('glow', 'vec4')) as unknown as { x: F; y: F; z: F; w: F };
          const up = upOf(s.at);
          const parts = [root4.x, root4.y, root4.z, root4.w];
          let by: V3 = v3(vec3(0));
          parts.forEach((part, k) => {
            // Gold lights the needles most: too much red on the snow of the twigs would make it pink.
            by = v3(by.add(paint(COLORS[k]!).mul(part.mul(part)).mul(breath[k]!).mul(k === 0 ? 1 : 0.6)));
          });
          const off = v3(s.at.sub(vec3(TREE.x, 0, TREE.z)));
          const outwards = v3(normalize(vec3(off.x, 1.4, off.z)));
          const snow = leafy ? snowOn(f(s.normal.y.mul(0.75).add(0.06)), s.at, f(float(p.snow)), 0.42) : f(smoothstep(0.55, 0.9, s.normal.y).mul(0.8));
          const needles = leafy ? v3(mix(vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))), s.albedo, 0.9).mul(vec3(0.72, 1.08, 0.7)).mul(1.1)) : v3(s.albedo.mul(0.8));
          const albedo = v3(mix(needles, vec3(0.86, 0.9, 0.97), snow));
          const normal = leafy ? v3(normalize(mix(s.normal, outwards, 0.45))) : s.normal;
          // Towards its trunk it is dark: the twigs outside hide the sky.
          const reach = f(off.xz.length().div(up.oneMinus().max(0.03).mul(4.6)));
          const open = f(smoothstep(0.1, 1, reach).mul(0.75).add(0.25));
          const glow = v3(by.mul(by.x.mul(0.35).add(0.65)).mul(mix(albedo, vec3(0.3), 0.12)).mul(strength(up)).mul(0.85));
          const lit = nearLit(g, { albedo, normal, at: s.at, soft: 0.45, open, moonlit: f(open.mul(0.8)), lamps: 0.25, glow });
          return { color: v3(lit.mul(brightness).mul(mix(float(0.75), 1, sideOf(seenFrom(s.at).dir)))) };
        },
        leafy ? { cutout: 0.4, twoSided: true } : {},
      );
      const mesh = new Mesh(geometry, material);
      // The corners are the file's own: turned into the tree's space, and that into the world.
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(place).scale(new Vector3(1 / tall, 1 / tall, 1 / tall)).multiply(new Matrix4().copy((root as unknown as { matrixWorld: Matrix4 }).matrixWorld).invert().multiply(source.matrixWorld));
      mesh.name = `tree:${(source.material as Material).name}`;
      mesh.frustumCulled = false;
      materials.push(material);
      group.add(mesh);
    });

    // ---- The lamps themselves
    const v = new Vector3();
    const positions = new Float32Array(lamps.count * 3);
    const colors = new Float32Array(lamps.count * 3);
    const extra = new Float32Array(lamps.count * 4);
    for (let i = 0; i < lamps.count; i++) {
      v.fromArray(lamps.at, i * 3).applyMatrix4(place).toArray(positions, i * 3);
      const color = linear(COLORS[lamps.group[i]!]!);
      colors.set([color.x, color.y, color.z], i * 3);
      extra.set([lamps.at[i * 3 + 1]!, lamps.group[i]!, 0, 0], i * 4);
    }
    const dots = dotCloud({
      positions,
      colors,
      extra,
      sizes: 0.38,
      seed: 6,
      bloom: 0.2,
      minPixels: 2.2,
      maxPixels: 60,
      renderOrder: 5,
      name: 'lamps:particles',
      position: (d) => d.home as never,
      light: (d, at) => {
        const from = seenFrom(v3(at));
        const tremble = f(sin(g.time.mul(d.seed.mul(2.6).add(1.2)).add(d.seed.mul(77))).mul(0.5).add(0.5));
        const own = f(mix(float(1), tremble.mul(tremble).mul(1.7).add(0.25), twinkle.mul(1.2).min(1)));
        // Through a lot of falling snow only a glow is left of them.
        const clear = f(from.far.mul(g.veil).negate().exp());
        return d.color.mul(own.mul(strength(f(d.extra.x))).mul(clear).mul(7.5)).mul(f(g.lamps.treeLow).div(f(g.lamps.treeLow).max(1e-3)).max(0.0001)) as never;
      },
    });
    group.add(dots.object);

    // ---- Baubles of red and golden glass, and the star
    const trimRoot = trim.scene as never as Parameters<typeof modelKinds>[0];
    const bauble: ModelKind = modelKinds(trimRoot, { include: '^bauble$', unit: 'metre', origin: 'keep' })[0]!;
    const starKind: ModelKind = modelKinds(trimRoot, { include: '^star$', unit: 'metre', origin: 'keep' })[0]!;
    const rnd = seeded(81);
    const hung = lampsOf(all, Math.round(p.baubles * share), 0.062, 77);
    const balls: CopyPlace[] = Array.from({ length: hung.count }, (_, i) => {
      v.fromArray(hung.at, i * 3).applyMatrix4(place);
      return { x: v.x, y: v.y + 0.05, z: v.z, yaw: rnd() * 6.28, scale: 0.34 + rnd() * 0.2, chance: rnd() };
    });
    const glass = modelCopies([{ kind: bauble, places: balls }], {
      name: 'baubles',
      light: (s) => {
        const from = seenFrom(s.at);
        const n = s.normal;
        const red = f(smoothstep(0.42, 0.44, s.chance));
        const tint = v3(mix(paint('#ffb440'), paint('#e3122a'), red));
        // Its glass shows the night round it: the snow below, the sky above, and the lamps beside it as points.
        const back = v3(from.dir.sub(n.mul(dot(from.dir, n).mul(2))));
        const around = v3(mix(c.sky.mul(0.32), c.upper.mul(1.4).add(c.low.mul(0.4)), smoothstep(-0.25, 0.5, back.y)));
        const spots = f(
          max(
            dot(back, normalize(vec3(0.62, 0.35, 0.7))).max(0).pow(90),
            max(dot(back, normalize(vec3(-0.75, -0.15, 0.6))).max(0).pow(60).mul(0.7), dot(back, normalize(vec3(0.1, -0.62, 0.75))).max(0).pow(36).mul(0.45)),
          ),
        );
        const up = upOf(s.at);
        const lampy = v3(vec3(1, 0.62, 0.28).mul(spots.mul(5).add(f(max(n.z.mul(0.35).add(0.4), 0)).mul(0.42))).mul(strength(up)));
        const rim = f(dot(from.dir, n).abs().oneMinus().pow(3));
        const color = v3(tint.mul(around.mul(1.5).add(lampy)).add(around.mul(rim).mul(0.9)).add(vec3(1, 0.8, 0.5).mul(spots).mul(strength(up)).mul(1.2)));
        return asShown(v3(inAir(g, color, { seen: f(float(1)), far: from.far, high: f(s.at.y.sub(FLOOR).add(FLOOR_HIGH)), at: from.from }, from.dir).mul(brightness)), 1.08) as never;
      },
    });
    const starAt: CopyPlace = { x: TREE.x, y: foot + TREE.high + 0.2, z: TREE.z, yaw: Math.atan2(-TREE.x, 31 - TREE.z), scale: 1.9 };
    const star = modelCopies([{ kind: starKind, places: [starAt] }], {
      name: 'star',
      light: (s) => {
        const from = seenFrom(s.at);
        const gold = v3(vec3(1, 0.66, 0.22));
        const facets = f(dot(s.normal, normalize(vec3(-0.35, 0.65, 0.68))).mul(0.5).add(0.5));
        const metal = v3(gold.mul(c.sky.mul(0.4).add(c.upper.mul(0.6)).mul(facets.mul(0.8).add(0.3)).add(vec3(0.16, 0.08, 0.02).mul(facets).mul(f(g.lamps.treeTop)))));
        const burning = v3(mix(vec3(1, 0.6, 0.18), vec3(1, 0.86, 0.55), facets).mul(facets.mul(1.5).add(1.5)).mul(g.star).mul(lights.mul(0.5).add(0.5)));
        return asShown(v3(inAir(g, v3(metal.add(burning)), { seen: f(float(1)), far: from.far, high: f(s.at.y.sub(FLOOR).add(FLOOR_HIGH)), at: from.from }, from.dir).mul(brightness)), 1.08) as never;
      },
    });
    for (const made of [glass, star])
      made.object.traverse((o) => {
        const m = (o as Mesh).material as Material | undefined;
        if (m?.userData) m.userData.ownNight = true;
      });
    // Its light in the air round it.
    const halo = dotCloud({
      positions: Float32Array.of(starAt.x, starAt.y, starAt.z),
      sizes: 7,
      seed: 1,
      bloom: 0.1,
      maxPixels: 400,
      renderOrder: 5,
      name: 'starlight:particles',
      position: (d) => d.home as never,
      light: () => vec3(1, 0.62, 0.24).mul(g.star).mul(lights).mul(0.34) as never,
    });
    group.add(glass.object, star.object, halo.object);
    void vec4;

    return {
      object: group,
      reactive: { brightness, lights, twinkle },
      update(frame) {
        g.lampGain = lights.value;
        tick(ctx, g, frame);
        halo.object.visible = g.star.value > 0.01;
      },
      onGameEvent(e) {
        if (e.kind !== 'lock' && e.kind !== 'hardDrop') return;
        g.runAge = 0;
        g.runPower = e.kind === 'hardDrop' ? 1 : 0.7;
      },
      setPresence(value) {
        presence.value = value;
        dots.setPresence(value);
        halo.setPresence(value);
        glass.setPresence(value);
        star.setPresence(value);
      },
      dispose() {
        for (const m of group.children) if (m instanceof Mesh && m.name.startsWith('tree:')) m.geometry.dispose();
        for (const m of materials) m.dispose();
        for (const made of [dots, halo, glass, star]) made.dispose();
        for (const kind of [bauble, starKind]) for (const part of kind.parts) part.geometry.dispose();
        ctx.assets.release(FILE);
        ctx.assets.release(TRIM);
        releaseEve(ctx);
      },
    };
  },
};
