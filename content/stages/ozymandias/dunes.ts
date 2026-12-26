import { KING, KING_BODY, KING_SAND, PYRAMID, SPHINX, SPHINX_BODY, type Oval, type Standing } from './place.ts';

/**
 * The shape of the sand, in metres. `ground` is the plain as it lay when the pyramid was new; `heap` is what the
 * wind has laid on it since: a dune whose crest runs from the viewer up to the king and buries him to the belt, and
 * a drift round the sphinx. As a run goes on time goes back, and the heap sinks away.
 */

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How deep the ground lies about a thing: a hollow, longer towards the viewer (who looks into it) than away from him. */
function hollow(x: number, z: number, at: readonly [number, number], deep: number, wide: number, near: number, away: number): number {
  const far = Math.hypot(at[0], at[1]);
  const [dx, dz] = [x - at[0], z - at[1]];
  const along = -(dx * at[0] + dz * at[1]) / far;
  const across = (dz * at[0] - dx * at[1]) / far;
  return deep * Math.exp(-0.5 * ((along / (along > 0 ? near : away)) ** 2 + (across / wide) ** 2));
}

/** A place as seen from the middle of what stands in the sand: to its right, and before it (metres). */
function about(x: number, z: number, o: Standing, body: Oval): readonly [number, number] {
  const [c, s] = [Math.cos((o.turn * Math.PI) / 180), Math.sin((o.turn * Math.PI) / 180)];
  const [dx, dz] = [x - o.at[0], z - o.at[1]];
  return [dx * c - dz * s - body.middle[0], dx * s + dz * c - body.middle[1]];
}
/** How far a place is from where something stands in the sand (metres; less than none under it). */
export function awayFrom(x: number, z: number, o: Standing, body: Oval): number {
  const [p, q] = about(x, z, o, body);
  const r = Math.max(1e-3, Math.hypot(p / body.half[0], q / body.half[1]));
  return Math.hypot(p, q) * (1 - 1 / r);
}
/** Sand that the wind has piled up against it: a low bank all round, higher here and lower there. 0..1. */
function bank(x: number, z: number, o: Standing, body: Oval, wide: number): number {
  const away = Math.max(0, awayFrom(x, z, o, body));
  if (away > wide * 4) return 0;
  const a = Math.atan2(...about(x, z, o, body));
  return Math.exp(-((away / wide) ** 1.6)) * (0.74 + 0.16 * Math.sin(a * 2 + 0.6) + 0.1 * Math.sin(a * 5 + 2.1));
}

/** Low swells of the plain: they never repeat within sight. */
const swells = (x: number, z: number): number => 0.5 * Math.sin(x * 0.083 + z * 0.041 + 1.3 + Math.sin(z * 0.029) * 1.4) + 0.32 * Math.sin(z * 0.113 - x * 0.037 + 0.4 + Math.sin(x * 0.047 + 2) * 1.1) + 0.18 * Math.sin(x * 0.19 + z * 0.13 + 4.2);

/** Dunes on the plain far out: long backs that the wind has drawn up on one side and let fall on the other. */
function farDunes(x: number, z: number): number {
  const bend = 26 * Math.sin(z * 0.0081 + 0.7) + 17 * Math.sin(x * 0.0113 + z * 0.0047 + 2.1);
  const p = (x * 0.92 + z * 0.39 + bend) / 118;
  const t = p - Math.floor(p);
  const back = t < 0.74 ? smooth(0, 0.74, t) : 1 - smooth(0.74, 1, t);
  const patch = 0.5 + 0.5 * Math.sin(x * 0.0067 - z * 0.0052 + 1.1) * Math.cos(z * 0.0049 + x * 0.0021 + 0.3);
  return (back * 3.4 + 0.4) * patch;
}
/** And behind them the edge of the high desert, soft against the sky. */
const highland = (x: number, z: number): number => 20 + 11 * Math.sin(x * 0.00171 + 0.6 + 0.8 * Math.sin(z * 0.0009)) + 6 * Math.sin(x * 0.0047 + 1.9) + 3 * Math.sin(x * 0.0121 + z * 0.002);

/** How high the plain lies at a place. */
export function ground(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = -1.5 * smooth(25, 240, r);
  // It is level where the viewer stands and where things stand.
  const [dk, ds] = [Math.hypot(x - KING.at[0], z - KING.at[1]), Math.hypot(x - SPHINX.at[0], z - SPHINX.at[1])];
  h += swells(x, z) * 0.62 * smooth(7, 34, r) * (0.25 + 0.75 * smooth(6, 20, dk)) * (0.3 + 0.7 * smooth(12, 30, ds)) * (1 - 0.6 * smooth(120, 260, r));
  h += hollow(x, z, KING.at, KING.foot + KING_SAND * KING.size - PLAIN_AT_KING, 9, 13, 8);
  h += hollow(x, z, SPHINX.at, SPHINX.foot + 0.25 - PLAIN_AT_SPHINX, 15, 20, 14);
  h += 0.24 * bank(x, z, KING, KING_BODY, 1.1) + 0.3 * bank(x, z, SPHINX, SPHINX_BODY, 1.8);
  // Nothing stands before the foot of the pyramid but a low swell.
  const clear = smooth(95, 210, Math.hypot(x - PYRAMID.at[0], z - PYRAMID.at[1]));
  h += farDunes(x, z) * smooth(120, 330, r) * (0.24 + 0.76 * clear);
  h += highland(x, z) * smooth(1500, 2600, r);
  return h;
}
const PLAIN_AT_KING = -1.5 * smooth(25, 240, Math.hypot(...KING.at));
const PLAIN_AT_SPHINX = -1.5 * smooth(25, 240, Math.hypot(...SPHINX.at));

// ---------------------------------------------------------------- what the wind has laid on it

/** The crest of the dune: where it runs (metres), and how high it stands over the plain. It comes from far out at the left, lifts up to the king's belt, and runs down to where the viewer stands. */
export const CREST: readonly (readonly [x: number, z: number, high: number])[] = [
  [-66, -70, 0],
  [-46, -57, 2.3],
  [-30, -44.5, 4.9],
  [-18.2, -34.6, 5.75],
  [-12.3, -27.4, 4.5],
  [-10.9, -20.4, 2.9],
  [-7.6, -14.4, 1.35],
  [-1.4, -10.3, 0.4],
  [5, -8.4, 0],
];

/** A curve through all points of the crest. */
function crestAt(t: number, out: [number, number, number]): void {
  const n = CREST.length - 1;
  const s = Math.min(n - 1e-6, Math.max(0, t * n));
  const i = Math.floor(s);
  const u = s - i;
  const [a, b, c, d] = [CREST[Math.max(0, i - 1)]!, CREST[i]!, CREST[i + 1]!, CREST[Math.min(n, i + 2)]!];
  for (let k = 0; k < 3; k++) out[k] = 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * u + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * u * u + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * u * u * u);
  out[2] = Math.max(0, out[2]);
}
const MANY = 512;
/** The crest in short steps: x, z, height. */
export const LINE = new Float32Array(MANY * 3);
for (let i = 0; i < MANY; i++) {
  const p: [number, number, number] = [0, 0, 0];
  crestAt(i / (MANY - 1), p);
  LINE.set(p, i * 3);
}

/** How far along the crest each of these points is (metres). */
export const WAY = new Float32Array(MANY);
for (let i = 1; i < MANY; i++) WAY[i] = WAY[i - 1]! + Math.hypot(LINE[i * 3]! - LINE[i * 3 - 3]!, LINE[i * 3 + 1]! - LINE[i * 3 - 2]!);

/** How steep sand lies that has slid down in the lee: a rise of so much to a metre. */
export const LEE = 0.6;
/** How round the edge of the dune is (metres). */
const ROUND = 0.22;

/** The stretch of the crest that lies nearest: how far along it (metres). */
export function crestAlong(x: number, z: number): number {
  let [best, near] = [0, Infinity];
  for (let i = 0; i < MANY; i++) {
    const d = (LINE[i * 3]! - x) ** 2 + (LINE[i * 3 + 1]! - z) ** 2;
    if (d < near) [best, near] = [i, d];
  }
  // Between two of its points it goes over from one to the other.
  const [a, b] = [Math.max(0, best - 1), Math.min(MANY - 1, best + 1)];
  const [tx, tz] = [LINE[b * 3]! - LINE[a * 3]!, LINE[b * 3 + 1]! - LINE[a * 3 + 1]!];
  return WAY[best]! + ((x - LINE[best * 3]!) * tx + (z - LINE[best * 3 + 1]!) * tz) / Math.hypot(tx, tz);
}

/** How far the back of the dune reaches to the wind, for a crest that stands so high (metres). */
const reach = (high: number): number => 5 + high * 4.4;
/** How high its back lies at a place: what every part of the crest has drawn up behind itself, and the highest of it counts. */
function backAt(x: number, z: number): { readonly high: number; readonly near: number } {
  let [near, off, high] = [0, Infinity, 0];
  for (let i = 0; i < MANY; i += 8) {
    const d = (LINE[i * 3]! - x) ** 2 + (LINE[i * 3 + 1]! - z) ** 2;
    if (d < off) [near, off] = [i, d];
    const own = LINE[i * 3 + 2]!;
    const t = Math.min(1, Math.sqrt(d) / reach(own));
    high = Math.max(high, own * (1 - t) ** 2 * (1 + 2 * t));
  }
  return { high, near };
}
/** How high the edge stands at each of its points: the back runs up to it, and from there the lee falls. */
export const EDGE = Float32Array.from({ length: MANY }, (_, i) => backAt(LINE[i * 3]!, LINE[i * 3 + 1]!).high);

/** What of the dune lies at a place. To the wind it falls away slowly, in its lee as steeply as sand will lie. */
function dune(x: number, z: number): number {
  const { high: back, near } = backAt(x, z);
  if (back <= 0) return 0;
  let [best, off] = [near, Infinity];
  for (let i = Math.max(0, near - 7); i <= Math.min(MANY - 1, near + 7); i++) {
    const d = (LINE[i * 3]! - x) ** 2 + (LINE[i * 3 + 1]! - z) ** 2;
    if (d < off) [best, off] = [i, d];
  }
  // In the lee sand slides until it lies no steeper than it can: every part of the edge holds up a cone, and the highest of them counts. The edge is as round as wind leaves it, and the foot is soft, where the sand runs out.
  const cone = (i: number): number => EDGE[i]! - (Math.sqrt((LINE[i * 3]! - x) ** 2 + (LINE[i * 3 + 1]! - z) ** 2 + ROUND * ROUND) - ROUND) * LEE;
  let [top, falls] = [0, -Infinity];
  for (let i = 0; i < MANY; i += 8) {
    const c = cone(i);
    if (c > falls) [top, falls] = [i, c];
  }
  for (let i = Math.max(0, top - 7); i <= Math.min(MANY - 1, top + 7); i++) falls = Math.max(falls, cone(i));
  const soft = Math.min(0.32, back * 0.12);
  const lee = soft > 1e-4 ? Math.min(back, soft * Math.log1p(Math.exp(Math.min(40, falls / soft)))) : 0;
  // The lee is where the wind goes to: on the right hand of who walks up to the king. Round the ends of the crest one goes over into the other.
  const [p, q] = [Math.max(0, best - 1) * 3, Math.min(MANY - 1, best + 1) * 3];
  const [tx, tz] = [LINE[q]! - LINE[p]!, LINE[q + 1]! - LINE[p + 1]!];
  const side = (tx * (z - LINE[best * 3 + 1]!) - tz * (x - LINE[best * 3]!)) / (Math.hypot(tx, tz) * Math.max(Math.sqrt(off), 0.02));
  return lee + (back - lee) * smooth(-0.92, 0.92, side);
}

/** A drift about the sphinx: she lies in it to the breast. */
const drift = (x: number, z: number): number => {
  const [dx, dz] = [x - SPHINX.at[0], z - SPHINX.at[1]];
  const d = Math.hypot((dx + 1) / 19, (dz - 1.5) / 11);
  return 3.5 * Math.exp(-(d ** 2.4)) * (1 + 0.16 * Math.sin(dx * 0.31 + dz * 0.12));
};

/** What lies on the plain when a run begins. */
export const heap = (x: number, z: number): number => dune(x, z) * smooth(4.6, 10, Math.hypot(x, z)) + drift(x, z) + 0.5 * bank(x, z, KING, KING_BODY, 1.5);
