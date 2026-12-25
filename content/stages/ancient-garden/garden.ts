import { BufferAttribute, BufferGeometry, Group, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Material, type Node } from 'three/webgpu';
import { abs, attribute, cos, dot, exp, float, max, mix, mrt, normalWorld, normalize, positionWorld, sin, smoothstep, tan, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, clearFrontMotion, disposeKinds, floatUniform, modelCopies, modelKinds, noBloom, revealMask, z, type ComponentFactory, type CopyPlace, type ModelCopies, type ModelKind } from '@prismfall/sdk';
import { f, gardenLit, gardenOf, inGarden, releaseGarden, seenAt, sideOf, tick, v2, v3, type F, type Garden, type V2, type V3 } from './air';
import { groundAt, worldGround } from './land';
import { petalTile, petalsAt } from './petalTile';
import { LANTERNS, SCALE, TREE, worldOf, type Spot } from './place';
import { TUFTS, ferns, grasses, shadeAt, stones, type Planted } from './plants';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.6),
  /** How many petals lie on the ground (0 = none). */
  fallen: z.number().min(0).max(2).default(1),
  /** Tufts of grass at the water's edge, and ferns beside the stones (at the high setting). */
  grass: z.number().int().min(0).max(6000).default(2100),
  ferns: z.number().int().min(0).max(200).default(34),
});
type Params = z.infer<typeof schema>;

const STONES = '/content/stages/the-veil/models/rock_moss_set_01.glb';
const LANTERN = '/content/shared/creatures/stone-lantern.glb';
const GRASS = '/content/shared/creatures/grass-pack.glb';
const FERN = '/content/shared/creatures/fern-scan-far.glb';
/** Height of the scanned lantern in its own file (metres). */
const LANTERN_TALL = 2.8;
const FALLEN = [0.72, 0.33, 0.44] as const;

/** The land as one piece, finer the nearer it is: rays from the viewer's place, rings round it. Only where it stands out of the water or lies just under it. `shade` is the share of the light that what stands on it takes away. */
export function landPiece(detail: number, shade: (p: Spot) => number): BufferGeometry {
  const angles: number[] = [];
  for (let a = -78; a <= 78; a += Math.abs(a) < 50 ? 0.5 / detail : 1.6) angles.push((a * Math.PI) / 180);
  const rings: number[] = [];
  for (let r = 9; r < 340; r *= 1 + (r < 46 ? 0.012 : 0.022) / detail) rings.push(r);
  const [nx, nz] = [angles.length, rings.length];
  const high = new Float32Array(nx * nz);
  const position = new Float32Array(nx * nz * 3);
  const normal = new Float32Array(nx * nz * 3);
  const dark = new Float32Array(nx * nz);
  rings.forEach((r, j) =>
    angles.forEach((a, i) => {
      const p: Spot = { x: Math.sin(a) * r, ahead: Math.cos(a) * r };
      const h = groundAt(p);
      const o = j * nx + i;
      high[o] = h;
      position.set(worldOf(p.x, p.ahead, h), o * 3);
      const e = Math.max(0.12, r * 0.006);
      const [gx, gz] = [(groundAt({ x: p.x + e, ahead: p.ahead }) - groundAt({ x: p.x - e, ahead: p.ahead })) / (2 * e), (groundAt({ x: p.x, ahead: p.ahead - e }) - groundAt({ x: p.x, ahead: p.ahead + e })) / (2 * e)];
      const l = Math.hypot(gx, 1, gz);
      normal.set([-gx / l, 1 / l, -gz / l], o * 3);
      dark[o] = h > -0.2 && r < 70 ? shade(p) : 0;
    }),
  );
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const [a, b, c, d] = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1];
      if (Math.max(high[a]!, high[b]!, high[c]!, high[d]!) < -0.35) continue;
      index.push(a, b, c, b, d, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('shade', new BufferAttribute(dark, 1));
  g.setIndex(index);
  return g;
}

/** Share of the sun the lanterns leave to a place on the ground: each throws a long shadow while the sun is low. */
function pastLanterns(g: Garden, m: V3): F {
  const at = f(g.sunAt.mul(Math.PI / 180));
  const away = v2(vec2(sin(at).negate(), cos(at)));
  const long = f(float(1).div(tan(f(g.sunUp.max(2)).mul(Math.PI / 180))));
  let left: F = float(1);
  for (const l of LANTERNS) {
    const way = v2(m.xz.sub(vec2(l.x, -l.ahead)));
    const along = f(dot(way, away));
    const beside = f(abs(way.x.mul(away.y).sub(way.y.mul(away.x))));
    const end = f(long.mul(l.tall));
    const share = f(along.div(end));
    // The roof throws a broad shadow at its end, the post a narrow one; the further it falls, the softer it is.
    const wide = f(mix(float(0.24), 0.5, smoothstep(0.42, 0.62, share)));
    const soft = f(along.max(0).mul(0.03).add(0.05));
    const inside = f(smoothstep(wide.add(soft), wide.sub(soft), beside).mul(smoothstep(-0.25, 0.1, along)).mul(smoothstep(1.02, 0.94, share)));
    left = f(left.mul(inside.mul(-0.85).add(1)));
  }
  return left;
}

/** The banks of the pond: moss under fallen petals, scanned stones, grass, ferns, and three stone lanterns in which fire burns. */
export const bankLayer: ComponentFactory<Params> = {
  type: 'gardenBanks',
  version: 1,
  description: 'Mossy banks with stones and fallen petals, and stone lanterns that light the garden at night.',
  schema,
  async create(ctx, p) {
    const g = gardenOf(ctx);
    const c = g.light.color;
    ctx.ground.provide(worldGround);
    const group = new Group();
    group.name = 'banks';
    const brightness = floatUniform(1);
    const presence = floatUniform(1);
    /** The fire in the lanterns, which the beat feeds. */
    const fire = floatUniform(1);
    const url = ctx.assets.url('textures/moss-ground.webp');
    if (!url) throw new Error('moss-ground.webp is missing');
    const [moss, stoneScene, lanternScene, grassScene, fernScene] = await Promise.all([new TextureLoader().loadAsync(url), ...[STONES, LANTERN, GRASS, FERN].map((file) => ctx.assets.loadGLTF(file))] as const);
    moss.colorSpace = SRGBColorSpace;
    moss.wrapS = moss.wrapT = RepeatWrapping;
    moss.minFilter = LinearMipmapLinearFilter;
    moss.anisotropy = 8;
    const shown = (color: V3, dir: V3): V3 => asShown(v3(color.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))));
    const detail = ctx.quality.detail;
    const share = detail === 'low' ? 0.35 : detail === 'medium' ? 0.65 : 1;

    // ---- The ground: a photograph of mossy earth, laid twice and turned so that nothing repeats
    const at = v3(positionWorld);
    const seen = seenAt(at);
    const m = seen.at;
    const n1 = f(bakedNoise(v3(vec3(m.x.div(5.3), 3.1, m.z.div(5.3)))));
    const n2 = f(bakedNoise(v3(vec3(m.x.div(1.4), 7.7, m.z.div(1.4)))));
    const laid = (size: number, turn: number, x: number): Node<'vec4'> => {
      const [co, si] = [Math.cos(turn), Math.sin(turn)];
      const uv: V2 = v2(vec2(m.x.mul(co).add(m.z.mul(si)), m.z.mul(co).sub(m.x.mul(si))).div(size).add(x));
      return texture(moss, uv) as unknown as Node<'vec4'>;
    };
    const [one, two] = [laid(3.1, 0.35, 0.13), laid(2.3, 2.1, 0.61)];
    const over = f(smoothstep(-0.14, 0.14, n1.add(n2.mul(0.5)).add(one.a.sub(two.a).mul(1.4))));
    const high = f(mix(two.a, one.a, over).mul(2).sub(1));
    const photo = v3(mix(two.rgb, one.rgb, over));
    // Tended moss, greener than that of a wood.
    const lush = f(smoothstep(-0.5, 0.35, n1.sub(n2.mul(0.3))));
    let turf: V3 = v3(photo.mul(mix(vec3(0.6, 0.62, 0.46), vec3(0.36, 0.6, 0.34), lush)).mul(high.mul(0.7).add(0.62)));
    // Under the tree's roots and at the water's edge the ground is bare.
    const tx = m.x.sub(TREE.x);
    const tz = m.z.add(TREE.ahead);
    const off = f(vec2(tx, tz).length());
    const bare = f(smoothstep(0.24, 0.0, m.y.add(n2.mul(0.1))).max(smoothstep(4.4, 1.6, off.add(n2.mul(1.2))).mul(0.75)));
    const earth = v3(vec3(dot(photo, vec3(0.3, 0.5, 0.2))).mul(vec3(0.86, 0.62, 0.42)).mul(high.mul(0.6).add(0.5)));
    turf = v3(mix(turf, earth, bare));
    const wet = f(smoothstep(0.13, -0.03, m.y));
    turf = v3(turf.mul(wet.mul(-0.55).add(1)));
    // Petals have come down for days: a carpet round the tree, fewer the further from it.
    const tile = petalTile();
    const under = f(exp(off.div(12).pow(2.4).negate()).mul(0.94).add(0.05));
    // The wind has swept them into drifts: from far away pink on green, not a brown between the two.
    const drift = f(smoothstep(0.62, 0.38, under.add(n1.mul(0.42)).add(n2.mul(0.34)).oneMinus()));
    const lie = f(mix(under.mul(0.12), 0.95, drift.mul(smoothstep(0.02, 0.2, under))).mul(p.fallen).clamp(0, 0.95).mul(smoothstep(-0.05, 0.1, m.y)).mul(smoothstep(75, 40, seen.far)));
    const lying = petalsAt(tile, v2(m.xz), lie, seen.far);
    turf = v3(mix(turf, vec3(...FALLEN).mul(lying.y), lying.x.mul(0.94)));
    const normal = v3(normalize(normalWorld.add(vec3(n2.mul(0.16).add(one.a.sub(0.75).mul(0.5)), 0, two.a.sub(0.75).mul(0.6)).mul(smoothstep(50, 14, seen.far)))));
    const shade = f((attribute<'float'>('shade', 'float') as unknown as F).oneMinus());
    // The crown keeps the sky from the ground under it, and lets the sun through in moving spots.
    const roof = f(exp(off.div(11).pow(4).negate()));
    const stir = f(sin(g.time.mul(0.7)).mul(0.12).mul(g.breeze));
    const spots = f(bakedNoise(v3(vec3(m.x.add(stir).div(1.15), 5.5, m.z.div(1.15)))).add(bakedNoise(v3(vec3(m.x.sub(stir).div(0.42), 2.5, m.z.div(0.42)))).mul(0.45)));
    const sunny = f(mix(float(1), smoothstep(-0.02, 0.34, spots).mul(0.92).add(0.06), roof).mul(shade).mul(pastLanterns(g, m)));
    const ground = new MeshBasicNodeMaterial();
    ground.colorNode = vec4(shown(gardenLit(g, { albedo: turf, normal, at, soft: 0.25, open: f(roof.mul(-0.4).add(1).mul(shade)), sunny, lamps: f(shade.mul(0.72)), petals: lying.x }), seen.dir), 1);
    ground.opacityNode = revealMask(presence, 1400);
    ground.alphaTest = 0.5;
    ground.fog = false;
    ground.userData.ownNight = true;
    noBloom(ground);
    const rocks = stones();
    const piece = landPiece(detail === 'low' ? 0.55 : 1, (spot) => shadeAt(spot, rocks));
    const land = new Mesh(piece, ground);
    land.name = 'land';
    land.frustumCulled = false;
    group.add(land);

    const copies: ModelCopies[] = [];
    const kinds: ModelKind[] = [];
    const own = (made: ModelCopies): void => {
      copies.push(made);
      made.object.traverse((o) => {
        const mat = (o as Mesh).material as Material | undefined;
        if (mat?.userData) mat.userData.ownNight = true;
      });
      group.add(made.object);
    };
    /** Under the crown it is darker. */
    const cover = (q: V3): F => f(exp(vec2(q.x.sub(TREE.x), q.z.add(TREE.ahead)).length().div(11).pow(4).negate()));

    // ---- Stones: six of them, from a scan of mossy rocks
    const six = [1, 2, 3, 4, 5, 6].map((n) => modelKinds(stoneScene!.scene as never, { include: `rock0?${n}`, unit: 'width' })[0]!);
    kinds.push(...six);
    own(
      modelCopies(six.map((kind, k) => ({ kind, places: rocks.filter((s) => s.kind === k) })), {
        name: 'stones',
        light: (s) => {
          const here = seenAt(s.at);
          const damp = f(smoothstep(0.13, 0.0, here.at.y));
          // Moss sits on what looks up, petals on the moss.
          const top = f(smoothstep(0.3, 0.85, s.normal.y));
          const stone = v3(mix(vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))).mul(vec3(1.03, 1, 0.95)), s.albedo, 0.6).mul(1.85));
          const patch = f(bakedNoise(v3(here.at.mul(2.6))));
          const green = v3(mix(stone, vec3(0.13, 0.2, 0.05).mul(patch.mul(0.6).add(1)), top.mul(smoothstep(-0.25, 0.3, patch)).mul(0.8)));
          const some = petalsAt(tile, v2(here.at.xz), f(top.mul(0.34)), here.far);
          const albedo = v3(mix(green, vec3(...FALLEN).mul(some.y), some.x.mul(0.9)).mul(damp.mul(-0.55).add(1)));
          const roofed = cover(here.at);
          return shown(gardenLit(g, { albedo, normal: s.normal, at: s.at, soft: 0.22, open: f(s.rise.mul(0.4).add(0.68).mul(roofed.mul(-0.3).add(1))), sunny: f(roofed.mul(-0.65).add(1)) }), here.dir) as never;
        },
      }),
    );

    // ---- Grass and ferns
    const sway = (s: { readonly home: V3; readonly foot: V3; readonly rise: F; readonly scale: F; readonly chance: F }, soft: number): V3 => {
      const gust = f(clearFrontMotion(s.foot).mul(1.9).add(g.breeze.mul(0.5)).add(g.storm.mul(2)).add(0.4));
      const lean = f(sin(g.time.mul(1.4).add(s.chance.mul(31)).add(s.foot.x.mul(0.21))).mul(0.055).add(0.045).mul(gust).mul(soft));
      return v3(s.home.add(vec3(lean.negate(), 0, lean.mul(0.4)).mul(s.rise.mul(s.rise)).mul(s.scale)));
    };
    const six2 = modelKinds(grassScene!.scene as never, { include: 'Tall_grass', feet: TUFTS });
    kinds.push(...six2);
    const tufts: Planted[] = grasses(Math.round(p.grass * share));
    own(
      modelCopies(six2.map((kind, k) => ({ kind, places: tufts.filter((t) => t.kind === k) })), {
        name: 'grass',
        twoSided: true,
        cutout: 0.35,
        fuller: [40, 170],
        position: (s) => sway(s, 1),
        light: (s) => {
          const here = seenAt(s.at);
          const blade = v3(mix(vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))), s.albedo, 0.8).mul(mix(vec3(0.4, 0.62, 0.34), vec3(0.72, 0.8, 0.4), s.chance.mul(s.chance))).mul(s.rise.mul(0.5).add(0.6)));
          const up = v3(normalize(mix(s.normal, vec3(0, 1, 0), 0.6)));
          const roofed = cover(here.at);
          return shown(gardenLit(g, { albedo: blade, normal: up, at: s.at, soft: 0.45, open: f(s.rise.mul(0.65).add(0.35).mul(roofed.mul(-0.3).add(1))), sunny: f(roofed.mul(-0.6).add(1).mul(s.rise.mul(0.5).add(0.5))) }), here.dir) as never;
        },
      }),
    );
    const [fern] = modelKinds(fernScene!.scene as never, { unit: 'width' });
    kinds.push(fern!);
    own(
      modelCopies([{ kind: fern!, places: ferns(Math.round(p.ferns * share)) }], {
        name: 'ferns',
        twoSided: true,
        cutout: 0.4,
        fuller: [50, 200],
        position: (s) => sway(s, 0.5),
        light: (s) => {
          const here = seenAt(s.at);
          const leaf = v3(s.albedo.mul(mix(vec3(0.56, 0.78, 0.46), vec3(0.8, 0.92, 0.5), s.chance)));
          const up = v3(normalize(mix(s.normal, vec3(0, 1, 0), 0.4)));
          const roofed = cover(here.at);
          return shown(gardenLit(g, { albedo: leaf, normal: up, at: s.at, soft: 0.4, open: f(s.out.mul(0.5).add(0.5).mul(roofed.mul(-0.3).add(1))), sunny: f(roofed.mul(-0.6).add(1)) }), here.dir) as never;
        },
      }),
    );

    // ---- Lanterns: stone, and the paper before the fire
    const where: CopyPlace[] = LANTERNS.map((l, i) => {
      const [x, y, z1] = worldOf(l.x, l.ahead, groundAt(l) - 0.1);
      return { x, y, z: z1, yaw: l.yaw, scale: (l.tall / LANTERN_TALL) * SCALE, chance: i / 10 };
    });
    const [stone] = modelKinds(lanternScene!.scene as never, { include: 'body|frame', unit: 'metre', origin: 'keep' });
    const [paper] = modelKinds(lanternScene!.scene as never, { include: 'paper', unit: 'metre', origin: 'keep' });
    kinds.push(stone!, paper!);
    own(
      modelCopies([{ kind: stone!, places: where }], {
        name: 'lanterns',
        light: (s) => {
          const here = seenAt(s.at);
          // Inside, where the fire is, the stone glows; outside it is lit by the others and by what falls back from the ground.
          const box = f(smoothstep(0.075, 0.0, abs(s.rise.sub(0.605))).mul(smoothstep(0.62, 0.3, s.out)));
          const old = v3(mix(vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))), s.albedo, 0.85).mul(1.12));
          const roofed = cover(here.at);
          const low = f(smoothstep(0, 0.12, s.rise).mul(0.4).add(0.6));
          const base = gardenLit(g, { albedo: old, normal: s.normal, at: s.at, soft: 0.15, open: f(low.mul(roofed.mul(-0.3).add(0.95))), sunny: f(roofed.mul(-0.6).add(1)), lamps: 0.5 });
          const glow = v3(c.lamp.mul(old).mul(box.mul(3.0).add(smoothstep(0.66, 0.2, s.rise).mul(0.07))).mul(fire));
          return shown(v3(base.add(glow)), here.dir) as never;
        },
      }),
    );
    const windows = modelCopies([{ kind: paper!, places: where }], {
      name: 'lantern-paper',
      twoSided: true,
      light: (s) => {
        const here = seenAt(s.at);
        const night = f(max(c.lamp.x, 0));
        // Brighter where the flame stands behind the paper.
        const flame = v3(s.home.sub(s.foot).div(SCALE));
        const heart = f(exp(flame.x.mul(flame.x).add(flame.z.mul(flame.z)).mul(-18).add(flame.y.sub(1.62).mul(flame.y.sub(1.62)).mul(-60))));
        const lit = v3(vec3(1.0, 0.62, 0.27).mul(night.mul(heart.mul(1.6).add(0.75))).mul(fire));
        const day = gardenLit(g, { albedo: v3(vec3(0.62, 0.56, 0.44)), normal: s.normal, at: s.at, soft: 0.6, lamps: 0 });
        return shown(inGarden(g, v3(lit.add(day)), here), here.dir) as never;
      },
    });
    own(windows);
    windows.object.traverse((o) => {
      const mat = (o as Mesh).material as MeshBasicNodeMaterial | undefined;
      if (mat) mat.mrtNode = mrt({ emissive: vec4(vec3(1.0, 0.55, 0.2).mul(c.lamp.x).mul(fire).mul(0.3), 1) });
    });

    return {
      object: group,
      reactive: { brightness, fire },
      update(frame) {
        g.lampGain = fire.value;
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        for (const made of copies) made.setPresence(v);
      },
      dispose() {
        ctx.ground.provide(null);
        for (const made of copies) made.dispose();
        disposeKinds(kinds);
        piece.dispose();
        ground.dispose();
        tile.dispose();
        moss.dispose();
        for (const file of [STONES, LANTERN, GRASS, FERN]) ctx.assets.release(file);
        releaseGarden(ctx);
      },
    };
  },
};
