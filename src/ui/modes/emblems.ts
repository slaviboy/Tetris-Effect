import { DEFAULT_PALETTE } from '../../config/palette';
import type { LatticeKind } from '../../game/grid/lattice';
import type { ModeDefinition, ModeId } from '../../game/modes/modes';
import type { ModId } from '../../game/mods/config';
import { PIECE_TYPES } from '../../game/pieces/pieces';

/**
 * The sign of a mode, laid out of the game's own blocks: rows from the top down, a letter for each
 * block. A stroke goes over it where blocks alone cannot say it (an arrow, a wave).
 */
export interface EmblemData {
  readonly rows: readonly string[];
  /** Strokes in cells from the upper left corner. */
  readonly stroke?: string;
  /** What its blocks are, when they are not squares: then its rows are those of such a well, half a triangle high. */
  readonly grid?: LatticeKind;
}

/** Colours of the letters; the world's own accent leads. */
export const TONES: Readonly<Record<string, string>> = {
  a: 'var(--accent)',
  b: 'color-mix(in srgb, var(--accent) 48%, white)',
  d: 'color-mix(in srgb, var(--accent) 46%, #0b0920)',
  w: '#ffffff',
  x: '#8f93b3',
  g: '#9dff5c',
  h: '#ff8a3c',
  y: '#ffc85c',
  c: '#8be7ff',
  ...Object.fromEntries(PIECE_TYPES.map((t, i) => [String(i + 1), DEFAULT_PALETTE[t]])),
};

export const EMBLEMS: Readonly<Record<ModeId, EmblemData>> = {
  voyage: { rows: ['...w...', '..aba..', '.aabaa.', '.......', 'ddddddd'] },
  marathon: { rows: ['......w', '....bb.', '...aab.', '.aaaa..', 'aaaa...'] },
  sprint: { rows: ['a..b...', '.a..b..', '..a..w.', '.a..b..', 'a..b...'] },
  ultra: { rows: ['.wwwww.', '..bbb..', '...y...', '..a.a..', '.aayaa.'] },
  endless: { rows: ['.aa.bb.', 'a..w..b', 'a..w..b', '.aa.bb.'] },
  timeAttack: { rows: ['..www..', '.w.y.w.', '.w.yyw.', '.w...w.', '..www..'] },
  highScore: { rows: ['y..w..y', 'yy.y.yy', 'yyyyyyy', 'yyyyyyy'] },
  zen: { rows: ['...w...', '.b.b.b.', '.abbba.', 'aaabaaa', '..aaa..'] },
  practice: { rows: ['..bbb..', '...b...', '.......', '..ooo..', 'dd.o.dd'] },
  hexagons: { rows: ['.bbb.', '.....', 'a...a', 'aaaaa'], grid: 'hexagon' },
  triangles: { rows: ['..bb..', '..bb..', 'aa..aa', 'aa..aa', 'aaaaaa', 'aaaaaa'], grid: 'triangle' },

  jelly: { rows: ['..RR...', '.RR....', 'r...rr.', 'rr.rrrr', 'rrrrrrr'] },
  floating: { rows: ['..bb...', '...bb..', '.......', '..oo...', '...oo..'], stroke: 'M1 2.1q.6 -.5 1.2 0t1.2 0t1.2 0t1.2 0' },

  master: { rows: ['...ww..', '..ww...', '.wwwww.', '...bb..', '..bb...'] },
  survival: { rows: ['.......', '.......', 'xxx.xxx', 'xxx.xxx', 'xxxxx.x'], stroke: 'M3.5 1.8V.35M2.5 1.3L3.5 .35L4.5 1.3' },
  countdown: { rows: ['..bb...', '...bb..', '.......', 'aacaaaa', 'aaaa.aa'], stroke: 'M2.5 3.22V3.55L2.72 3.7' },
  targetHunt: { rows: ['..y.y..', '.y...y.', '...w...', '.y...y.', '..y.y..'] },
  purification: { rows: ['...g...', '.agga..', 'aaggga.', 'aaagaaa', 'aaaaaaa'] },
  combo: { rows: ['w...w..', '.w.w..b', '..w..bb', '.w.w.bb', 'w...wbb'] },
  challenge: { rows: ['...w...', '..bab..', '.abaaa.', 'aaaabaa'], stroke: 'M3.5 0V-1.3L5 -.85L3.5 -.4' },
  perfectClear: { rows: ['o..w..o', 'o.www.o', 'o..w..o', 'o.....o', 'ooooooo'] },
  narrow: { rows: ['dd.b.dd', 'dd.b.dd', 'dd.b.dd', 'dd.b.dd', 'ddaaadd'] },
  colorChallenge: { rows: ['.52....', '.5524..', '.6.244.', '66613.4', '7771333'] },
  shapeChallenge: { rows: ['.1111..', '.......', '333..22', '.3...22'] },

  mystery: { rows: ['..www..', '.w...w.', '....w..', '...w...', '.......', '...b...'] },
  upsideDown: { rows: ['aaaa.aa', '.aa..aa', '..a....', '...b...', '..bbb..'] },
  mirror: { rows: ['..a.b..', '.aa.bb.', 'aaa.bbb', '.aa.bb.', '..a.b..'] },
  gravityFlip: { rows: ['.w...a.', 'www..a.', '.w...a.', '.w..aaa', '.w...a.'] },
  bomb: { rows: ['...h...', '.o.h.o.', 'hhhwhhh', '.o.h.o.', '...h...'] },
  doubleTrouble: { rows: ['.a...b.', '.aa.bb.', '..a.b..', '.......', 'dd.d.dd'] },

  invisible: { rows: ['bbaadoo', 'bbaadoo', 'baaddoo'] },
  darkness: { rows: ['ddddddd', 'ddabadd', 'dabwbad', 'ddabadd', 'ddddddd'] },
  giant: { rows: ['A.A.A..', '.......', '..A....', '.......', '......w'] },
  tiny: { rows: ['aaaaaaa', 'aa.a.aa', 'a.tt.ta', 'aattt.a', 'aaaaaaa'] },
  earthquake: { rows: ['..aaaaa', 'bbbbb..', '.aaaaa.', 'aaaaa..', '..bbbbb'] },
  slippery: { rows: ['.......', '...www.', '....w..', 'ccccccc', 'ccccccc'], stroke: 'M.3 1.5H2.3M1.1 2.4H3.2' },
  sticky: { rows: ['aa..bb.', 'aayybb.', 'aay.y..', 'aa..y..', 'aaaaaaa'] },
  speedBurst: { rows: ['..d.d..', '..a.a..', '.dabad.', '..bbb..', '...w...'] },
  rotating: { rows: ['..aaa.w', '.a...ww', 'a...www', 'a.....a', '.a...a.', '..aaa..'] },
  randomizer: { rows: ['.waaaw.', '.aaaaa.', '.aawaa.', '.aaaaa.', '.waaaw.'] },
  reverseQueue: { rows: ['..b....', '.bbbbb.', '..b....', '....a..', '.aaaaa.', '....a..'] },
  chainReaction: { rows: ['hhhhhhh', '.......', 'bbbbbbb', '.......', 'aaaaaaa'], stroke: 'M3.5 1.15V1.85M3.5 3.15V3.85' },
  unstable: { rows: ['..a....', 'aa.a.a.', 'a.a.aaa', 'aaa.a.a', '.d...d.', 'd..d..d'] },

  custom: { rows: ['aaa.b..', 'aaabbb.', 'aaa.b..', '.......', 'ccc.yyy'] },
  daily: { rows: ['a.aaa.a', 'aaaaaaa', 'wwwwwww', 'wwhhwww', 'wwhhwww', 'wwwwwww'] },
  random: { rows: ['aa..bb.', '..ab..b', '...x...', '..ba..a', 'bb..aa.'] },
};

/** The mode that is built around a modifier: its sign and its show speak for the modifier as well. */
export const MODE_OF_MOD: Readonly<Partial<Record<ModId, ModeId>>> = {
  upsideDown: 'upsideDown', mirror: 'mirror', gravityFlip: 'gravityFlip', rotating: 'rotating', quake: 'earthquake',
  jelly: 'jelly', bombs: 'bomb', garbage: 'survival', infection: 'purification', targets: 'targetHunt', chainReaction: 'chainReaction', unstable: 'unstable', sticky: 'sticky',
  size: 'giant', slippery: 'slippery', floating: 'floating', randomizer: 'randomizer', reverseQueue: 'reverseQueue', doubleTrouble: 'doubleTrouble',
  invisible: 'invisible', darkness: 'darkness', mystery: 'mystery', speedBurst: 'speedBurst', clockBlocks: 'countdown',
};

/** Modifiers no mode is built around. */
const OWN_SIGNS: Readonly<Partial<Record<ModId, EmblemData>>> = {
  hideNext: { rows: ['ooo.xx.', '.o..xx.', '.......', 'oo..x..', '.oo.xxx'], stroke: 'M-.1 5.1L3.4 -.1' },
  noGhost: { rows: ['.bbb...', '..b....', '.......', '.ooo...', 'ddodddd'], stroke: 'M.7 5.2L4.4 2.6' },
  speedUp: { rows: ['......w', '...b..w', '...b..w', 'a..b..w', 'a..b..w'] },
};

export function emblemOfMod(id: ModId): EmblemData {
  const mode = MODE_OF_MOD[id];
  return OWN_SIGNS[id] ?? (mode ? EMBLEMS[mode] : EMBLEMS.custom);
}

/** The signs of a mode: one, or for a mode put together from modifiers those of the first three. */
export function emblemsOf(mode: Pick<ModeDefinition, 'id' | 'recipe'>): readonly EmblemData[] {
  if (mode.id !== 'custom' || !mode.recipe || mode.recipe.mods.length === 0) return [EMBLEMS[mode.id]];
  return mode.recipe.mods.slice(0, 3).map((m) => emblemOfMod(m.id));
}

/** Blocks that are drawn in a way of their own: an outline, a tiny one, a giant one, round ones. */
const SHAPES = 'otArR';

export const isTone = (letter: string): boolean => letter in TONES || SHAPES.includes(letter);
