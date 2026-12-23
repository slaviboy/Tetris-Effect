import { Noise2, seeded } from '@prismfall/sdk';
import type { Place } from './director';
import { FIELD } from './field';
import { cellOf, inCell, RING, type RingLayer, type RingRules } from './rings';
import { EYE, inPicture, onBank, seenAt, type BankLine, type Slope, type Terraces } from './terraces';

/**
 * Where everything that is drawn in dots stands (pure TypeScript, tested in placing.test.ts): the
 * seedlings in their rows, the grass on the banks, the places where rain is seen to fall, the lips
 * the water spills over, the banks people walk along with lanterns and the places where the lanterns
 * of a QUAD are set down. All of it is read off the land, and all of it keeps clear of the board:
 * what shines or moves stands at least `BRIGHT_CONE` degrees off its axis, what is dark and quiet
 * at least `QUIET_CONE`.
 */

export const BRIGHT_CONE = 20.5;
export const QUIET_CONE = 14;
/** The widest screen shows about 42 degrees to each side; a little more is dressed for the camera's sway. */
export const EDGE = 45;

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/** Where the drops of landings may fall: units from the eye and degrees off the board's axis (21.5 to 33 shows on 16:9 and 21:9). */
export const DROP_REACH = { near: 50, far: 96, from: 21.5, to: 33, count: 8, apart: 6 } as const;

/** The open waters near the viewer: on each hill the places with the most room round them, well apart, and high enough in the picture for the rings to show. */
export function openWaters(land: Terraces, at: { near: number; far: number; from: number; to: number; count: number; apart: number }): [Place[], Place[]] {
  const o: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
  const side = (sign: -1 | 1): Place[] => {
    const found: Place[] = [];
    for (let r = at.near; r <= at.far; r += 1.25) {
      for (let a = at.from; a <= at.to; a += 0.8) {
        const x = EYE.x + Math.sin(a * sign * RAD) * r;
        const z = EYE.z - Math.cos(a * RAD) * r;
        land.slope(x, z, o);
        const k = land.step(o.s);
        if (k < 0 || k >= land.count) continue;
        const y = land.levels[k] as number;
        const room = Math.min((o.s - y - land.bankSpan(k, o.g, land.bankWidth(x, z))) / o.g, ((land.levels[k + 1] as number) - o.s) / o.g);
        if (room > 0.8 && inPicture(y, z) > -0.86) found.push({ x, y, z, azimuth: a * sign, room });
      }
    }
    // Room counts, and nearness.
    const worth = (p: Place): number => Math.min(p.room, 4) - Math.hypot(p.x - EYE.x, p.z - EYE.z) * 0.035;
    found.sort((p, q) => worth(q) - worth(p));
    const kept: Place[] = [];
    for (const p of found) {
      if (kept.length >= at.count) break;
      if (kept.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > at.apart) && land.inSight(p.x, p.y + 0.05, p.z)) kept.push(p);
    }
    return kept;
  };
  return [side(-1), side(1)];
}

/** A lot of falling rain: how many drops, how far from the eye they come down (units), and from how many degrees off the board's axis they begin to thin, and to what share. */
export interface RainLot {
  readonly count: number;
  readonly near: number;
  readonly far: number;
  readonly calm: readonly [none: number, all: number, share: number];
}

/** Drops of rain: where each comes down, and from how high it is seen to fall. */
export interface Rainfall {
  readonly count: number;
  /** x, y, z of the place it comes down. */
  readonly foot: Float32Array;
  /** Height of its fall (from just above the upper edge of the picture), and the number of its lot. */
  readonly fall: Float32Array;
}

/** Rain over the whole picture, lot by lot, even across it and even into its depth as the eye sees it. */
export function rainfall(land: Terraces, lots: readonly RainLot[], seed: number): Rainfall {
  const rand = seeded(seed);
  const foot: number[] = [];
  const fall: number[] = [];
  lots.forEach((lot, li) => {
    for (let i = 0; i < lot.count; i++) {
      const a = (rand() * 2 - 1) * EDGE;
      const r = lot.near * Math.pow(lot.far / lot.near, rand());
      const [none, all, share] = lot.calm;
      const t = Math.min(1, Math.max(0, (Math.abs(a) - none) / (all - none)));
      if (rand() > share + (1 - share) * t * t * (3 - 2 * t)) continue;
      const x = EYE.x + Math.sin(a * RAD) * r;
      const z = EYE.z - Math.cos(a * RAD) * r;
      const y = land.height(x, z);
      foot.push(x, y, z);
      fall.push(EYE.y + r * Math.tan(23 * RAD) - y, li);
    }
  });
  return { count: fall.length / 2, foot: new Float32Array(foot), fall: new Float32Array(fall) };
}

/** A cell of water in which single drops are seen to fall (see rings.ts). */
export interface RainCell {
  readonly ix: number;
  readonly iz: number;
  readonly level: number;
  /** Middle of the cell. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly away: number;
}

/** The cells of open water between `near` and `far` whose drops get a crown: those with water all round, at most `count`, nearer ones first. */
export function rainCells(land: Terraces, rules: RingRules, layer: RingLayer, o: { near: number; far: number; count: number; seed: number }): RainCell[] {
  const rand = seeded(o.seed);
  const s: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
  const found = new Map<string, RainCell & { worth: number }>();
  const pitch = rules.apart * layer.size * 0.6;
  const wide = Math.sin(EDGE * RAD) * o.far;
  for (let gx = -wide; gx <= wide; gx += pitch) {
    for (let gz = EYE.z - o.far; gz <= EYE.z - o.near * Math.cos(EDGE * RAD); gz += pitch) {
      const k = land.step(land.smooth(gx, gz));
      if (k < 0 || k >= land.count) continue;
      const { ix, iz } = cellOf(rules, layer, gx, gz, k);
      const id = `${ix},${iz},${k}`;
      if (found.has(id)) continue;
      const mid = inCell(rules, layer, ix, iz, k, 0.5, 0.5);
      const y = land.levels[k] as number;
      const seen = seenAt(mid.x, y, mid.z);
      if (Math.abs(seen.azimuth) < BRIGHT_CONE - 2 || Math.abs(seen.azimuth) > EDGE || seen.distance < o.near || seen.distance > o.far || inPicture(y, mid.z) < -1.05) continue;
      land.slope(mid.x, mid.z, s);
      if (land.step(s.s) !== k) continue;
      const room = Math.min((s.s - y - land.bankSpan(k, s.g, land.bankWidth(mid.x, mid.z))) / s.g, ((land.levels[k + 1] as number) - s.s) / s.g);
      if (room < rules.apart * layer.size * RING.wander * 0.5 + 0.12) continue;
      found.set(id, { ix, iz, level: k, x: mid.x, y, z: mid.z, away: seen.distance, worth: seen.distance * (0.75 + rand() * 0.5) });
    }
  }
  return [...found.values()]
    .sort((p, q) => p.worth - q.worth)
    .slice(0, o.count)
    .map(({ ix, iz, level, x, y, z, away }) => ({ ix, iz, level, x, y, z, away }));
}

/** A blade or a tuft: where it stands, how tall it is, and what decides when it is there. */
export interface Plants {
  readonly count: number;
  /** x, y, z of the foot. */
  readonly foot: Float32Array;
  /** Height, lean x, lean z, and the order in which its field is planted (0..1; -1 for grass, which is always there). */
  readonly form: Float32Array;
  /** Distance from the eye. */
  readonly away: Float32Array;
}

/** When the field at a place is planted (the shaders' `fieldNode`). */
export function fieldOrder(x: number, z: number, level: number): number {
  const [far, fast, own] = FIELD.bend;
  const across = Math.atan2(x - EYE.x, EYE.z - z) / FIELD.span + level * FIELD.step + far * Math.sin(Math.hypot(x - EYE.x, z - EYE.z) * fast + level * own);
  const v = Math.floor(across) * FIELD.turn + level * FIELD.lift;
  return v - Math.floor(v);
}

/** Where the planted land ends towards the board: an uneven line some degrees outside the calm cone, as fields end that nobody has planted yet. */
const EDGES = new Noise2(211);
const planted = (x: number, z: number, azimuth: number): boolean => Math.abs(azimuth) > BRIGHT_CONE - 2.6 + EDGES.get(x / 5.5, z / 7) * 4;
/** And where the lanterns of a QUAD end: up to some seven degrees farther out, or they would stand along a straight line beside the board. */
const reached = (x: number, z: number, azimuth: number, chance: number): boolean => Math.abs(azimuth) > BRIGHT_CONE + Math.max(0, EDGES.get(x / 13 + 60, z / 16) + 0.12) * 9 + chance * 1.6;

const inView = (azimuth: number, cone: number): boolean => Math.abs(azimuth) > cone && Math.abs(azimuth) < EDGE;

/** A stretch of one step that stays open water: x, z of its middle, and its least radius. */
export type Fallow = readonly [x: number, z: number, radius: number];

/**
 * Seedlings, `blades` to a plant near by and fewer farther off, in rows that follow the bank of
 * their step: set out as they are by hand, each between two of the row before it, wider apart the
 * farther off, where the eye could not part them. Nothing is planted in `fallow` water.
 */
export function seedlings(
  land: Terraces,
  most: number,
  o: { near: number; far: number; along: number; between: number; height: readonly [number, number]; blades: number; fallow?: readonly Fallow[]; seed: number },
): Plants {
  const rand = seeded(o.seed);
  const open = (o.fallow ?? []).map(([x, z, radius]) => ({ x, z, radius, level: land.step(land.smooth(x, z)) }));
  /** The radius is the least: the last plants stand in an uneven line, here and there a little farther off. */
  const bare = (x: number, z: number, level: number): boolean => open.some((f) => f.level === level && Math.hypot(x - f.x, z - f.z) < f.radius * (1 + Math.max(0, EDGES.get(x / 3 + 30, z / 3)) * 0.5));
  const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
  const at: number[] = [];
  for (const line of land.banks()) {
    const y = land.levels[line.level] as number;
    const top = land.levels[line.level + 1] as number;
    if (y > EYE.y - 2) continue;
    for (let t = 0.3; t < line.length; ) {
      onBank(land, line, t, 1, spot);
      const away = Math.hypot(spot.x - EYE.x, spot.z - EYE.z);
      const coarse = Math.pow(Math.max(1, away / 58), 0.85);
      t += o.along * coarse * (0.85 + rand() * 0.3);
      if (away < o.near || away > o.far) continue;
      const gap = o.between * coarse;
      for (let j = 0; j < 24; j++) {
        const d = 0.42 + j * gap + (rand() - 0.5) * 0.16;
        const aside = (j % 2) * 0.5 * o.along * coarse;
        const x = spot.x + spot.ux * d - spot.uz * aside + (rand() - 0.5) * 0.18 * coarse;
        const z = spot.z + spot.uz * d + spot.ux * aside + (rand() - 0.5) * 0.18 * coarse;
        const s = land.smooth(x, z);
        if (s > top - 0.14 * land.rise(line.level) || s < y) break;
        const seen = seenAt(x, y, z);
        if (!inView(seen.azimuth, QUIET_CONE) || !planted(x, z, seen.azimuth) || bare(x, z, line.level)) continue;
        // Rows fill from the bank outward, a plant at a time.
        at.push(x, y, z, fieldOrder(x, z, line.level) + Math.min(0.05, j * 0.006) + rand() * 0.008, seen.distance);
      }
    }
  }
  const found = at.length / 5;
  /** Blades of a plant that far away. */
  const tuft = (away: number): number => Math.max(Math.min(2, o.blades), Math.round(o.blades * Math.min(1, Math.pow(56 / away, 0.9))));
  let whole = 0;
  for (let i = 0; i < found; i++) whole += tuft(at[i * 5 + 4] as number);
  const keep = Math.min(1, most / Math.max(1, whole));
  const foot: number[] = [];
  const form: number[] = [];
  const dist: number[] = [];
  for (let i = 0; i < found; i++) {
    if (rand() > keep) continue;
    const away = at[i * 5 + 4] as number;
    const tall = (o.height[0] + rand() * (o.height[1] - o.height[0])) * Math.pow(Math.max(1, away / 70), 0.35);
    const turn = rand() * TAU;
    const n = tuft(away);
    for (let b = 0; b < n; b++) {
      const a = turn + (b / n) * TAU + (rand() - 0.5) * 0.9;
      // One blade stands nearly upright, the others lean out round it.
      const lean = tall * (b === 0 ? 0.06 : 0.2 + rand() * 0.42);
      const spread = 0.04;
      foot.push((at[i * 5] as number) + Math.cos(a) * spread, at[i * 5 + 1] as number, (at[i * 5 + 2] as number) + Math.sin(a) * spread);
      form.push(tall * (b === 0 ? 1.05 : 0.6 + rand() * 0.4), Math.cos(a) * lean, Math.sin(a) * lean, Math.min(0.999, at[i * 5 + 3] as number));
      dist.push(away);
    }
  }
  return { count: dist.length, foot: new Float32Array(foot), form: new Float32Array(form), away: new Float32Array(dist) };
}

/**
 * Which plants are seen mirrored in the water they stand in: near ones, where the mirrored tip still
 * falls on their own step and not on its bank. At most `most`, chosen at random.
 */
export function mirroredPlants(land: Terraces, plants: Plants, o: { far: number; most: number; seed: number }): number[] {
  const rand = seeded(o.seed);
  const out: number[] = [];
  for (let i = 0; i < plants.count; i++) {
    if ((plants.away[i] as number) > o.far) continue;
    const y = plants.foot[i * 3 + 1] as number;
    const above = EYE.y - y;
    const share = above / (above + (plants.form[i * 4] as number));
    const x = EYE.x + ((plants.foot[i * 3] as number) + (plants.form[i * 4 + 1] as number) - EYE.x) * share;
    const z = EYE.z + ((plants.foot[i * 3 + 2] as number) + (plants.form[i * 4 + 2] as number) - EYE.z) * share;
    const s = land.smooth(x, z);
    const k = land.step(s);
    if (k < 0 || k >= land.count || Math.abs((land.levels[k] as number) - y) > 1e-3 || s - y < 0.34 * land.rise(k)) continue;
    out.push(i);
  }
  while (out.length > o.most) {
    const drop = Math.floor(rand() * out.length);
    out[drop] = out[out.length - 1] as number;
    out.pop();
  }
  return out;
}

/** Grass along the lips of the banks, in tufts, leaning out over the wall. */
export function fringe(land: Terraces, most: number, o: { near: number; far: number; along: number; height: readonly [number, number]; seed: number }): Plants {
  const rand = seeded(o.seed);
  const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
  const foot: number[] = [];
  const form: number[] = [];
  const dist: number[] = [];
  for (const line of land.banks()) {
    // Tufts: how thick the grass stands changes along the bank.
    const p1 = rand() * TAU;
    const p2 = rand() * TAU;
    for (let t = 0; t < line.length; ) {
      onBank(land, line, t, 0.05 + rand() * 0.5, spot);
      const away = Math.hypot(spot.x - EYE.x, spot.z - EYE.z);
      const coarse = Math.pow(Math.max(1, away / 55), 1.12);
      t += o.along * coarse * (0.4 + rand() * 1.2);
      if (away < o.near || away > o.far) continue;
      const seen = seenAt(spot.x, spot.y, spot.z);
      if (!inView(seen.azimuth, QUIET_CONE)) continue;
      if (Math.abs(seen.azimuth) < BRIGHT_CONE && rand() > (Math.abs(seen.azimuth) - QUIET_CONE) / (BRIGHT_CONE - QUIET_CONE)) continue;
      const thick = 0.5 + 0.3 * Math.sin(t * 0.31 + p1) + 0.2 * Math.sin(t * 0.83 + p2);
      if (rand() > 0.25 + thick * 0.85) continue;
      const tall = (o.height[0] + (o.height[1] - o.height[0]) * rand() * (0.35 + thick * 0.65)) * Math.pow(Math.max(1, away / 70), 0.3);
      const a = rand() * TAU;
      const out = 0.12 + rand() * 0.45;
      foot.push(spot.x, spot.y - 0.04, spot.z);
      form.push(tall, (-spot.ux * out + Math.cos(a) * 0.3) * tall, (-spot.uz * out + Math.sin(a) * 0.3) * tall, -1);
      dist.push(seen.distance);
    }
  }
  const all = dist.length;
  if (all <= most) return { count: all, foot: new Float32Array(foot), form: new Float32Array(form), away: new Float32Array(dist) };
  // Too many for this quality: leave out at random, never a stretch of bank.
  const f2: number[] = [];
  const g2: number[] = [];
  const d2: number[] = [];
  for (let i = 0; i < all; i++) {
    if (rand() > most / all) continue;
    f2.push(foot[i * 3] as number, foot[i * 3 + 1] as number, foot[i * 3 + 2] as number);
    g2.push(form[i * 4] as number, form[i * 4 + 1] as number, form[i * 4 + 2] as number, form[i * 4 + 3] as number);
    d2.push(dist[i] as number);
  }
  return { count: d2.length, foot: new Float32Array(f2), form: new Float32Array(g2), away: new Float32Array(d2) };
}

/** A place where water can come over a bank. */
export interface Lip {
  readonly x: number;
  readonly z: number;
  /** Where it leaves the bank, and the water it falls into. */
  readonly from: number;
  readonly to: number;
  /** Downhill, a unit vector on the ground plane. */
  readonly dx: number;
  readonly dz: number;
  readonly level: number;
  readonly away: number;
}

/** Places along the banks, `apart` units from each other near by and wider farther off. */
export function lips(land: Terraces, o: { near: number; far: number; apart: number; cone: number; seed: number }): Lip[] {
  const rand = seeded(o.seed);
  const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
  const out: Lip[] = [];
  for (const line of land.banks()) {
    if (line.level === 0) continue;
    const y = land.levels[line.level] as number;
    for (let t = rand() * o.apart; t < line.length; ) {
      onBank(land, line, t, 0, spot);
      const away = Math.hypot(spot.x - EYE.x, spot.z - EYE.z);
      t += o.apart * Math.pow(Math.max(1, away / 60), 1.1) * (0.6 + rand() * 0.8);
      const seen = seenAt(spot.x, spot.y, spot.z);
      if (away < o.near || away > o.far || !inView(seen.azimuth, o.cone) || inPicture(spot.y, spot.z) < -1.1) continue;
      // Water that falls away from the eye, behind its own bank, is not seen.
      const facing = (spot.ux * (spot.x - EYE.x) + spot.uz * (spot.z - EYE.z)) / away;
      if (facing < -0.15) continue;
      out.push({ x: spot.x, z: spot.z, from: y + land.shape.bank.height, to: land.levels[line.level - 1] as number, dx: -spot.ux, dz: -spot.uz, level: line.level, away });
    }
  }
  return out;
}

/** A way uphill that mist takes: where it begins, how far it goes, and how much its middle lies above (or below) the straight line. */
export interface Climb {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly mid: number;
  readonly away: number;
}

/** Ways up the slopes of both hills, `cone` degrees or more off the board's axis from beginning to end, of which at least the share `across` is seen from the side. */
export function climbs(land: Terraces, count: number, o: { near: number; far: number; cone: number; length: readonly [number, number]; across: number; seed: number }): Climb[] {
  const rand = seeded(o.seed);
  const s: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
  const out: Climb[] = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const a = (o.cone + Math.pow(rand(), 1.2) * (EDGE + 4 - o.cone)) * (rand() < 0.5 ? -1 : 1);
    const r = o.near * Math.pow(o.far / o.near, rand());
    const x = EYE.x + Math.sin(a * RAD) * r;
    const z = EYE.z - Math.cos(a * RAD) * r;
    const long = o.length[0] + rand() * (o.length[1] - o.length[0]);
    let px = x;
    let pz = z;
    const at: [number, number][] = [];
    for (let i = 0; i < 6; i++) {
      land.slope(px, pz, s);
      px += (s.ux * long) / 6;
      pz += (s.uz * long) / 6;
      at.push([px, pz]);
    }
    if ([[x, z] as const, ...at].some(([qx, qz]) => Math.abs(seenAt(qx, 0, qz).azimuth) < o.cone)) continue;
    const y = land.smooth(x, z);
    const top = land.smooth(px, pz);
    const [mx, mz] = at[2] as [number, number];
    // One that runs straight away from the eye would stand in the picture as a knot of dots.
    const turn = Math.abs(seenAt(px, 0, pz).azimuth - seenAt(x, 0, z).azimuth) * RAD * r;
    if (turn < o.across * long) continue;
    out.push({ x, y, z, dx: px - x, dy: top - y, dz: pz - z, mid: land.smooth(mx, mz) - (y + top) / 2, away: r });
  }
  return out;
}

/** A point on the grass of a bank: where it is, and how far along the bank. */
export interface Dew {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly along: number;
  readonly level: number;
  readonly away: number;
}

/** Drops that hang in the wet grass along the lips of all banks, `apart` units from each other near by and wider farther off. */
export function dewLines(land: Terraces, most: number, o: { near: number; far: number; apart: number; high: number; seed: number }): Dew[] {
  const rand = seeded(o.seed);
  const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
  const out: Dew[] = [];
  for (const line of land.banks()) {
    for (let t = rand() * o.apart; t < line.length; ) {
      onBank(land, line, t, rand() * 0.35, spot);
      const seen = seenAt(spot.x, spot.y, spot.z);
      const at = t;
      t += o.apart * Math.pow(Math.max(1, seen.distance / 55), 1.15) * (0.35 + rand() * 1.3);
      if (seen.distance < o.near || seen.distance > o.far || !inView(seen.azimuth, QUIET_CONE)) continue;
      // Fewer towards the board.
      if (Math.abs(seen.azimuth) < BRIGHT_CONE + 2 && rand() > Math.pow((Math.abs(seen.azimuth) - QUIET_CONE) / (BRIGHT_CONE + 2 - QUIET_CONE), 2)) continue;
      out.push({ x: spot.x + (rand() - 0.5) * 0.16, y: spot.y + 0.03 + rand() * rand() * o.high, z: spot.z + (rand() - 0.5) * 0.16, along: at, level: line.level, away: seen.distance });
    }
  }
  // Too many for this quality: leave out at random, never a stretch of bank.
  if (out.length <= most) return out;
  const keep = most / out.length;
  return out.filter(() => rand() < keep);
}

/** Places on the water about a bearing, as the light of the moon or the sun glitters on it: denser towards the bearing, `wide` degrees to each side. */
export function glitterPlaces(land: Terraces, count: number, o: { azimuth: number; wide: number; near: number; far: number; seed: number }): Place[] {
  const rand = seeded(o.seed);
  const s: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
  const out: Place[] = [];
  for (let tries = 0; out.length < count && tries < count * 6; tries++) {
    const a = o.azimuth + (rand() + rand() - 1) * o.wide * 1.4;
    if (Math.abs(a) < BRIGHT_CONE || Math.abs(a) > EDGE) continue;
    const r = o.near * Math.pow(o.far / o.near, rand());
    const x = EYE.x + Math.sin(a * RAD) * r;
    const z = EYE.z - Math.cos(a * RAD) * r;
    land.slope(x, z, s);
    const k = land.step(s.s);
    if (k < 0 || k >= land.count) continue;
    const y = land.levels[k] as number;
    if (y > EYE.y - 1.5) continue;
    const room = Math.min((s.s - y - land.bankSpan(k, s.g, land.bankWidth(x, z))) / s.g, ((land.levels[k + 1] as number) - s.s) / s.g);
    if (room > 0.12) out.push({ x, y, z, azimuth: a, room });
  }
  return out;
}

/** Places over the fields of the lower steps, in loose companies, for fireflies. */
export function overFields(land: Terraces, count: number, o: { near: number; far: number; seed: number }): { x: number; y: number; z: number; company: number }[] {
  const rand = seeded(o.seed);
  const out: { x: number; y: number; z: number; company: number }[] = [];
  let company = 0;
  for (let tries = 0; out.length < count && tries < count * 4; tries++) {
    const a = (BRIGHT_CONE + 3 + rand() * (EDGE - BRIGHT_CONE - 4)) * (rand() < 0.5 ? -1 : 1);
    const r = o.near * Math.pow(o.far / o.near, rand());
    const n = 5 + Math.floor(rand() * 11);
    company++;
    for (let i = 0; i < n && out.length < count; i++) {
      const x = EYE.x + Math.sin(a * RAD) * r + (rand() + rand() - 1) * 7;
      const z = EYE.z - Math.cos(a * RAD) * r + (rand() + rand() - 1) * 7;
      const k = land.step(land.smooth(x, z));
      const y = k >= 0 && k < land.count ? (land.levels[k] as number) : land.smooth(x, z);
      // Their dance carries them two units: none may come near the board.
      if (Math.abs(seenAt(x, y, z).azimuth) < BRIGHT_CONE + 2.6) continue;
      out.push({ x, y: y + 0.5 + rand() * rand() * 2.6, z, company });
    }
  }
  return out;
}

/** A lantern set down on a bank. */
export interface Site {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly level: number;
  readonly away: number;
  /** 0 on the lowest bank .. 1 on the highest: when it is lit. */
  readonly order: number;
  /** Height of the water its reflection is seen in, or null where only banks lie in the way. */
  readonly water: number | null;
}

/**
 * The water in which the eye sees a light at (x, y, z) mirrored: the step whose surface the mirrored
 * line of sight meets, looked for downhill from the light; null if a bank is in the way everywhere.
 */
export function mirrorLevel(land: Terraces, x: number, y: number, z: number): number | null {
  for (let k = Math.min(land.count - 1, land.step(land.smooth(x, z))); k >= 0; k--) {
    const w = land.levels[k] as number;
    if (w >= y) continue;
    const above = EYE.y - w;
    if (above <= 0.5) continue;
    const share = above / (above + (y - w));
    if (share < 0.45) return null;
    const qx = EYE.x + (x - EYE.x) * share;
    const qz = EYE.z + (z - EYE.z) * share;
    if (land.ground(qx, qz) === 'water' && Math.abs(land.height(qx, qz) - w) < 1e-6 && land.inSight(qx, w + 0.02, qz)) return w;
  }
  return null;
}

/**
 * Lanterns along all the banks of both hills, lowest to highest, never two within a pace of each
 * other. Near ones are only set where their reflection is seen.
 */
export function lanternSites(land: Terraces, count: number, o: { near: number; far: number; apart: number; seed: number; height: number }): Site[] {
  const rand = seeded(o.seed);
  const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
  const lines = land.banks();
  const found: Site[] = [];
  for (const line of lines) {
    for (let t = rand() * 2; t < line.length; ) {
      onBank(land, line, t, 0.35, spot);
      const away = Math.hypot(spot.x - EYE.x, spot.z - EYE.z);
      const step = o.apart * Math.pow(Math.max(1, away / 60), 0.9);
      // In small groups, as people stand, with gaps between them.
      t += rand() < 0.68 ? step * (0.5 + rand() * 0.6) : step * (2 + rand() * 3.4);
      if (away < o.near || away > o.far) continue;
      const seen = seenAt(spot.x, spot.y, spot.z);
      if (!inView(seen.azimuth, BRIGHT_CONE) || !reached(spot.x, spot.z, seen.azimuth, rand())) continue;
      const y = spot.y + o.height;
      // The first to be lit are the lowest that are seen.
      if (!land.inSight(spot.x, y, spot.z) || inPicture(y, spot.z) < -1.02) continue;
      const water = mirrorLevel(land, spot.x, y, spot.z);
      if (water === null && away < 150 && spot.y < EYE.y - 4) continue;
      found.push({ x: spot.x, y, z: spot.z, level: line.level, away, order: 0, water });
    }
  }
  // Enough of every level: thin out the crowded ones first.
  const levels = new Map<number, Site[]>();
  for (const s of found) levels.set(s.level, [...(levels.get(s.level) ?? []), s]);
  const kept: Site[] = [];
  let left = count;
  const byCrowd = [...levels.values()].sort((a, b) => a.length - b.length);
  byCrowd.forEach((sites, i) => {
    const share = Math.min(sites.length, Math.round(left / (byCrowd.length - i)));
    left -= share;
    // A random choice of `share` of them.
    for (let j = 0; j < share; j++) {
      const pick = j + Math.floor(rand() * (sites.length - j));
      [sites[j], sites[pick]] = [sites[pick] as Site, sites[j] as Site];
      kept.push(sites[j] as Site);
    }
  });
  const used = kept.map((s) => s.level);
  const lo = Math.min(...used);
  const hi = Math.max(...used);
  // One level after another, each running along its bank a little ahead of the next.
  return kept.map((s) => ({ ...s, order: Math.min(1, Math.max(0, (s.level - lo + rand() * 0.9) / Math.max(1, hi - lo + 0.9))) })).sort((a, b) => a.order - b.order);
}

/** A stretch of bank a person walks along: x, y, z every `PATH_STEP` units. */
export interface Path {
  readonly points: Float32Array;
  readonly length: number;
  readonly level: number;
  readonly side: -1 | 1;
  readonly away: number;
}
export const PATH_STEP = 0.8;

/**
 * Banks to walk along: on each hill `each` stretches, near, middling and far, that stay clear of the
 * board, inside the picture at 16:9 as well as 21:9, and in sight.
 */
export function walkingPaths(land: Terraces, each: number, o: { near: number; far: number; from: number; to: number; least: number }): Path[] {
  const spot = { x: 0, y: 0, z: 0, ux: 0, uz: 0 };
  const all: Path[] = [];
  for (const line of land.banks()) {
    let run: number[] = [];
    const end = (l: BankLine): void => {
      const n = run.length / 3;
      const length = (n - 1) * PATH_STEP;
      if (length >= o.least) {
        const m = Math.floor(n / 2) * 3;
        all.push({ points: new Float32Array(run), length, level: l.level, side: (run[m] as number) < 0 ? -1 : 1, away: Math.hypot((run[m] as number) - EYE.x, (run[m + 2] as number) - EYE.z) });
      }
      run = [];
    };
    for (let t = 0; t <= line.length; t += PATH_STEP) {
      onBank(land, line, t, 0.4, spot);
      const seen = seenAt(spot.x, spot.y, spot.z);
      const away = Math.hypot(spot.x - EYE.x, spot.z - EYE.z);
      const good = Math.abs(seen.azimuth) >= o.from && Math.abs(seen.azimuth) <= o.to && away >= o.near && away <= o.far && land.inSight(spot.x, spot.y + 1.2, spot.z) && inPicture(spot.y + 1, spot.z) > -0.97;
      if (good) run.push(spot.x, spot.y, spot.z);
      else end(line);
      if (run.length / 3 > 90) end(line);
    }
    end(line);
  }
  const out: Path[] = [];
  for (const side of [-1, 1] as const) {
    const mine = all.filter((p) => p.side === side);
    for (let i = 0; i < each; i++) {
      // Evenly through the picture's depth, and no two on neighbouring banks.
      const want = o.near * Math.pow(o.far / o.near, (i + 0.5) / each);
      const free = mine.filter((p) => !out.includes(p) && out.every((q) => q.side !== side || Math.abs(q.level - p.level) > 1));
      free.sort((a, b) => Math.abs(Math.log(a.away / want)) - Math.min(a.length, 40) * 0.006 - (Math.abs(Math.log(b.away / want)) - Math.min(b.length, 40) * 0.006));
      if (free[0]) out.push(free[0]);
    }
  }
  return out;
}
