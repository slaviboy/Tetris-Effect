import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, cameraPosition, cos, dot, exp, float, floor, fract, length, log2, max, mix, normalize, positionGeometry, pow, screenCoordinate, sin, smoothstep, sqrt, step, varying, vec3, vec4 } from 'three/tsl';
import { clearFront, clearFrontMotion, dotCloud, environmentUniforms, floatUniform, frameUniforms, noBloom, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { EDGE, GORGE, ICE, LAND_FAR, LEDGE, MARGIN, PERIOD, PIXEL, RIVER, VIEW, mixOf, regionAtNumber, onDam, rowsAt, shares, swellAt, toContour, toCrack, toRow, wallAway } from './country';
import { hash2, lerp, type Real } from './maths';
import { as, asMeant, asShown, calm, groundNode, heightNode, inSight, lineOf, mapReader, node, paint, placeAt, real, regionNode, releaseLine, seen, tick, wrapOf, type F, type Line, type V3 } from './shared';

const schema = z.object({
  /** Dots of the land at High detail. */
  dots: z.number().int().min(100).max(200_000).default(89_600),
  /** The distance from the eye at which they lie thickest: nearer by they are few and large, beyond it the land is seen more and more edge on. */
  thickest: z.number().min(40).max(400).default(110),
  /**
   * How far apart the picture shows them, in pixels at 1080 lines, in each of the six regions:
   * where more of them fall together (level ground far away) the rest are left out. On level
   * ground they keep `loose` times that distance.
   */
  spacing: z.array(z.number().positive()).length(6).default([5.2, 5.2, 5, 4.6, 4.4, 4.4]),
  loose: z.number().min(1).default(1.3),
  /** Times the dots' size and light. */
  dotSize: z.number().positive().default(1.2),
  brightness: z.number().min(0).default(2.3),
  /** Share of the dots that keep to a row (furrow, contour, crest); the rest lie loose between them. */
  rows: z.number().min(0).max(1).default(0.88),
  /** Share of the furthest dots that stand on the gorge's wall, or on the mountains' faces, instead of being hidden behind them; and the share of the wall's that hang down it as frozen falls. */
  climb: z.number().min(0).max(1).default(0.8),
  falls: z.number().min(0).max(1).default(0.4),
  /** Height from one contour to the next at 70 units away (it doubles with the distance). */
  contour: z.number().positive().default(0.55),
  /** Light of the surface under the dots (times the hour's own `land`), and of the air in front of it (times `haze`). */
  ground: z.number().min(0).default(1),
  hazeLight: z.number().min(0).default(1),
  /** How quickly the land sinks into that air. */
  haze: z.number().min(0).max(0.02).default(0.00155),
  /** Snow crystals that catch the light as the angle changes. */
  crystals: z.number().min(0).default(1.7),
  /** Extra light on steep faces far away, the moonlit snow of the mountains, and how much larger their dots are. */
  peaks: z.number().min(0).default(1.6),
  boulders: z.number().min(0).default(0.35),
  /** Light on ice, river and sea, the moon's path and the sun's: in points that come and go, and as a soft sheen on the surface itself (the moon's, the sun's). */
  glitter: z.number().min(0).default(1.5),
  sheen: z.tuple([z.number().min(0), z.number().min(0)]).default([0.035, 0.2]),
  /** Our own train's windows, thrown on the snow beside the line: colour, strength, distance from one window to the next. */
  windowColor: zColor.default('#ffb45a'),
  windowLight: z.number().min(0).default(0.62),
  windowGap: z.number().positive().default(7.4),
  /** How much of its light the land keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.3),
  /** What a clear's front adds as it rolls out over the land: light, and height in units. */
  wave: z.number().min(0).default(2.2),
  lift: z.number().min(0).default(0.8),
  /** Rows and columns of the ground under the dots at High detail. */
  mesh: z.tuple([z.number().int().min(20).max(300), z.number().int().min(40).max(600)]).default([220, 320]),
});
type Params = z.infer<typeof schema>;

/** Where the ground ends, from the eye: lost in the haze, and inside the sky's dome at every angle of the picture (beyond it the sky would shine through). */
export const HORIZON = 1200;

/** Distances of the ground mesh's rows from the board plane: close together nearby, wide apart in the far hills, a few more out to the horizon. */
export function meshRows(count: number): number[] {
  const out: number[] = [];
  const far = Math.max(5, Math.round(count * 0.06));
  const near = count - far;
  // It begins just below the picture, and behind the plane on which the tunnel's wall is drawn.
  const d0 = VIEW + 0.75;
  const d1 = LAND_FAR + VIEW + 20;
  for (let i = 0; i < near; i++) {
    const t = i / (near - 1);
    // Halfway between even steps on the screen and even steps in the land.
    const even = d0 * Math.pow(d1 / d0, t);
    const land = d0 + (d1 - d0) * t;
    out.push(lerp(even, land, 0.3) - VIEW);
  }
  for (let i = 1; i <= far; i++) out.push(d1 * Math.pow(HORIZON / d1, i / far) - VIEW);
  return out;
}

/** Column width of a row: a whole share of the period, so the columns can stand still in the country. */
export function columnWidth(d: number, columns: number): number {
  const wide = (2 * (EDGE * d + MARGIN)) / (columns - 2);
  return PERIOD / Math.max(1, Math.floor(PERIOD / wide));
}

/** The grid: for every corner its column (from the middle), its distance away, and its row's column width. */
export function landGrid(rows: number, columns: number): BufferGeometry {
  const lines = meshRows(rows);
  const data = new Float32Array(lines.length * columns * 3);
  lines.forEach((a, r) => {
    const w = columnWidth(a + VIEW, columns);
    for (let k = 0; k < columns; k++) data.set([k - (columns - 1) / 2, a, w], (r * columns + k) * 3);
  });
  const index = new Uint32Array((lines.length - 1) * (columns - 1) * 6);
  let o = 0;
  for (let r = 0; r + 1 < lines.length; r++) {
    for (let k = 0; k + 1 < columns; k++) {
      const i = r * columns + k;
      index.set([i, i + 1, i + columns, i + 1, i + columns + 1, i + columns], o);
      o += 6;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data, 3));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

export interface LandDots {
  readonly count: number;
  /** Home along its own stretch (0..1), distance away from the line, 1 / its stretch. */
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Which of two contour spacings it takes where they change over; 1 for a dot that keeps to a row; two random numbers. */
  readonly extra: Float32Array;
}

/** The nearest and the furthest ground that has dots, from the eye. */
const NEAREST = VIEW + 1.2;
const FURTHEST = LAND_FAR + VIEW;
/**
 * The dots this side of the thickest place and beyond it, as lengths over which they would lie as
 * thick as there: towards us they thin out with the root of the distance, away from us with the distance.
 */
const lengths = (thickest: number): { near: number; far: number } => ({ near: (thickest - Math.sqrt(NEAREST ** 3 / thickest)) / 1.5, far: thickest * Math.log(FURTHEST / thickest) });
/** How large a dot is meant to look at a distance, in pixels at 1080 lines (its bright core is about half of that). */
export const dotPixels = (d: number): number => 2.5 + 4.6 * Math.exp(-(d - NEAREST) / 48);

/** Where the land's dots live: thickest in the middle distance, where the hills stand; each stays in its place in the country. */
export function landDots(count: number, p: Pick<Params, 'thickest' | 'rows' | 'dotSize'>): LandDots {
  const rnd = seeded(97);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const extra = new Float32Array(count * 4);
  const { near, far } = lengths(p.thickest);
  for (let i = 0; i < count; i++) {
    const t = rnd() * (near + far);
    const d = t < near ? Math.pow(NEAREST ** 1.5 + 1.5 * t * Math.sqrt(p.thickest), 2 / 3) : p.thickest * Math.exp((t - near) / p.thickest);
    positions.set([rnd(), d - VIEW, wrapOf(d, 3)], i * 3);
    // Many small, few large.
    sizes[i] = (d / PIXEL) * dotPixels(d) * (0.72 + 0.68 * Math.pow(rnd(), 2.4)) * p.dotSize;
    extra.set([0.05 + rnd() * 0.9, rnd() < p.rows ? 1 : 0.2, rnd(), rnd()], i * 4);
  }
  return { count, positions, sizes, extra };
}

/**
 * How many dots would fall on one pixel of the picture (1080 lines) at distance `d`, were all of
 * them drawn. `rise`: how fast the ground climbs in the picture as it goes away, which is its
 * slope away from us × `d` plus the height of the eye above it.
 */
export function packed(d: Real, rise: Real, count: number, thickest: number): Real {
  const { near, far } = lengths(thickest);
  const t = d.div(thickest);
  const inDepth = t.sqrt().min(t.mul(0).add(1).div(t)).mul(count / (near + far));
  const wide = d.mul(EDGE).add(MARGIN + 3).mul(2 * PIXEL).div(d);
  const tall = rise.mul(PIXEL).div(d.mul(d));
  return inDepth.div(wide).div(tall);
}

/** The height of the eye. */
const EYE_LEVEL = 1.5;
/** Plots along the gorge's wall, each of which may have a frozen fall (the period is a whole number of them). */
const FALLS = 64;
/** Waves of light on the falls along the line: a whole number of them a period. */
const RUNS = (Math.PI * 2 * 2477) / PERIOD;

/** Moonlight (or the morning's) on snow: soft at the edge, as light sinks into it. */
const onSnow = (n: V3, light: V3): F => as<F>(pow(dot(n, light).add(0.22).div(1.22).clamp(0, 1), 1.35));

/**
 * How much of a low light a rough level surface throws back at the eye: the share of its facets
 * tilted just so. Narrow under a low moon on ice, wide on open water.
 */
function glade(at: V3, n: V3, light: V3, rough: number): F {
  const eye = normalize(cameraPosition.sub(at));
  const half = normalize(light.add(eye));
  const lean = half.div(max(half.y, 0.05)).sub(n.div(max(n.y, 0.2)));
  return as<F>(exp(lean.x.mul(lean.x).add(lean.z.mul(lean.z)).div(-2 * rough * rough)));
}

/** The surface under the dots: dark snow, ice and water in the hour's colours, sinking into the haze. It hides what lies behind the hills. */
function groundMesh(line: Line, p: Params, presence: F, columns: number, rows: number): { mesh: Mesh; dispose(): void } {
  const { u } = line;
  const g = positionGeometry as unknown as V3;
  const width = g.z;
  const x = as<F>(g.x.mul(width).sub(u.along.mod(width)));
  const a = as<F>(g.y);
  const d = as<F>(a.add(VIEW));
  const s = as<F>(x.add(u.along));
  const region = regionNode(line, x, d);
  const e = as<F>(d.mul(0.008).add(1.2));
  const h = heightNode(line, s, a, region);
  const hs = heightNode(line, as<F>(s.add(e)), a, region).sub(h).div(e);
  const ha = heightNode(line, s, as<F>(a.add(e)), region).sub(h).div(e);
  const w = shares(real(region)).map((r) => node(r));
  const time = as<F>(frameUniforms.time);
  // The dam under the far track is stone, not water.
  const dam = node(onDam(real(a)));
  const sea = as<F>(w[5]!.mul(smoothstep(6, 34, a)).mul(float(1).sub(dam)));
  const swell = swellAt(real(s), real(a), real(time));
  const calmSea = smoothstep(620, 190, d);
  // A little under the dots: between two of its own corners it would cover those that lie in a hollow.
  const y = as<F>(h.add(node(swell.dy).mul(sea).mul(calmSea)).sub(d.mul(0.005).add(0.1)));
  const at = as<V3>(vec3(x, y, a.negate()));

  const n = as<V3>(normalize(vec3(hs.negate(), 1, ha)));
  const snow = u.color.land.mul(onSnow(n, as<V3>(u.lamp)).mul(1.5).add(0.35)).mul(p.ground).mul(mix(float(1), float(0.5), dam.mul(w[5]!)));
  // Ice and water hold little light of their own and give back the sky near the horizon, most of it under the sun.
  const eye = normalize(cameraPosition.sub(at));
  const graze = pow(float(1).sub(max(eye.y, 0)), 5);
  const sunFacing = dot(normalize(vec3(eye.x.negate(), 0, eye.z.negate())), normalize(vec3(u.sun.x, 0, u.sun.z))).max(0);
  const sunward = pow(sunFacing, 9);
  const wet = as<F>(
    sea
      .add(w[2]!.mul(smoothstep(ICE + 0.5, ICE + 0.12, h)))
      .add(w[4]!.mul(smoothstep(RIVER + 1.6, RIVER + 0.5, h)))
      .clamp(0, 1),
  );
  const sky = mix(u.color.middle, mix(u.color.horizon, u.color.glow, sunward), graze);
  const moonPath = mix(u.color.glint, u.color.shade, 0.55).mul(glade(at, n, as<V3>(u.moon), 0.075)).mul(u.moonlight.mul(p.sheen[0]));
  const sunPath = u.color.glint.mul(glade(at, n, as<V3>(u.sun), 0.16)).mul(smoothstep(-0.25, 0.25, u.sunlight).mul(p.sheen[1]));
  const surface = mix(snow, u.color.water.add(sky.mul(graze.mul(0.26).add(0.02))).add(moonPath).add(sunPath), wet);
  const distance = length(at.sub(cameraPosition));
  const clear = exp(distance.mul(p.haze).mul(distance.mul(p.haze)).negate());
  // The same air as the sky's own below the horizon (see `burn` in sky.ts), so that no edge shows where the land ends.
  const hazy = mix(mix(u.color.haze, u.color.glow, pow(sunFacing, 7).mul(0.38)).mul(p.hazeLight), surface, clear);
  const quiet = calm(at, as<F>(float(p.calm).add(1).mul(0.5)));
  const shown = varying(hazy.mul(quiet).mul(clearFront(at).mul(0.35).add(1)));

  const material = new MeshBasicNodeMaterial();
  material.positionNode = at;
  material.colorNode = vec4(asMeant(asShown(line, as<V3>(shown))), 1);
  // Between worlds the ground dissolves in fine grain rather than fading (it has to hide what is behind it).
  const grain = screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)).fract().mul(52.9829189).fract();
  material.opacityNode = step(grain, presence.mul(1.01));
  material.alphaTest = 0.5;
  material.side = DoubleSide;
  material.fog = false;
  noBloom(material);
  const geometry = landGrid(rows, columns);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'night-train:ground';
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * The country itself, as points of light: furrows that turn past like spokes, contours on the
 * hills, blown snow and cracks on the ice, ledges and frozen falls in the gorge, crests on the sea.
 * Every dot stands still in the land and is only carried by.
 */
export const landLayer: ComponentFactory<Params> = {
  type: 'nightTrainLand',
  version: 1,
  description: 'The land Night Train crosses: six regions of snow, ice, rock and sea drawn as rows of dots that stream by with true parallax.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    const q = ctx.quality;
    const group = new Group();
    const presence = floatUniform(1);
    const glitter = floatUniform(p.glitter);
    const crystals = floatUniform(p.crystals);
    const share = q.detail === 'low' ? 0.62 : q.detail === 'medium' ? 0.8 : 1;
    const ground = groundMesh(line, p, as<F>(presence), Math.round(p.mesh[1] * share), Math.round(p.mesh[0] * share));
    group.add(ground.mesh);

    const count = scaledCount(p.dots, q.detail, q.particles);
    const field = landDots(count, p);
    const time = as<F>(frameUniforms.time);
    const warm = paint(p.windowColor);
    const tile = mapReader(line);
    // What the light needs to know about the place, worked out once with the place itself.
    let kind: F[] = [];
    let slope = { hs: float(0) as unknown as F, ha: float(0) as unknown as F };
    const zero = (): F => as<F>(float(0));
    let place = { s: zero(), a: zero(), own: zero(), steep: zero(), crest: zero(), crack: zero(), fall: zero(), scale: zero() };
    const cloud = dotCloud({
      positions: field.positions,
      sizes: field.sizes,
      extra: field.extra,
      seed: 97,
      minPixels: 1.05,
      haze: { color: '#000000', density: p.haze },
      bloom: 0.16,
      renderOrder: -12,
      name: 'night-train:land:particles',
      position: (dt) => {
        const [r1, r2] = [as<F>(dt.extra.z), as<F>(dt.extra.w)];
        /** More random numbers of the dot's own, from the two it has. */
        const own = (r: F, k: number): F => as<F>(fract(r.mul(k)));
        const home = as<F>(dt.home.y);
        const x0 = seen(line, as<F>(dt.home.x), as<F>(dt.home.z));
        const place0 = as<F>(x0.add(u.along));
        // Dots that would be hidden behind the gorge's wall or the mountains' first faces stand on them
        // instead: their own stretch of line is longer than the picture is wide there, so none is seen to come or go.
        const there = shares(real(as<F>(regionNode(line, x0, as<F>(home.add(VIEW))).add(r1).floor())));
        const able = step(own(r2, 61.7), p.climb);
        const onWall = as<F>(node(there[4]!).mul(step(GORGE.rock[1] + 24, home)).mul(able));
        const onFaces = as<F>(node(there[3]!).mul(step(430, home)).mul(able));
        const climbs = as<F>(onWall.add(onFaces));
        // Here and there a stream hangs from the rock as it froze: threads of ice, side by side, a little wider at the foot.
        // Every one has its own height, width and number of threads; many begin below the rim, where a spring comes out.
        const plot = floor(place0.div(FALLS));
        const number = as<F>(plot.sub(floor(plot.mul(FALLS / PERIOD)).mul(PERIOD / FALLS)));
        const lot = node(hash2(real(number), real(float(71))));
        const fall = as<F>(onWall.mul(step(own(r2, 29.3), p.falls)).mul(step(node(hash2(real(number), real(float(5)))), 0.55)));
        const tall = node(hash2(real(number), real(float(23))));
        const breadth = node(hash2(real(number), real(float(41))));
        // Evenly over the wall's height; a fall ends at the ledge.
        const dealt = own(r1, 83.3);
        const up = as<F>(mix(dealt, dealt.mul(tall.mul(0.5).add(0.5)).mul(1 - LEDGE).add(LEDGE), fall));
        const threads = floor(breadth.mul(6)).add(3);
        const thread = floor(own(r1, 47.1).mul(threads)).div(threads.sub(1)).sub(0.5);
        const hangs = plot.add(lot.mul(0.6).add(0.2)).mul(FALLS).add(thread.mul(breadth.mul(breadth).mul(12).add(2)).mul(dealt.mul(-0.7).add(1.4))).add(sin(dealt.mul(8).add(thread.mul(19)).add(lot.mul(40))).mul(0.45));
        const s0 = as<F>(mix(place0, hangs, fall));
        const a0 = as<F>(mix(home, mix(node(wallAway(real(s0), real(up))), dealt.mul(225).add(178), onFaces), climbs));
        const d0 = as<F>(a0.add(VIEW));
        const region = regionNode(line, as<F>(s0.sub(u.along)), d0);
        // Where two regions meet, a dot belongs to one or to the other.
        const mine = as<F>(region.add(r1).floor());
        kind = shares(real(mine)).map((r) => node(r));
        const e = as<F>(d0.mul(0.006).add(0.8));
        const here = groundNode(line, s0, a0, region);
        const east = groundNode(line, as<F>(s0.add(e)), a0, region);
        const north = groundNode(line, s0, as<F>(a0.add(e)), region);
        const h = here.height;
        const hs = as<F>(east.height.sub(h).div(e));
        const ha = as<F>(north.height.sub(h).div(e));
        const steep = as<F>(sqrt(hs.mul(hs).add(ha.mul(ha))));

        // Into its row: a furrow on level ground, a contour on a slope; on the ice half of them lie along the cracks.
        const onIce = as<F>(kind[2]!.mul(step(h, ICE + 0.2)));
        const rows = rowsAt(real(s0), real(a0), real(mine), real(r2));
        // The last of the level ground is seen edge on: there a row would be one hard line across the picture, so its dots lie loose.
        const furrow = toRow(real(s0), real(a0), rows).map((v) => node(v).mul(smoothstep(420, 220, d0)));
        const gap = as<F>(max(floor(log2(d0.div(70)).add(dt.extra.x)), 0).exp2().mul(p.contour));
        const contour = toContour(real(h), real(hs), real(ha), real(gap), real(d0.mul(0.018).add(1.6)));
        const onSlope = step(mix(float(0.055), float(0.12), r2), steep);
        const crack = toCrack(real(here.crack), real(east.crack.sub(here.crack).div(e)), real(north.crack.sub(here.crack).div(e)), 5.5);
        const cracked = as<F>(onIce.mul(node(crack.near)).mul(step(own(r2, 37.9), 0.5)));
        const keeps = dt.extra.y.mul(float(1).sub(onIce.mul(step(own(r1, 53.3), 0.45)).mul(0.9)));
        const free = float(1).sub(fall);
        const s1 = as<F>(s0.add(mix(mix(furrow[0]!, node(contour[0]), onSlope).mul(keeps), node(crack.step[0]), cracked).mul(free)));
        const a1 = as<F>(a0.add(mix(mix(furrow[1]!, node(contour[1]), onSlope).mul(keeps), node(crack.step[1]), cracked).mul(free)));
        const y1 = heightNode(line, s1, a1, region);

        // No more of them than the picture has room for.
        const rise = as<F>(max(ha.mul(d0).add(float(EYE_LEVEL).sub(h)), 1));
        const apart = node(mixOf(kind.map(real), p.spacing)).mul(mix(float(p.loose), float(1), smoothstep(0.1, 0.4, steep)));
        const kept = step(own(r2, 41.3), float(1).div(apart.mul(apart).mul(node(packed(real(d0), real(rise), count, p.thickest)))));
        // Where they are too few to cover a face or a wall they are drawn larger.
        const scale = as<F>(max(kept, climbs).mul(d0.div(home.add(VIEW))).mul(smoothstep(120, 260, d0).mul(smoothstep(0.35, 0.9, steep)).mul(p.boulders).add(1)));
        // Open water moves; a crest gathers its dots.
        const open = as<F>(kind[5]!.mul(smoothstep(8, 30, a1)).mul(float(1).sub(node(onDam(real(a1))))));
        const swell = swellAt(real(s1), real(a1), real(time));
        const rides = as<F>(open.mul(smoothstep(620, 190, d0)));
        slope = { hs: as<F>(mix(hs, node(swell.hs), open)), ha: as<F>(mix(ha, node(swell.ha), open)) };
        place = { s: s1, a: a1, own: node(rows.own), steep, crest: as<F>(node(swell.dy).mul(rides)), crack: cracked, fall, scale };
        const at = as<V3>(vec3(s1.sub(u.along).add(node(swell.ds).mul(rides)), y1.add(place.crest).add(0.06), a1.add(node(swell.da).mul(rides)).negate()));
        return as<V3>(at.add(vec3(0, clearFrontMotion(at).mul(p.lift).mul(smoothstep(20, 90, d0).add(0.25)), 0)));
      },
      light: (dt, at) => {
        const { hs, ha } = slope;
        const { s, a, own, steep, crest } = place;
        const d = as<F>(a.add(VIEW));
        const n = as<V3>(normalize(vec3(hs.negate(), 1, ha)));
        const lit = onSnow(n, as<V3>(u.lamp));
        const view = as<F>(at.x.sub(cameraPosition.x).div(d));
        const wide = tile(real(s), real(a));
        const small = tile(real(as<F>(s.mul(3))), real(as<F>(a.mul(3))));
        const drift = node(small.drift);

        // Snow: blue in its own shadow, bright where the moon reaches it.
        const snow = as<V3>(mix(u.color.shade.mul(0.42), u.color.snow.mul(0.86), lit));
        const patch = drift.mul(0.35).add(0.9);
        const fields = snow.mul(own.mul(own).mul(1.05).add(0.3)).mul(patch).mul(0.7);
        const valley = snow.mul(patch).mul(0.6);
        const peaks = snow.mul(smoothstep(0.08, 0.5, lit).mul(0.95).add(0.32));

        // The gorge: dark rock between snowed ledges, and falls frozen as they fell; down those a little light still runs.
        const runs = pow(sin(at.y.mul(0.42).add(time.mul(1.15)).add(s.mul(RUNS))).mul(0.5).add(0.5), 2);
        const inRiver = smoothstep(RIVER + 2.2, RIVER + 0.8, at.y);
        const stream = node(tile(real(as<F>(s.sub(time.mul(3.4)).mul(4))), real(as<F>(a.mul(9)))).hills);
        const river = mix(u.color.water.mul(0.8), u.color.glint.mul(0.75), smoothstep(0.05, 0.55, stream).mul(u.moonlight.mul(0.4).add(0.35)));
        const rock = snow.mul(mix(float(1), float(0.5), smoothstep(0.5, 1.4, steep)));
        const ice0 = mix(u.color.snow, u.color.shade, 0.3).mul(runs.mul(0.75).add(0.42));
        const gorge = mix(mix(rock, ice0, place.fall), river, inRiver);

        // Ice: almost black, with drifts of snow, a net of pale cracks and the moon's long path.
        const onIce = smoothstep(ICE + 0.3, ICE + 0.12, at.y);
        const blown = smoothstep(0.14, 0.46, drift.add(node(wide.drift).mul(0.6)));
        const ice = u.color.water.mul(1.3).add(u.color.shade.mul(0.07)).add(u.color.snow.mul(blown.mul(0.36))).add(u.color.glint.mul(place.crack).mul(dt.extra.w.mul(0.42).add(0.2)));
        const lake = mix(snow.mul(patch).mul(0.62), ice, onIce);

        // The sea: dark in the troughs, paler along the crests, foam where it meets the beach.
        const open = smoothstep(10, 26, a).mul(float(1).sub(node(onDam(real(a)))));
        const foam = smoothstep(30, 21, a).mul(smoothstep(12, 19, a)).mul(sin(a.mul(0.9).add(time.mul(0.7)).add(node(wide.hills).mul(5))).mul(0.5).add(0.5));
        const sea = u.color.water.mul(crest.mul(0.55).add(0.95)).mul(1.35).add(u.color.middle.mul(smoothstep(0.1, 1.1, crest)).mul(0.5)).add(u.color.snow.mul(foam).mul(0.35));
        const coast = mix(snow.mul(patch).mul(0.6), sea, open);

        let color = as<V3>(fields.mul(kind[0]!).add(valley.mul(kind[1]!)).add(lake.mul(kind[2]!)).add(peaks.mul(kind[3]!)).add(gorge.mul(kind[4]!)).add(coast.mul(kind[5]!)));

        // The moon's path over ice and water, and the sun's over the sea, in points that come and go.
        const wet = as<F>(kind[2]!.mul(onIce).mul(float(1).sub(blown.mul(0.7))).add(kind[5]!.mul(open)).add(kind[4]!.mul(inRiver)));
        const wink = sin(time.mul(dt.extra.w.mul(1.7).add(0.9)).add(dt.extra.z.mul(61))).mul(0.5).add(0.5);
        const moonPath = glade(at, n, as<V3>(u.moon), 0.09).mul(u.moonlight);
        const sunPath = glade(at, n, as<V3>(u.sun), 0.17).mul(smoothstep(-0.25, 0.25, u.sunlight));
        color = as<V3>(color.add(u.color.glint.mul(moonPath.add(sunPath.mul(1.5))).mul(wink.mul(wink).add(0.12)).mul(wet).mul(glitter)));

        // Snow crystals: each shines for the moment in which it stands at the right angle to the eye.
        const facet = abs(dt.extra.z.mul(57.3).add(view.mul(dt.extra.w.mul(3).add(2.6))).fract().sub(0.5));
        const spark = smoothstep(0.045, 0, facet).mul(step(0.62, dt.extra.w)).mul(smoothstep(210, 50, d)).mul(float(1).sub(wet));
        color = as<V3>(color.add(u.color.snow.mul(spark).mul(crystals).mul(lit.mul(0.8).add(0.3)).mul(environmentUniforms.music.detail.mul(0.7).add(0.75))));

        // The light of our own windows lies on the snow beside the line and stays with us.
        const pane = cos(at.x.mul((Math.PI * 2) / p.windowGap)).mul(0.5).add(0.5);
        const reach = exp(a.max(0).div(-5.5)).mul(mix(pane.mul(pane), float(0.4), smoothstep(2, 15, a)));
        const beside = reach.mul(smoothstep(-15.5, -13.4, at.y)).mul(p.windowLight).mul(float(1).sub(u.hour.mul(0.85)));
        color = as<V3>(color.add(warm.mul(beside).mul(lit.mul(0.5).add(0.6))));

        const high = smoothstep(150, 420, d).mul(smoothstep(0.12, 0.45, steep)).mul(p.peaks).add(1);
        const wave = clearFront(at).mul(p.wave).add(1);
        const swellOfMusic = environmentUniforms.music.swell.mul(0.24).add(0.9);
        const tight = float(1).sub(frameUniforms.danger.mul(0.14));
        return as<V3>(color.mul(high).mul(wave).mul(swellOfMusic).mul(tight).mul(calm(at, p.calm)).mul(u.gain));
      },
      scale: () => place.scale,
    });
    cloud.reactive.brightness.value = p.brightness;
    group.add(cloud.object);

    const sight = inSight(line, group);

    // What stands on this ground asks for its height by where it is in view.
    ctx.ground.provide((x, z0) => {
      const a = Math.min(LAND_FAR, -z0);
      return line.country.height(placeAt(line, x), a, regionAtNumber(x, a + VIEW, line.journey.from, line.frontsInView));
    });

    return {
      object: group,
      reactive: { ...cloud.reactive, glitter, crystals },
      update(frame) {
        tick(line, frame);
        sight.look();
      },
      setPresence(v) {
        presence.value = v;
        ground.mesh.visible = v > 0.004;
        cloud.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        ctx.ground.provide(null);
        ground.dispose();
        cloud.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};
