/**
 * The Web's place: a corner of a meadow, a hand's breadth of it, as a lens sees it that is held close.
 * Lengths are units of the game's world; a centimetre of the meadow is `CM` of them.
 */
export const CM = 1.8;
/** The viewer's eye (the camera of the game, two degrees over level). */
export const EYE = { x: 0, y: 1.08, z: 31 } as const;

/** The lens: sharp at `focus` units from the eye. What is `far` units off that is spread over a disc `open * far` wide. */
export const LENS = { focus: 36.5, open: 0.034 } as const;
export const spread = (away: number): number => LENS.open * Math.abs(away - LENS.focus);

export type P2 = readonly [u: number, v: number];
export type P3 = readonly [x: number, y: number, z: number];

const DEG = Math.PI / 180;

/** The middle of the web, where she sits: beside the board, at its right. */
export const HUB: P3 = [15.2, -0.6, -5];
/** The web's right side comes towards the viewer, its left side goes back towards the light; its top leans away a little. */
const [TURN, TIP] = [25 * DEG, 4 * DEG];
/** Its three ways: to the right in its plane, up in its plane, and out of it towards the viewer. */
export const RIGHT: P3 = [Math.cos(TURN), 0, Math.sin(TURN)];
export const OUT: P3 = [-Math.sin(TURN) * Math.cos(TIP), Math.sin(TIP), Math.cos(TURN) * Math.cos(TIP)];
export const UP: P3 = [OUT[1] * RIGHT[2] - OUT[2] * RIGHT[1], OUT[2] * RIGHT[0] - OUT[0] * RIGHT[2], OUT[0] * RIGHT[1] - OUT[1] * RIGHT[0]];

/** A place of the web (`u` to the right, `v` up, from its middle; `n` before it) in the world. */
export const worldOf = (u: number, v: number, n = 0): P3 => [0, 1, 2].map((c) => HUB[c]! + RIGHT[c]! * u + UP[c]! * v + OUT[c]! * n) as unknown as P3;
/** And back. */
export function webOf(x: number, y: number, z: number): readonly [u: number, v: number, n: number] {
  const d = [x - HUB[0], y - HUB[1], z - HUB[2]] as const;
  const on = (a: P3): number => d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
  return [on(RIGHT), on(UP), on(OUT)];
}
/** Which place of the web one sees behind a point: where a landing on the board seems to touch it. */
export function behind(x: number, y: number, z = 0): P2 {
  const from = webOf(EYE.x, EYE.y, EYE.z);
  const to = webOf(x, y, z);
  const t = from[2] / (from[2] - to[2]);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

/** The corners of the web's frame, one after the other against the clock (in its plane). */
export const FRAME: readonly P2[] = [
  [36, -9],
  [35, 12],
  [17, 30],
  [-9, 31],
  [-31, 22],
  [-41, 1],
  [-29, -19],
  [-6, -29],
  [19, -28],
];
/** How far the web reaches where it may swing freely: at this distance from its middle it stands still. */
export const TAUT = 41;

/** The light behind the meadow: the moon, later the sun at the same place (degrees to the right of straight ahead, and up). */
export const LIGHT_AT = { at: -23.5, up: 8.5, wide: 3.1 } as const;

/** The thistle that stands in the lens's focus at the left, turned so that its flowers look at the web. `size` times as large as it is. */
export const THISTLE = { x: -19.6, foot: -17, z: -2.6, turn: 1.75, size: 1.32 } as const;
