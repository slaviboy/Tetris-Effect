import { Group, Vector3, type Material, type Mesh } from 'three/webgpu';
import { cameraPosition, float, max, mix, normalize, smoothstep, uniform, vec3 } from 'three/tsl';
import { asShown, floatUniform, landLit, modelCopies, treeKinds, wood, z, type ComponentFactory, type CopyPlace, type CopySurface, type TreePlace } from '@prismfall/sdk';
import { eveOf, f, inAir, moonDir, moonOut, nearLit, releaseEve, seenFrom, sideOf, snowOn, sunDir, tick, v3, type F, type V3 } from './air';
import { MOON } from './hours';
import { groundAt } from './land';
import { EYE, FACTS, FLOOR_HIGH } from './place';
import { treesOf } from './plants';
import rows from './textures/relief-trees.json';

const schema = z.object({
  /** Trees on the level's own snow, and how many of those the survey's land has room for (at the high setting). */
  near: z.number().int().min(0).max(8000).default(1500),
  far: z.number().int().min(0).max(40_000).default(9000),
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const KINDS = ['fir-tall', 'fir-full', 'fir-bent', 'fir-small', 'spruce'] as const;

/** Beyond this many metres a tree is brought nearer and made smaller by as much: it is seen where it stands, and stays before the far plane. */
const NEARER = { from: 430, share: 0.3 } as const;
export const drawnAt = (metres: number): number => (metres <= NEARER.from ? metres : NEARER.from + (metres - NEARER.from) * NEARER.share);

/** Height (metres) of the river's flats so far away: the lowest there is, and it climbs towards the mountains. */
export const riverAt = (metres: number): number => FLOOR_HIGH - 21 + metres * 0.0035;

/** Which tree of the survey's list is which, and where it is drawn. On the ice of the river stands none. */
export function farTrees(list: readonly (readonly number[])[], count: number): { readonly kind: number; readonly place: CopyPlace }[] {
  const keep = Math.min(1, count / Math.max(1, list.length));
  const out: { kind: number; place: CopyPlace }[] = [];
  list.forEach((row, i) => {
    if (Math.floor((i + 1) * keep) === Math.floor(i * keep)) return;
    const [x, up, z1, tall, chance] = row as [number, number, number, number, number];
    const far = Math.hypot(x, z1);
    const high = up + FACTS.eye + (far * far) / (2 * 6_371_000 * 1.15);
    if (high < riverAt(far) + 0.8 + chance * 1.4) return;
    const s = drawnAt(far) / far;
    const pick = (chance * 7.13) % 1;
    out.push({ kind: pick < 0.62 ? 4 : pick < 0.86 ? 0 : 1, place: { x: EYE.x + x * s, y: EYE.y + up * s, z: EYE.z + z1 * s, scale: tall * s * 1.05, chance: 0.02 + chance * 0.96, data: [far, high, tall, 0] } });
  });
  return out;
}

/** The snowed-in woods: firs on the slope below, and the forest of the valley, each tree where the survey's land has room for it. */
export const woodsLayer: ComponentFactory<Params> = {
  type: 'christmasWoods',
  version: 1,
  description: 'Firs and spruces under snow, from the edge of the clearing to the foot of the mountains.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const c = g.light.color;
    const [relief, trees] = await Promise.all([g.relief, treeKinds(ctx, KINDS)]);
    const group = new Group();
    group.name = 'woods';
    const brightness = floatUniform(1);
    const share = ctx.quality.detail === 'low' ? 0.4 : ctx.quality.detail === 'medium' ? 0.7 : 1;
    const calm = (color: V3, dir: V3): V3 => asShown(v3(color.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.1);
    const white = vec3(0.86, 0.9, 0.97);
    const dark = (s: CopySurface): V3 => v3(s.albedo.mul(mix(vec3(0.52, 0.72, 0.66), vec3(0.74, 0.86, 0.66), s.chance)).mul(0.95));

    // ---- On the slope
    const places: TreePlace[] = treesOf(Math.round(p.near * share)).map((t) => ({ x: t.x, y: groundAt(t) - 0.35, z: t.z, scale: t.tall, yaw: t.chance * 6.28, chance: t.chance, kind: t.kind }));
    const slope = wood(trees, places, {
      name: 'slope',
      near: 0,
      mid: ctx.quality.detail === 'low' ? 0 : 128,
      from: [EYE.x, EYE.z],
      fuller: [90, 420],
      light: (s) => {
        const snow = snowOn(f(s.normal.y.mul(0.8).add(s.rise.mul(0.14)).add(0.1)), s.at, 0.06, 1.3);
        const open = f(s.out.mul(0.6).add(s.rise.mul(0.55)).add(0.2).min(1));
        const lit = nearLit(g, { albedo: v3(mix(dark(s), white, snow)), normal: v3(normalize(s.normal.add(vec3(0, 0.25, 0)))), at: s.at, soft: 0.42, open, moonlit: f(open.mul(0.95)), lamps: 0.8 });
        return calm(lit, seenFrom(s.at).dir) as never;
      },
    });
    group.add(slope.object);

    // ---- In the valley: they belong to the range, which is far away, and keep their direction wherever one looks from
    const eye = uniform(new Vector3(EYE.x, EYE.y, EYE.z));
    const stand = (foot: V3): V3 => v3(foot.add(cameraPosition.sub(eye)));
    const list = farTrees(rows as number[][], Math.round(p.far * share));
    const valley = modelCopies(
      trees.far.map((kind, k) => ({ kind, places: list.filter((t) => t.kind === k).map((t) => t.place) })),
      {
        name: 'valley',
        position: (n) => trees.card(stand(n.foot), n.scale, f(n.chance.sub(0.5)), 0.92),
        light: (s) => {
          const dir = v3(normalize(s.foot.sub(eye)));
          const ground = relief.at(dir);
          const facing = trees.facing(stand(s.foot), f(s.chance.sub(0.5)));
          const snow = f(smoothstep(0.05, 0.6, facing.y.add(s.chance.mul(0.3))).mul(0.8));
          const lit = landLit(
            ground,
            { albedo: v3(mix(dark(s), white, snow)), normal: v3(normalize(facing.add(vec3(0, 0.25, 0)))), snow: f(float(0)), wood: f(float(1)) },
            { toward: sunDir(g), degrees: f(g.sunUp), color: v3(c.sun) },
            { toward: moonDir(), degrees: f(float(MOON.up)), color: v3(c.moon.mul(moonOut(g))) },
            v3(c.sky.mul(s.rise.mul(0.5).add(0.6))),
          );
          const high: F = f(s.data.y.add(max(s.rise, 0).mul(s.data.z)));
          return calm(inAir(g, lit, { seen: f(float(1)), far: f(s.data.x), high, at: ground.at }, dir), dir) as never;
        },
        cutout: 0.42,
        fuller: [150, 700],
        renderOrder: -9,
      },
    );
    group.add(valley.object);
    // Their light knows the hour already: without this the game's own night would be laid over it once more.
    group.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m?.userData) m.userData.ownNight = true;
    });
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        slope.setPresence(v);
        valley.setPresence(v);
      },
      dispose() {
        slope.dispose();
        valley.dispose();
        trees.dispose();
        releaseEve(ctx);
      },
    };
  },
};
