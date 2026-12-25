import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { dot, float, mix, normalWorld, normalize, positionWorld, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, clearFrontMotion, disposeKinds, floatUniform, linear, modelCopies, modelKinds, noBloom, z, type ComponentFactory, type CopySurface, type ModelCopies, type ModelKind } from '@prismfall/sdk';
import { EYE, f, nearLit, releaseValley, sideOf, tick, v3, valleyOf, type F, type V3 } from './air';
import { BANK, POINT, TONGUE, banksAlong, groundAt, spruces, tufts } from './land';
import { LAKE } from './place';

const schema = z.object({
  /** Tufts of grass on the point. */
  grass: z.number().int().min(0).max(20_000).default(5200),
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

const BANK_FILE = '/content/shared/creatures/shore-rocks.glb';
const SPRUCE_FILE = '/content/shared/creatures/spruce-tree.glb';
const GRASS_FILE = '/content/shared/creatures/grass-pack.glb';

const paint = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};

/** A piece of ground as a grid of points, only where it stands out of the lake or lies just under it. */
export function groundPiece(x0: number, x1: number, z0: number, z1: number, step: number): BufferGeometry {
  const [nx, nz] = [Math.ceil((x1 - x0) / step) + 1, Math.ceil((z1 - z0) / step) + 1];
  const position = new Float32Array(nx * nz * 3);
  const normal = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const [x, z2] = [x0 + i * step, z0 + j * step];
      const o = (j * nx + i) * 3;
      position.set([x, groundAt(x, z2), z2], o);
      const e = step * 0.75;
      const [gx, gz] = [(groundAt(x + e, z2) - groundAt(x - e, z2)) / (2 * e), (groundAt(x, z2 + e) - groundAt(x, z2 - e)) / (2 * e)];
      const l = Math.hypot(gx, 1, gz);
      normal.set([-gx / l, 1 / l, -gz / l], o);
    }
  const index: number[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const [a, b, c, d] = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1];
      if (Math.max(...[a, b, c, d].map((k) => position[k * 3 + 1]!)) < LAKE - 1.2) continue;
      index.push(a, c, b, b, c, d);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** The near shore: a scanned stony bank with a meadow and a few tall spruces on it, and a wooded tongue of land further out. */
export const shoreLayer: ComponentFactory<Params> = {
  type: 'alpineShore',
  version: 1,
  description: 'Two points of land in the lake: a stony bank, a meadow, grass and spruces.',
  schema,
  async create(ctx, p) {
    const valley = valleyOf(ctx);
    ctx.ground.provide(groundAt);
    const group = new Group();
    group.name = 'shore';
    const brightness = floatUniform(1);
    const presence = floatUniform(1);
    const [bankScene, treeScene, grassScene] = await Promise.all([BANK_FILE, SPRUCE_FILE, GRASS_FILE].map((file) => ctx.assets.loadGLTF(file)));
    const shown = (color: V3, at: V3): V3 => {
      const dir = v3(normalize(at.sub(vec3(EYE.x, EYE.y, EYE.z))));
      return asShown(v3(color.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))));
    };

    // ---- The meadow
    const at = v3(positionWorld);
    const n1 = f(bakedNoise(v3(vec3(at.x.div(23), 3.1, at.z.div(23)))));
    const n2 = f(bakedNoise(v3(vec3(at.x.div(6.1), 7.7, at.z.div(6.1)))));
    const n3 = f(bakedNoise(v3(vec3(at.x.div(1.7), 1.3, at.z.div(1.7)))));
    const over = f(at.y.sub(LAKE));
    let turf: V3 = v3(mix(paint('#61753a'), paint('#8f8e52'), smoothstep(-0.35, 0.55, n1.add(n2.mul(0.5)))));
    turf = v3(turf.mul(n3.mul(0.35).add(n2.mul(0.2)).add(1)));
    const stones = paint('#8a857c');
    const earth = v3(mix(stones.mul(n3.mul(0.5).add(1)), turf, smoothstep(1.0, 2.3, over.add(n2.mul(0.8)))));
    const wet = f(smoothstep(0.35, -0.05, over));
    const turfNormal = v3(normalize(normalWorld.add(vec3(n2.mul(0.16), 0, n3.mul(0.2)))));
    const ground = new MeshBasicNodeMaterial();
    ground.colorNode = vec4(shown(nearLit(valley, v3(earth.mul(wet.mul(-0.55).add(1))), turfNormal, at, 0.15), at).mul(presence), 1);
    ground.fog = false;
    ground.userData.ownNight = true;
    noBloom(ground);
    const pieces = [groundPiece(48, 300, -150, -14, 2), groundPiece(-420, -100, -200, -50, 3)];
    for (const g of pieces) {
      const mesh = new Mesh(g, ground);
      mesh.name = 'meadow';
      mesh.renderOrder = -7;
      group.add(mesh);
    }

    const copies: ModelCopies[] = [];
    const kinds: ModelKind[] = [];
    const own = (c: ModelCopies): void => {
      copies.push(c);
      group.add(c.object);
    };

    // ---- The stony bank, from a scan of a river shore
    const [bank] = modelKinds(bankScene!.scene as never, { unit: 'metre', origin: 'keep' });
    kinds.push(bank!);
    const banks = [...banksAlong(POINT, 1, 6, 1.35, 3), ...banksAlong(TONGUE, 2, 6, 1.5, 8)];
    own(
      modelCopies([{ kind: bank!, places: banks.map((b) => ({ x: b.x, y: LAKE + BANK.lift * b.scale, z: b.z, yaw: b.yaw, scale: b.scale })) }], {
        name: 'bank',
        light: (c) => {
          // Where the water has just been a stone is dark; the basalt of the scan is a grey granite here.
          const damp = f(smoothstep(0.45, 0.02, c.at.y.sub(LAKE)));
          const stone = v3(mix(c.albedo, vec3(c.albedo.y).mul(vec3(1.06, 1.0, 0.93)), 0.35).mul(1.45));
          return shown(nearLit(valley, v3(stone.mul(damp.mul(-0.5).add(1))), c.normal, c.at, 0, 0.85), c.at) as never;
        },
      }),
    );

    // ---- The spruces
    const [spruce] = modelKinds(treeScene!.scene as never, {});
    kinds.push(spruce!);
    const swing = (chance: F, x: F): F => f(sin(valley.time.mul(0.75).add(chance.mul(50))).mul(0.6).add(sin(valley.time.mul(1.9).add(x.mul(0.3))).mul(0.25)));
    own(
      modelCopies([{ kind: spruce!, places: spruces().map((t) => ({ x: t.x, y: groundAt(t.x, t.z) - 0.25, z: t.z, scale: t.tall, yaw: t.yaw })) }], {
        name: 'spruces',
        twoSided: true,
        cutout: 0.4,
        fuller: [60, 220],
        position: (c) => {
          const gust = f(clearFrontMotion(c.foot).mul(1.6).add(1));
          const give = f(c.rise.mul(c.rise).mul(c.scale).mul(0.007).mul(swing(c.chance, c.foot.x)).mul(gust));
          return v3(c.home.add(vec3(give, 0, give.mul(0.4))));
        },
        light: (c: CopySurface) => {
          const needles = v3(c.albedo.mul(mix(paint('#a9c096'), paint('#86a596'), c.chance)).mul(1.5));
          // Deep in its crown a tree is dark.
          const open = f(c.out.mul(1.1).add(c.rise.mul(0.35)).min(1));
          return shown(nearLit(valley, needles, c.normal, c.at, 0.45, open), c.at) as never;
        },
      }),
    );

    // ---- Grass on the point
    const low = ctx.quality.detail === 'low' ? 0.35 : ctx.quality.detail === 'medium' ? 0.65 : 1;
    // Six tufts lie in the file side by side: three low ones, and three tall ones with ears.
    const grass = modelKinds(grassScene!.scene as never, { include: 'Tall_grass', feet: [[2, 0], [2.69, 0], [3.4, 0], [1.99, -1], [2.72, -1], [3.4, -1]] });
    kinds.push(...grass);
    const which = (chance: number): number => (chance < 0.93 ? Math.floor(chance * 1000) % 3 : 3 + (Math.floor(chance * 1000) % 3));
    const list = tufts(Math.round(p.grass * low));
    own(
      modelCopies(grass.map((kind, k) => ({ kind, places: list.filter((t) => which(t.chance) === k).map((t) => ({ x: t.x, y: groundAt(t.x, t.z) - 0.06, z: t.z, scale: t.size * (k < 3 ? 1 : 1.5), yaw: t.yaw, chance: t.chance })) })), {
        name: 'grass',
        twoSided: true,
        cutout: 0.35,
        fuller: [30, 120],
        position: (c) => {
          const gust = f(clearFrontMotion(c.foot).mul(2.2).add(1));
          const sway = f(sin(valley.time.mul(1.3).add(c.chance.mul(30)).add(c.foot.x.mul(0.2))).mul(0.07).add(0.05).mul(gust));
          return v3(c.home.add(vec3(sway, 0, sway.mul(0.5)).mul(c.rise.mul(c.rise)).mul(c.scale)));
        },
        light: (c: CopySurface) => {
          const blade = v3(mix(vec3(dot(c.albedo, vec3(0.3, 0.6, 0.1))), c.albedo, 0.62).mul(mix(vec3(0.6, 0.68, 0.55), vec3(0.95, 0.85, 0.6), c.chance)));
          const up = v3(normalize(mix(c.normal, vec3(0, 1, 0), 0.6)));
          return shown(nearLit(valley, blade, up, c.at, 0.35, f(c.rise.mul(0.6).add(0.4))), c.at) as never;
        },
      }),
    );
    group.traverse((o) => {
      const m = (o as Mesh).material as { userData?: Record<string, unknown> } | undefined;
      if (m?.userData) m.userData.ownNight = true;
    });

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, valley, frame);
      },
      setPresence(v) {
        presence.value = v;
        for (const c of copies) c.setPresence(v);
      },
      dispose() {
        ctx.ground.provide(null);
        for (const c of copies) c.dispose();
        disposeKinds(kinds);
        for (const g of pieces) g.dispose();
        ground.dispose();
        for (const file of [BANK_FILE, SPRUCE_FILE, GRASS_FILE]) ctx.assets.release(file);
        releaseValley(ctx);
      },
    };
  },
};

