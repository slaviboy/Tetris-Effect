import { MODES, type ModeDefinition, type ModeId } from '../game/modes/modes';
import { fromDeck } from '../game/random/rng';
import { dayNumber } from './days';
import { PLAYED, type Tally } from './tally';

/** Three small things to do on a day: they are the same for everybody and gone the next morning. */
export interface DailyGoal {
  readonly id: string;
  readonly text: string;
  readonly goal: number;
  /** A mode in which it can be done, if not every one will do. */
  readonly mode?: ModeId;
  /** What a game adds to it, or for goals that a single game has to reach, how far it got. */
  readonly from: (game: Tally, modeId: ModeId) => number;
  readonly inOneGame?: boolean;
}

const sum = (id: string, goal: number, text: string, mode?: ModeId): DailyGoal => ({ id: `${id}.${goal}`, text, goal, from: (g) => g[id] ?? 0, ...(mode ? { mode } : {}) });
const reach = (id: string, goal: number, text: string): DailyGoal => ({ id: `once.${id}.${goal}`, text, goal, from: (g) => g[id] ?? 0, inOneGame: true });

const CLEARING: readonly DailyGoal[] = [
  sum('lines', 60, 'Clear 60 lines'),
  sum('lines', 100, 'Clear 100 lines'),
  sum('quads', 3, 'Clear three QUADs'),
  sum('quads', 6, 'Clear six QUADs'),
  sum('pieces', 250, 'Place 250 pieces'),
  sum('tSpins', 2, 'Do two T-spins'),
  reach('combo', 3, 'Reach a combo of 3'),
  reach('lines', 60, 'Clear 60 lines in one game'),
  reach('level', 7, 'Reach level 7'),
];

const OTHERS: readonly DailyGoal[] = [
  sum('wins', 1, 'Reach the goal of a game'),
  sum('wins', 2, 'Reach the goal of two games'),
  sum('power', 5, 'Use five power-ups', 'survival'),
  sum('bombs', 10, 'Set off ten bombs', 'bomb'),
  sum('surprises', 6, 'Live through six surprises', 'mystery'),
  sum('flips', 4, 'Live through four turns of gravity', 'gravityFlip'),
  reach('score', 30_000, 'Score 30,000 in one game'),
  { id: 'daily', text: 'Play the challenge of the day', goal: 1, mode: 'daily', from: (g, id) => (id === 'daily' && (g.pieces ?? 0) >= PLAYED ? 1 : 0) },
  { id: 'random', text: 'Play a random challenge', goal: 1, mode: 'random', from: (g, id) => (id === 'random' && (g.pieces ?? 0) >= PLAYED ? 1 : 0) },
];

/** Modes that no day asks for: one has no rules of its own, and the other shapes are still being tried out in a single world. */
const NOT_ASKED_FOR: readonly ModeId[] = ['voyage', 'practice', 'hexagons', 'triangles'];

const ofMode = ({ id, name }: Pick<ModeDefinition, 'id' | 'name'>): DailyGoal => ({ id: `mode.${id}`, text: `Play a game of ${name}`, goal: 1, mode: id, from: (g, played) => (played === id && (g.pieces ?? 0) >= PLAYED ? 1 : 0) });

/** The goals of a day: something about clearing, a mode to play, and something else. */
export function goalsOf(day: string): readonly DailyGoal[] {
  const n = dayNumber(day);
  const mode = fromDeck(MODES.filter((m) => !NOT_ASKED_FOR.includes(m.id)), n, 'mode of the day');
  return [fromDeck(CLEARING, n, 'clearing'), ofMode(mode), fromDeck(OTHERS, n, 'something else')];
}
