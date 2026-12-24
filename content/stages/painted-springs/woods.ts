import { BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, Vector2 } from 'three/webgpu';
import { attribute, exp, float, length, sin, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, noBloom, Noise2, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { DEG, EYE, lerp, smooth, type Basin } from './basin';
import { GRAND } from './geysers';
import { inAir } from './ground';
import { asSeen, down, f, heatNode, throwNode, v2, v3, wakeNode } from './nodes';
import { picture } from './pictures';
import { joinSprings, leaveSprings } from './shared';

/**
 * The woods on the plateau: lodgepole-like firs, tall bare trunks under dark crowns, with young ones
 * at their edge. White steam needs something dark behind it, and the ridge needs a rough edge
 * against the stars.
 *
 * They are pictures of real trees: eight cards rendered from two sets of Poly Haven's (CC0) by
 * assets/blender/scripts/tree_cards.py. Each stands upright, turned to the viewer, so far away that
 * nobody can tell. A card brings three kinds of light with it, one in each channel of a second
 * picture: the sun's, the sky's, and what comes up from the basin in front. So the woods follow the
 * hour like everything else, and by night a geyser or a clear lights up their edge.
 */
const schema = z.object({
  /** The cards side by side: colour with outline, and light (red sun, green sky, blue from below in front). */
  colour: z.string().default('textures/firs_colour.webp'),
  light: z.string().default('textures/firs_light.webp'),
  seed: z.number().int().default(31),
  /** Trees at High. */
  count: z.number().int().min(0).max(8000).default(2600),
  /** Height of a grown tree and of a young one, smallest and largest. */
  tall: z.tuple([z.number().positive(), z.number().positive()]).default([19, 31]),
  young: z.tuple([z.number().positive(), z.number().positive()]).default([8, 17]),
  /** Share of young ones: at the edge of the wood, and deep inside. */
  saplings: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0.55, 0.12]),
  /** Distance from the eye at which the wood begins and ends, and how far its edge runs in and out. */
  from: z.number().positive().default(322),
  to: z.number().positive().default(668),
  edge: z.number().min(0).default(46),
  /** Meadows in it: their size (units), and the share of the ground they take. */
  meadow: z.object({ size: z.number().positive().default(92), share: z.number().min(0).max(1).default(0.3) }).prefault({}),
  /** Trunks keep this far apart. */
  apart: z.number().positive().default(5.2),
  /** Light of the sun (or moon) and of the sky on them, times. */
  sun: z.number().min(0).default(2.6),
  sky: z.number().min(0).default(1.5),
  /** By night: light from the springs on the edge of the wood always, as a clear's front goes by, and from the grand geyser while it plays. */
  glow: z.tuple([z.number().min(0), z.number().min(0), z.number().min(0)]).default([0.05, 1.1, 2.2]),
  /** How warm that light is (0..1 of the heat's colours): cooler than what it comes from, or dark needles turn brown in it. */
  warmth: z.number().min(0).max(1).default(0.34),
  /** How far a crown sways, as a share of its height. */
  sway: z.number().min(0).max(0.05).default(0.006),
});
type Params = z.infer<typeof schema>;

/** The cards in their order: whether it is a grown tree, and the share of the card's height it fills. */
export const CARDS = [
  { tall: true, fills: 0.984 },
  { tall: true, fills: 0.953 },
  { tall: true, fills: 0.842 },
  { tall: true, fills: 0.984 },
  { tall: false, fills: 0.842 },
  { tall: false, fills: 0.732 },
  { tall: false, fills: 0.627 },
  { tall: false, fills: 0.535 },
] as const;
/** Width of a card as a share of its height. */
export const CARD_WIDE = 0.5;

export interface Tree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Height of the tree itself. */
  readonly high: number;
  readonly card: number;
  /** Shown mirrored. */
  readonly turned: boolean;
  /** Its own number, 0..1. */
  readonly own: number;
}

/** Where the trees stand, the farthest first. `clearings`: places with a radius that stay open. */
export function plant(basin: Basin, p: Pick<Params, 'seed' | 'count' | 'tall' | 'young' | 'saplings' | 'from' | 'to' | 'edge' | 'meadow' | 'apart'>, clearings: readonly (readonly [number, number, number])[] = []): Tree[] {
  const rand = seeded(p.seed * 419 + 3);
  const noise = new Noise2(p.seed * 7 + 1);
  const open = [
    ...basin.pools.map((q) => [q.x, q.z, q.radius * 1.9 + 6] as const),
    ...basin.vents.map((v) => [v.x, v.z, v.cone[1] + 9] as const),
    ...clearings,
  ];
  // The springs up there stay in sight: no tree before their water.
  const sights = basin.pools.map((q) => {
    const away = Math.hypot(q.x - EYE.x, q.z - EYE.z);
    return { azimuth: Math.atan2(q.x - EYE.x, EYE.z - q.z), half: Math.atan2(q.radius * 1.15 + 5, away), away };
  });
  const cell = p.apart;
  const taken = new Map<string, [number, number][]>();
  const near = (x: number, zz: number): boolean => {
    const [i, j] = [Math.floor(x / cell), Math.floor(zz / cell)];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of taken.get(`${i + a},${j + b}`) ?? []) if ((o[0] - x) ** 2 + (o[1] - zz) ** 2 < cell * cell) return true;
    return false;
  };
  const trees: Tree[] = [];
  for (let tries = 0; trees.length < p.count && tries < p.count * 14; tries++) {
    // Evenly over the ground of the picture, and a little beyond its sides.
    const azimuth = (rand() - 0.5) * 100 * DEG;
    const away = Math.sqrt(lerp((p.from - p.edge * 1.6) ** 2, p.to ** 2, rand()));
    const x = EYE.x + away * Math.sin(azimuth);
    const zz = EYE.z - away * Math.cos(azimuth);
    const [luck, kind, size, own] = [rand(), rand(), rand(), rand()];
    // How far inside the wood: its edge runs in and out, and a few stand in front of it.
    const inside = away - p.from - p.edge * (noise.get(x / 61 + 4.1, zz / 61) + 0.4 * noise.get(x / 23, zz / 23 + 9.3));
    if (inside < 0 && luck > 0.05 * Math.exp(inside / 26)) continue;
    const field = 0.5 + 0.5 * noise.get(x / p.meadow.size - 2.7, zz / (p.meadow.size * 0.7) + 5.5) + 0.16 * noise.get(x / 19 + 1.3, zz / 19);
    // Meadows have soft edges, and none lies on the crest, where the sky would show through.
    const wooded = Math.max(smooth((field - lerp(0.02, 0.98, p.meadow.share) + 0.1) / 0.2), smooth((away - 575) / 40));
    if (kind * 0.999 + 0.001 > wooded * 1.02) continue;
    if (open.some((o) => (o[0] - x) ** 2 + (o[1] - zz) ** 2 < o[2] ** 2)) continue;
    if (sights.some((s) => away < s.away && Math.abs(azimuth - s.azimuth) < s.half)) continue;
    const m = basin.mound.polar(x, zz);
    // None on the travertine, or so near that it would lean on it.
    if (basin.mound.level(Math.max(0, m.r - 8), m.angle) > -Infinity) continue;
    if (near(x, zz)) continue;
    // Young ones where there is light: at the edge and round the meadows.
    const light = Math.max(1 - smooth(inside / 40), 1 - smooth((wooded - 0.5) / 0.5));
    const tall = rand() >= lerp(p.saplings[1], p.saplings[0], light);
    const pool = CARDS.flatMap((c, i) => (c.tall === tall ? [i] : []));
    const range = tall ? p.tall : p.young;
    const key = `${Math.floor(x / cell)},${Math.floor(zz / cell)}`;
    taken.set(key, [...(taken.get(key) ?? []), [x, zz]]);
    trees.push({ x, y: basin.height(x, zz), z: zz, high: lerp(range[0], range[1], size), card: pool[Math.floor(rand() * pool.length)] as number, turned: rand() < 0.5, own });
  }
  return trees.sort((a, b) => Math.hypot(b.x - EYE.x, b.z - EYE.z) - Math.hypot(a.x - EYE.x, a.z - EYE.z));
}

export const springsWoods: ComponentFactory<Params> = {
  type: 'springsWoods',
  version: 1,
  description: 'The wooded plateau: pictures of real firs in their hundreds, lit by the hour and, by night, by the springs.',
  schema,
  async create(ctx, p) {
    const springs = joinSprings(ctx);
    const { basin, thermal, u } = springs;
    const [colour, light] = await Promise.all([picture(ctx, p.colour, { colour: true }), picture(ctx, p.light)]);
    const share = ctx.quality.detail === 'low' ? 0.45 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const trees = plant(basin, { ...p, count: Math.round(p.count * share), apart: p.apart / Math.sqrt(share) });
    const n = Math.max(1, trees.length);
    // Fewer trees are a little larger.
    const larger = share ** -0.22;
    const at = new Float32Array(n * 4);
    const look = new Float32Array(n * 4);
    trees.forEach((t, i) => {
      at.set([t.x, t.y - 0.3, t.z, (t.high * larger) / (CARDS[t.card] as (typeof CARDS)[number]).fills], i * 4);
      look.set([t.card, t.turned ? -1 : 1, t.own, Math.atan2(t.x - EYE.x, EYE.z - t.z)], i * 4);
    });
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    geometry.setAttribute('treeAt', new InstancedBufferAttribute(at, 4));
    geometry.setAttribute('treeLook', new InstancedBufferAttribute(look, 4));
    geometry.instanceCount = trees.length;

    const presence = floatUniform(1);
    const time = f(ctx.uniforms.time);
    const base = attribute<'vec4'>('treeAt', 'vec4');
    const own = attribute<'vec4'>('treeLook', 'vec4');
    const corner = attribute<'vec3'>('position', 'vec3');
    // Upright, its face to the viewer. The crown goes with the wind, the foot stays.
    const wide = base.w.mul(CARD_WIDE);
    const gust = sin(time.mul(own.z.mul(0.5).add(0.7)).add(own.z.mul(41)).add(base.x.mul(0.05))).add(sin(time.mul(0.31).add(base.x.mul(0.021))).mul(0.8));
    const across = f(corner.x.mul(wide).add(gust.mul(corner.y).mul(base.w).mul(ctx.quality.reducedMotion ? p.sway * 0.4 : p.sway)));
    const P = v3(vec3(base.x.add(own.w.cos().mul(across)), base.y.add(corner.y.mul(base.w)), base.z.add(own.w.sin().mul(across))));

    const cells = CARDS.length;
    // A hair inside the card, so that no neighbour shows at its edge.
    const uv = v2(varying(vec2(own.x.add(0.5).add(corner.x.mul(own.y).mul(0.98)).div(cells), corner.y)));
    const paint = texture(colour, uv);
    const shone = texture(light, uv);
    // No two of quite the same green; young ones are fresher.
    const tone = varying(vec3(own.z.mul(0.34).add(0.8), own.z.mul(0.22).add(0.88), own.z.mul(-0.2).add(1.08)).mul(own.z.mul(7).fract().mul(0.36).add(0.84)));
    const seenAt = v3(varying(P));
    const albedo = v3(paint.rgb.mul(tone));
    let shown = v3(albedo.mul(v3(springs.light.sunlight).mul(shone.r).mul(p.sun).add(v3(springs.light.skylight).mul(shone.g).mul(p.sky))));
    const wake = f(varying(wakeNode(P)));
    shown = v3(shown.mul(wake.mul(0.4).add(1)));
    // By night the heat of the springs lies on the edge of the wood, more as a clear goes by, and most while the grand geyser plays.
    const grand = basin.vents[GRAND];
    const night = down(0.25, 0.7, f(u.day));
    const deep = f(exp(length(v2(vec2(P.x.sub(EYE.x), P.z.sub(EYE.z)))).sub(p.from).max(0).div(-85)));
    const spout = grand ? uniform(new Vector2(grand.x, grand.z)) : uniform(new Vector2());
    const off = length(v2(vec2(P.x.sub(spout.x), P.z.sub(spout.y)))).div(150);
    const played = throwNode(u.eruptions, float(GRAND), time);
    const lit = varying(night.mul(deep).mul(wake.mul(p.glow[1]).add(p.glow[0]).add(played.mul(p.glow[2]).div(off.mul(off).add(1)))));
    const warm = v3(heatNode(thermal.heat, f(played.mul(0.1).add(p.warmth).add(own.z.mul(0.06)))));
    shown = v3(shown.add(albedo.mul(6).add(0.12).mul(warm).mul(shone.b).mul(lit)));

    const material = new MeshBasicNodeMaterial();
    material.positionNode = P;
    material.colorNode = vec4(asSeen(inAir(springs, shown, seenAt)), paint.a.mul(presence));
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    noBloom(material);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'springs-woods';
    mesh.frustumCulled = false;
    // On the ground (-9), behind the water and the steam.
    mesh.renderOrder = -8.7;
    const object = new Group();
    object.name = 'springs-woods';
    object.add(mesh);
    return {
      object,
      update: springs.tick,
      setPresence(v) {
        presence.value = v;
        mesh.visible = v > 1e-3 && trees.length > 0;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        colour.dispose();
        light.dispose();
        leaveSprings(ctx);
      },
    };
  },
};
