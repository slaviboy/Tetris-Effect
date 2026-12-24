import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { z } from '@prismfall/sdk';
import table from './mountains.json';
import { GROUPS, pointAt, seenAt, shoreAt, WATER, type MistFoot } from './sheet';

/**
 * Where the painted mountains stand.
 *
 * Each is a card: a view of real cliffs, painted once by scripts/ink_and_water_mountains.py, whose
 * four numbers a point (ink, silver, light, mist) lie together in one picture. Here a card gets its
 * place: a curved sheet round the viewer at its own distance, as large as `scale` says, let down
 * until its shoreline is exactly the lake's at that distance. So its likeness, the same card turned
 * over at the water, joins on to it without a seam.
 *
 * A card's own coordinates are `right` and `down`, 0..1 from its upper left corner; everything the
 * script found out about it (its skyline, the crests where dots sit, the ways of the water) is in
 * them, and goes with the card wherever the manifest puts it.
 */

export interface CardInfo {
  /** Its place in the picture (pixels), its width and its elevations (degrees), its shoreline and summit. */
  readonly rect: readonly [number, number, number, number];
  readonly fov: number;
  readonly el: readonly [number, number];
  readonly foot: number;
  readonly top: number;
  readonly skyline: readonly number[];
}
interface Table {
  readonly size: readonly [number, number];
  readonly cards: Readonly<Record<string, CardInfo>>;
  readonly moss: string;
  readonly runs: string;
}
export const TABLE = table as unknown as Table;
/** The names the script's lists number the cards by. */
export const CARD_NAMES = Object.keys(TABLE.cards);

export const zPlace = z.object({
  /** The card, and what this one is called where a card stands twice (its own name otherwise). */
  card: z.string(),
  id: z.string().optional(),
  /** Azimuth of its middle, degrees of the picture to a degree of the card, and how far away it stands. */
  az: z.number(),
  scale: z.number().positive(),
  distance: z.number().min(20).max(1200),
  flip: z.boolean().default(false),
  /** Air before it, 0..1. */
  haze: z.number().min(0).max(1).default(0),
  /** How high the mist can stand on it: with 1, only its highest and nearest crests are always clear. */
  mist: z.number().min(0).max(3).default(1),
  /** It comes out of the empty sheet over these azimuths: from nothing to all of it, on the side of the board. */
  from: z.tuple([z.number(), z.number()]).optional(),
  /** Progress of the run at which it is painted (0: there from the start). */
  arrive: z.number().min(0).max(1).default(0),
  /** 1..4: it waits for a QUAD, this one in turn, to leave it standing. 0: it does not. */
  peak: z.number().int().min(0).max(4).default(0),
});
export type PlaceSpec = z.infer<typeof zPlace>;

export interface Placed {
  readonly spec: PlaceSpec;
  readonly info: CardInfo;
  readonly name: string;
  readonly index: number;
  /** Azimuths of its left and right edge as it stands. */
  readonly az0: number;
  readonly az1: number;
  /** Degrees it is let down by, and the elevations of its shoreline and its summit in the picture. */
  readonly drop: number;
  readonly foot: number;
  readonly top: number;
  readonly group: number;
  readonly phase: number;
}

/** The groups the picture is painted in: 0 from the start, then one for each arrival, then the four a QUAD leaves. */
export function groupsOf(specs: readonly PlaceSpec[]): { arrivals: number[]; group: (s: PlaceSpec) => number } {
  const arrivals = [...new Set(specs.filter((s) => s.arrive > 0 && s.peak === 0).map((s) => s.arrive))].sort((a, b) => a - b).slice(0, GROUPS - 5);
  return {
    arrivals,
    group: (s) => (s.peak > 0 ? GROUPS - 5 + s.peak : s.arrive <= 0 ? 0 : arrivals.indexOf(s.arrive) + 1),
  };
}

/** The cards as they stand, the farthest first. */
export function placeCards(specs: readonly PlaceSpec[]): Placed[] {
  const { group } = groupsOf(specs);
  const out: Placed[] = [];
  specs.forEach((spec, index) => {
    const info = TABLE.cards[spec.card];
    if (!info) return console.warn(`[ink-and-water] there is no card "${spec.card}"`);
    const half = (info.fov * spec.scale) / 2;
    const foot = shoreAt(spec.distance);
    const drop = foot - info.foot * spec.scale;
    out.push({ spec, info, name: spec.id ?? spec.card, index, az0: spec.az - half, az1: spec.az + half, drop, foot, top: info.top * spec.scale + drop, group: group(spec), phase: (index * 0.618034 + 0.21) % 1 });
  });
  return out.sort((a, b) => b.spec.distance - a.spec.distance);
}

/** Where a place on a card is in the picture (degrees). */
export function spotOn(p: Placed, right: number, down: number): { az: number; el: number } {
  const across = p.spec.flip ? 1 - right : right;
  const [low, high] = p.info.el;
  return { az: p.az0 + (p.az1 - p.az0) * across, el: (high + (low - high) * down) * p.spec.scale + p.drop };
}

/** Elevation of a card's skyline at an azimuth of the picture; its foot outside it. */
export function skylineAt(p: Placed, az: number): number {
  const across = (az - p.az0) / (p.az1 - p.az0);
  if (across < 0 || across > 1) return p.foot;
  const line = p.info.skyline;
  const x = (p.spec.flip ? 1 - across : across) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(x));
  return Math.max(p.foot, (line[i]! + (line[i + 1]! - line[i]!) * (x - i)) * p.spec.scale + p.drop);
}

/** How much of a card there is at an azimuth: it comes out of the empty sheet on the side of the board and is lost in it again beyond the picture's edge. */
export function edgeAt(p: Placed, az: number): number {
  const rim = Math.min(3.2, (p.az1 - p.az0) * 0.05);
  const outside = Math.min(1, Math.max(0, Math.min(az - p.az0, p.az1 - az) / rim));
  const { from } = p.spec;
  return from ? Math.min(outside, Math.max(0, Math.min(1, (az - from[0]) / (from[1] - from[0])))) : outside;
}

/** The land at a place in the world: the height of the skyline of the card that stands there (or will: an islet comes later), or the lake. */
export function landAt(cards: readonly Placed[], x: number, zz: number): { y: number; card: Placed | null } {
  const { az, distance } = seenAt(x, WATER, zz);
  let best: Placed | null = null;
  for (const p of cards) {
    if (p.spec.peak > 0 || Math.abs(distance / p.spec.distance - 1) > 0.09 || edgeAt(p, az) < 0.3) continue;
    if (!best || Math.abs(distance - p.spec.distance) < Math.abs(distance - best.spec.distance)) best = p;
  }
  return best ? { y: Math.max(WATER, pointAt(az, skylineAt(best, az), distance)[1]), card: best } : { y: WATER, card: null };
}

/** The mist something that stands on a card shares with it. */
export const mistOn = (p: Placed): MistFoot => ({ phase: p.phase, foot: p.foot, depth: Math.max(1.5, (p.top - p.foot) * 0.4) });

// ----------------------------------------------------------------------------------------- sheets

/**
 * The sheets of all cards in one geometry, farthest first, each with its likeness in the lake.
 *
 *   position, uv
 *   real   azimuth and elevation of the thing itself (for a likeness: of what it repeats)
 *   form   group; when it is painted (0 the first of its group .. 1); height from shore to summit; 1 for a likeness
 *   kind   haze, how high mist can stand, the mist's phase, distance
 *   edge   how much of it there is; uv to a degree of azimuth and of elevation
 */
export function cardGeometry(cards: readonly Placed[]): BufferGeometry {
  const ROWS = [0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.9, 1];
  const [W, H] = TABLE.size;
  const columns = cards.map((p) => Math.max(5, Math.ceil((p.az1 - p.az0) / 1.6) + 1));
  const vertices = columns.reduce((n, c) => n + c * ROWS.length * 2, 0);
  const quads = columns.reduce((n, c) => n + (c - 1) * (ROWS.length - 1) * 2, 0);
  const position = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const real = new Float32Array(vertices * 2);
  const form = new Float32Array(vertices * 4);
  const kind = new Float32Array(vertices * 4);
  const edge = new Float32Array(vertices * 3);
  const index = new Uint32Array(quads * 6);
  let v = 0;
  let q = 0;
  cards.forEach((p, k) => {
    const [x, y, w, h] = p.info.rect;
    const [low, high] = p.info.el;
    // From just above the summit to a hair below the shoreline.
    const upper = Math.min(high, p.info.top + 0.5);
    const lower = Math.max(low, p.info.foot - 0.25);
    const turn = p.spec.flip ? -1 : 1;
    for (const mirrored of [1, 0]) {
      const start = v;
      const n = columns[k]!;
      for (let c = 0; c < n; c++) {
        const across = c / (n - 1);
        const az = p.az0 + (p.az1 - p.az0) * across;
        const right = p.spec.flip ? 1 - across : across;
        for (const r of ROWS) {
          const own = upper + (lower - upper) * r;
          const el = own * p.spec.scale + p.drop;
          const at = pointAt(az, el, p.spec.distance);
          if (mirrored) at[1] = WATER * 2 - at[1];
          const rise = Math.min(1, Math.max(0, (own - p.info.foot) / (p.info.top - p.info.foot)));
          position.set(at, v * 3);
          uv.set([(x + right * w) / W, 1 - (y + ((high - own) / (high - low)) * h) / H], v * 2);
          real.set([az, el], v * 2);
          form.set([p.group, 0.62 * (1 - rise) + 0.26 * across, rise, mirrored], v * 4);
          kind.set([p.spec.haze, p.spec.mist, p.phase, p.spec.distance], v * 4);
          edge.set([edgeAt(p, az), (turn * w) / W / (p.az1 - p.az0), h / H / ((high - low) * p.spec.scale)], v * 3);
          v++;
        }
      }
      const rows = ROWS.length;
      for (let c = 0; c < n - 1; c++) {
        for (let r = 0; r < rows - 1; r++) {
          const a = start + c * rows + r;
          index.set([a, a + 1, a + rows, a + rows, a + 1, a + rows + 1], q);
          q += 6;
        }
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('real', new BufferAttribute(real, 2));
  g.setAttribute('form', new BufferAttribute(form, 4));
  g.setAttribute('kind', new BufferAttribute(kind, 4));
  g.setAttribute('edge', new BufferAttribute(edge, 3));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

// ------------------------------------------------------------------------------------------- lists

/** Unsigned 16-bit numbers out of the script's text. */
export function words(text: string): Uint16Array {
  const raw = atob(text);
  const out = new Uint16Array(raw.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8);
  return out;
}

/** A place on a crest where dots sit. */
export interface Tuft {
  readonly card: Placed;
  readonly right: number;
  readonly down: number;
}

/** The places along the crests of all cards that stand. */
export function tuftsOf(cards: readonly Placed[]): Tuft[] {
  const list = words(TABLE.moss);
  const out: Tuft[] = [];
  for (const card of cards) {
    const mine = CARD_NAMES.indexOf(card.spec.card);
    for (let i = 0; i < list.length; i += 3) if (list[i] === mine) out.push({ card, right: list[i + 1]! / 65535, down: list[i + 2]! / 65535 });
  }
  return out;
}

/** One way the water takes down a flute: a cubic curve in the picture, from under a crest to where it is hidden or meets the lake. */
export interface Run {
  readonly card: Placed;
  /** Its number among the card's runs. */
  readonly number: number;
  /** How deep its gully is, 0..1. */
  readonly strength: number;
  /** Four points: azimuth, elevation. */
  readonly points: readonly (readonly [number, number])[];
  /** Degrees from end to end. */
  readonly length: number;
}

export function runsOf(cards: readonly Placed[]): Run[] {
  const list = words(TABLE.runs);
  const out: Run[] = [];
  for (const card of cards) {
    const mine = CARD_NAMES.indexOf(card.spec.card);
    let number = 0;
    for (let i = 0; i < list.length; i += 10) {
      if (list[i] !== mine) continue;
      const at = (k: number): number => (list[i + 2 + k]! / 65535) * 3 - 1;
      const points = [0, 2, 4, 6].map((k) => {
        const q = spotOn(card, at(k), at(k + 1));
        return [q.az, q.el] as const;
      });
      let length = 0;
      let last = runAt(points, 0);
      for (let k = 1; k <= 12; k++) {
        const next = runAt(points, k / 12);
        length += Math.hypot(next[0] - last[0], next[1] - last[1]);
        last = next;
      }
      out.push({ card, number: number++, strength: list[i + 1]! / 65535, points, length });
    }
  }
  return out;
}

/** A place on a run: 0 under the crest .. 1 its foot. */
export function runAt(p: Run['points'], t: number): [number, number] {
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1].map((c) => p.reduce((sum, q, i) => sum + q[c]! * w[i]!, 0)) as [number, number];
}
