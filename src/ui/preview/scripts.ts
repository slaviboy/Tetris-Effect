import type { BonusId, GameEvent } from '../../game/core/types';
import type { ModeDefinition, ModeId } from '../../game/modes/modes';
import type { ModId } from '../../game/mods/config';
import { MODE_OF_MOD } from '../modes/emblems';
import type { DemoScript } from './demo';

type Moment = DemoScript['moment'];

const clear =
  (lines: number): Moment =>
  (e) =>
    e.type === 'lineClear' && e.lines >= lines;
const bonus =
  (id: BonusId, value = 0): Moment =>
  (e) =>
    e.type === 'bonus' && e.id === id && e.value >= value;
const type =
  <T extends GameEvent['type']>(t: T, more: (e: Extract<GameEvent, { type: T }>) => boolean = () => true): Moment =>
  (e) =>
    e.type === t && more(e as Extract<GameEvent, { type: T }>);

/** An untidy stack, for blocks that sag into gaps. */
const HOLEY = ['.J......S.', '.J.T..O.SS', 'JJTTT.O..S', 'L..II.OZ.T', 'LLL.S.ZZTT', 'O.O.SSZ..T', 'OOI..SLLL.'];

/**
 * The same for wells of hexagons and triangles, out of their own pieces: every block belongs to one. The column on
 * the right is open. With triangles another one is as well: the long piece has to wait until that is filled.
 */
const HONEYCOMB = ['........ZZ.', 'JIIIISSSOZ.', 'JJLIIIIOOO.', 'JTLLLOOSSS.', 'TTTZZOOTZZ.', 'LIIZJJTTTZ.', 'LLLIIJJSSS.'];
const STRIPS = ['.....T..', '.O...TS.', 'IO.IZTS.', 'IZ.IZOS.', 'IZ.IZOS.', 'IZ.IZTT.', 'IZ.ISTJ.', 'OTTSSZZ.', 'OTJSZZJ.'];

/** What to see of a mode that has nothing of its own to wait for. */
const PLAIN: DemoScript = { moment: clear(2), stack: 5, seed: 3 };

/**
 * How each mode is shown in the menus. The seeds are picked so that the moment a mode is about
 * comes soon, and more than once (`scripts.test.ts` holds them to it).
 */
const SCRIPTS: Partial<Record<ModeId, DemoScript>> = {
  marathon: { moment: clear(4), stack: 8, seed: 28 },
  endless: { moment: clear(4), stack: 8, seed: 15 },
  sprint: { moment: clear(4), stack: 6, seed: 2, pace: 0.5 },
  ultra: { moment: clear(4), stack: 8, seed: 28, pace: 0.75 },
  highScore: { moment: clear(4), stack: 8, seed: 40 },
  timeAttack: { moment: bonus('objective'), stack: 5, seed: 12 },
  zen: { moment: clear(2), stack: 4, seed: 2, pace: 1.6 },
  hexagons: { moment: clear(4), stack: HONEYCOMB, seed: 322 },
  triangles: { moment: clear(4), stack: STRIPS, seed: 11 },

  jelly: { moment: type('cellsMoved', (e) => e.cause === 'sag' && e.moves.length >= 2), stack: HOLEY, seed: 7 },
  floating: { moment: type('lock'), stack: 5, seed: 14, soft: true, lead: 3400 },

  master: { moment: clear(2), stack: 4, seed: 22, pace: 0.36 },
  survival: { moment: type('garbage'), stack: 5, seed: 21 },
  countdown: { moment: bonus('clock'), stack: 4, seed: 18 },
  targetHunt: { moment: bonus('round', 2), stack: 4, seed: 21 },
  purification: { moment: bonus('purified'), seed: 28 },
  combo: { moment: bonus('combo', 5), seed: 17 },
  challenge: { moment: bonus('objective'), stack: 3, seed: 28 },
  perfectClear: { moment: bonus('puzzle'), seed: 18 },
  narrow: { moment: clear(2), seed: 13 },
  colorChallenge: { moment: bonus('objective'), stack: 5, seed: 9 },
  shapeChallenge: { moment: bonus('objective'), stack: 5, seed: 15 },

  mystery: { moment: type('modStart'), stack: 5, seed: 35 },
  upsideDown: { moment: clear(2), stack: 6, seed: 32 },
  mirror: { moment: type('orientation', (e) => e.kind === 'mirror'), stack: 7, seed: 7 },
  gravityFlip: { moment: type('orientation', (e) => e.kind === 'flip'), stack: 8, seed: 61, lead: 3200 },
  bomb: { moment: type('explosion', (e) => e.cells.length >= 6), stack: 6, seed: 7 },
  doubleTrouble: { moment: clear(1), stack: 3, seed: 11 },

  invisible: { moment: clear(1), stack: 0, seed: 2, lead: 1200 },
  darkness: { moment: clear(2), stack: 7, seed: 33 },
  giant: { moment: clear(2), seed: 3 },
  tiny: { moment: clear(1), stack: 3, seed: 13 },
  earthquake: { moment: type('rowShift'), stack: 8, seed: 2, lead: 3000 },
  slippery: { moment: type('slide'), stack: 4, seed: 15 },
  sticky: { moment: clear(1), stack: 5, seed: 6 },
  speedBurst: { moment: type('modStart'), stack: 4, seed: 21 },
  rotating: { moment: clear(2), stack: 6, seed: 32 },
  randomizer: { moment: type('mutate'), stack: 5, seed: 6, pace: 1.8, soft: true },
  reverseQueue: { moment: type('queueTurn'), stack: 5, seed: 22 },
  chainReaction: { moment: bonus('chain', 2), stack: 8, seed: 2 },
  unstable: { moment: type('cellsRemoved', (e) => e.cause === 'crumble'), stack: 8, seed: 2, lead: 3400 },
};

/** Moments that come soon with any seed, for modes put together from modifiers: nobody picked a seed for those. */
const ANY_TIME: Partial<Record<ModId, Moment>> = {
  jelly: type('cellsMoved', (e) => e.cause === 'sag'),
  bombs: type('explosion', (e) => e.cells.length >= 3),
  targets: bonus('round'),
  chainReaction: bonus('chain'),
};

/** How a mode shows itself. One made from modifiers is about the first of them that has a moment of its own. */
export function demoOf(mode: Pick<ModeDefinition, 'id' | 'recipe'>): DemoScript {
  if (!mode.recipe) return SCRIPTS[mode.id] ?? PLAIN;
  const pace = mode.recipe.fall === 'instant' ? 0.5 : 1;
  for (const { id } of mode.recipe.mods) {
    const around = MODE_OF_MOD[id];
    const script = around ? SCRIPTS[around] : undefined;
    if (script) return { ...PLAIN, moment: ANY_TIME[id] ?? script.moment, lead: script.lead, soft: script.soft, pace };
  }
  return { ...PLAIN, pace };
}
