import { groundAt, lerp, smooth } from './land';
import { FACTS, PARKED, placed, type Spot } from './place';

/**
 * The way of Santa's sleigh: from where it stands before the cottage out over the snow and up behind
 * the house, across the moon, down over the valley to the Christmas tree, close past its star, and in
 * a last wide turn behind the board back to where it came from. One closed curve in plain numbers. It
 * never comes between the viewer and the board.
 */

/** A key of the flight: when (seconds) and where. On the snow its height is the snow's. */
interface Key {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const ahead = (metres: number): Spot => ({ x: PARKED.x + Math.sin(PARKED.heading) * metres, z: PARKED.z + Math.cos(PARKED.heading) * metres });
const down = (t: number, metres: number): Key => ({ t, ...ahead(metres), y: groundAt(ahead(metres)) });
const up = (t: number, x: number, z: number, y: number): Key => ({ t, x, y, z });
/** Before the moon: so many degrees beside its middle, far enough away that the whole team goes into its disc. */
const moonwards = (t: number, beside: number, y: number): Key => ({ t, ...placed(FACTS.moon + beside, 238), y });

const KEYS: readonly Key[] = [
  down(0, 0),
  down(1.4, 2.2),
  down(2.5, 10),
  up(3.3, 27.5, 3.2, -7),
  up(4.1, 38, -1, -2.5),
  up(4.9, 47.5, -16, 3),
  up(5.9, 60, -47, 14),
  up(7.2, 84, -104, 34),
  moonwards(8.6, 4.3, 62),
  moonwards(9.5, 0, 63.2),
  moonwards(10.4, -4.3, 62),
  up(11.7, 36, -196, 52),
  up(13, -24, -176, 40),
  up(14.2, -66, -128, 28),
  up(15.3, -79, -76, 18),
  up(16.2, -63, -33, 9.6),
  up(17, -41, -6, 6.8),
  // Close past the star of the tree.
  up(17.7, -24, 2.5, 6.2),
  up(18.4, -10.5, -6.5, 5.6),
  up(19.1, -3, -25, 6),
  up(20, -5, -54, 5),
  up(20.9, -22, -75, 3),
  up(21.8, -43, -67, -1),
  up(22.6, -41.5, -46, -4.6),
  up(23.3, -30, -33.5, -7.3),
  down(24.05, -30),
  down(24.85, -16),
  down(25.65, -7),
  down(26.6, -1.6),
  down(27.6, 0),
];
/** Seconds the whole of it takes, and when it leaves the snow, passes the moon and the tree, and is down again. */
export const LASTS = KEYS[KEYS.length - 1]!.t;
export const LEAVES = 2.6;
export const AT_MOON = 9.5;
export const AT_TREE = 17.9;
export const LANDS = 24.1;

const STEPS = 1600;

export interface Flight {
  /** Metres of way behind it, `t` seconds after it has set out. */
  metresAt(t: number): number;
  /** Where the way is after so many metres (before 0 and after its end it goes on as it began): x, y, z. */
  placeAt(metres: number, out: [number, number, number]): [number, number, number];
  readonly long: number;
}

/** A smooth curve through the keys, in time (the tangents of its two ends are the way it stands). */
function curve(t: number): Key {
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1]!.t) i++;
  const [a, b] = [KEYS[i]!, KEYS[i + 1]!];
  const [p, n] = [KEYS[i - 1], KEYS[i + 2]];
  const span = b.t - a.t;
  const u = Math.min(1, Math.max(0, (t - a.t) / span));
  const of = (k: 'x' | 'y' | 'z'): number => {
    const m0 = p ? ((b[k] - p[k]) / (b.t - p.t)) * span : 0;
    const m1 = n ? ((n[k] - a[k]) / (n.t - a.t)) * span : 0;
    const [u2, u3] = [u * u, u * u * u];
    return (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * m1;
  };
  return { t, x: of('x'), y: of('y'), z: of('z') };
}

/** 1 while he greets the viewer, close by the star of the tree: he tips the sleigh towards them, or its side would hide him. */
export const greeting = (t: number): number => smooth(AT_TREE - 1.9, AT_TREE - 0.7, t) * smooth(AT_TREE + 1.5, AT_TREE + 0.5, t);

/** 1 while it runs on the snow, 0 in the air. */
export const onSnow = (t: number): number => Math.max(smooth(LEAVES + 0.55, LEAVES, t), smooth(LANDS - 0.5, LANDS, t));

export function flightOf(): Flight {
  const places = new Float32Array((STEPS + 1) * 3);
  const way = new Float32Array(STEPS + 1);
  for (let i = 0; i <= STEPS; i++) {
    const k = curve((i / STEPS) * LASTS);
    const snow = groundAt(k);
    places.set([k.x, lerp(Math.max(k.y, snow), snow, onSnow(k.t)), k.z], i * 3);
    if (i > 0) way[i] = way[i - 1]! + Math.hypot(places[i * 3]! - places[i * 3 - 3]!, places[i * 3 + 1]! - places[i * 3 - 2]!, places[i * 3 + 2]! - places[i * 3 - 1]!);
  }
  const long = way[STEPS]!;
  const metresAt = (t: number): number => {
    const u = Math.min(STEPS, Math.max(0, (t / LASTS) * STEPS));
    const i = Math.min(STEPS - 1, Math.floor(u));
    return lerp(way[i]!, way[i + 1]!, u - i);
  };
  const placeAt = (metres: number, out: [number, number, number]): [number, number, number] => {
    // It ends where it begins, and looks the same way there.
    const m = ((metres % long) + long) % long;
    let [lo, hi] = [0, STEPS];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (way[mid]! <= m) lo = mid;
      else hi = mid;
    }
    const u = (m - way[lo]!) / Math.max(1e-6, way[hi]! - way[lo]!);
    for (let c = 0; c < 3; c++) out[c] = lerp(places[lo * 3 + c]!, places[hi * 3 + c]!, u);
    return out;
  };
  return { metresAt, placeAt, long };
}

/** The tracks it leaves in the snow, from where it comes down to where it leaves the ground: points a metre apart. */
export function tracksOf(flight: Flight): Spot[] {
  const out: Spot[] = [];
  const at: [number, number, number] = [0, 0, 0];
  const [from, to] = [flight.metresAt(LANDS + 0.05) - flight.long, flight.metresAt(LEAVES + 0.05)];
  for (let m = from; m <= to; m += 0.5) {
    flight.placeAt(m, at);
    out.push({ x: at[0], z: at[2] });
  }
  return out;
}

/** Where a place lies in the tracks: metres across them (positive on their right) and along them. Far away from them: 9 metres across. */
export function inTracks(p: Spot, tracks: readonly Spot[]): readonly [number, number] {
  let best = 9;
  let along = 0;
  for (let i = 0; i < tracks.length - 1; i++) {
    const [a, b] = [tracks[i]!, tracks[i + 1]!];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const long = Math.hypot(dx, dz);
    if (long < 1e-4) continue;
    const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (long * long);
    // Before its first and behind its last point the tracks have run out.
    if ((i > 0 && t < 0) || t > 1 || (i === 0 && t < -1)) continue;
    const across = ((p.x - a.x) * -dz + (p.z - a.z) * dx) / long;
    if (Math.abs(across) < Math.abs(best)) [best, along] = [across, (i + t) * 0.5];
  }
  return [best, along];
}
