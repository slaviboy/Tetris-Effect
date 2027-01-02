import type { Node, Texture } from 'three/webgpu';
import { float, floor, mix, mod, texture, vec2 } from 'three/tsl';

/**
 * Pictures of something that has been simulated (a cloud, smoke, flames), one beside the other on a sheet (SDK 1.20).
 * `scripts/fluid.ts` works them out. Between two pictures nothing fades: every point of them goes the way the smoke goes
 * there, so that a handful of pictures a second move like water.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V4 = Node<'vec4'>;
const f = (n: unknown): F => n as F;
const v2 = (n: unknown): V2 => n as V2;
const v4 = (n: unknown): V4 => n as V4;

export interface FlipSheet {
  readonly columns: number;
  readonly rows: number;
  /** How many of its places are taken. */
  readonly frames: number;
  /** What burns on goes round: after the last picture comes the first. */
  readonly round?: boolean;
}

/** Which two pictures a moment lies between (`now` in pictures, 0 the first), and how much of the second is there. */
export function flipAt(sheet: FlipSheet, now: number): readonly [first: number, second: number, share: number] {
  const n = sheet.frames;
  if (sheet.round) {
    const t = ((now % n) + n) % n;
    const k = Math.min(n - 1, Math.floor(t));
    return [k, (k + 1) % n, t - k];
  }
  const t = Math.min(n - 1, Math.max(0, now));
  const k = Math.min(n - 1, Math.floor(t));
  return [k, Math.min(n - 1, k + 1), t - k];
}

/** Where a picture lies on the sheet: its upper left corner, 0..1. */
export const flipCorner = (sheet: FlipSheet, frame: number): readonly [x: number, y: number] => [(frame % sheet.columns) / sheet.columns, Math.floor(frame / sheet.columns) / sheet.rows];

export interface FlipMoves {
  /** In two of its channels (`from`: the first of them): how far a point goes until the next picture, in shares of a picture, 0.5 for not at all. */
  readonly map: Texture;
  readonly most: number;
  readonly from?: 'rg' | 'gb';
}

export interface Flip {
  /** The two pictures the moment lies between, and how much of the second is there. */
  readonly first: F;
  readonly second: F;
  readonly share: F;
  /** What one of the sheets says at the point in both of them, each gone as far as it has to. */
  both(map: Texture): readonly [first: V4, second: V4];
  /** The two as one. */
  read(map: Texture): V4;
}

/**
 * The sheet at a moment (`now`, in pictures) and a point of the picture (`at`, 0..1 from its upper left corner).
 * `points`: how many points the coarsest of the sheets has for a picture: as close to its edge nothing is read, or the
 * picture beside it would show.
 */
export function flipbook(sheet: FlipSheet, now: F, at: V2, points: readonly [wide: number, high: number], moves?: FlipMoves): Flip {
  const n = sheet.frames;
  const t = f(sheet.round ? mod(now, n) : now.clamp(0, n - 1));
  const first = f(floor(t).min(n - 1));
  const second = f(sheet.round ? mod(first.add(1), n) : first.add(1).min(n - 1));
  const share = f(t.sub(first).clamp(0, 1));
  const edge = [0.5 / points[0], 0.5 / points[1]] as const;
  const inside = (p: V2): V2 => v2(p.clamp(vec2(...edge), vec2(1 - edge[0], 1 - edge[1])));
  const tile = (frame: F, p: V2): V2 => {
    const row = floor(frame.div(sheet.columns).add(1e-4));
    const column = frame.sub(row.mul(sheet.columns));
    return v2(vec2(column, row).add(inside(p)).div(vec2(sheet.columns, sheet.rows)));
  };
  const way = (frame: F): V2 => {
    if (!moves) return v2(vec2(0, 0));
    const seen = v4(texture(moves.map, tile(frame, at)).level(float(0)));
    return v2(v2(moves.from === 'gb' ? seen.yz : seen.xy).sub(0.5).mul(2 * moves.most));
  };
  const spots = [tile(first, v2(at.sub(way(first).mul(share)))), tile(second, v2(at.add(way(second).mul(share.oneMinus()))))] as const;
  const both = (map: Texture): readonly [V4, V4] => [v4(texture(map, spots[0]).level(float(0))), v4(texture(map, spots[1]).level(float(0)))];
  return {
    first,
    second,
    share,
    both,
    read(map) {
      const [a, b] = both(map);
      return v4(mix(a, b, share));
    },
  };
}
