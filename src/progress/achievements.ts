import type { ModeId } from '../game/modes/modes';
import { ABILITY_IDS } from '../game/mods/abilities';
import type { Progress } from '../storage/repositories';
import { fullWeeks } from './days';
import type { CounterId } from './tally';

export type AchievementGroup = 'clears' | 'modes' | 'places' | 'days';

export const ACHIEVEMENT_GROUPS: readonly { readonly id: AchievementGroup; readonly name: string; readonly text: string }[] = [
  { id: 'clears', name: 'Lines', text: 'In every mode.' },
  { id: 'modes', name: 'Modes', text: 'One or more for each of them.' },
  { id: 'places', name: 'All there is', text: 'Worlds, modes and power-ups.' },
  { id: 'days', name: 'Day by day', text: 'Challenges that are dealt, and small goals.' },
];

/**
 * Something to have done once. Each is a number that has to be reached, read from what is saved:
 * nothing has to be watched for during a game, the way there can be shown, and whoever played before
 * there were achievements has earned theirs as well.
 */
export interface Achievement {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly group: AchievementGroup;
  /** The mode it belongs to, whose sign it carries. */
  readonly mode?: ModeId;
  readonly xp: number;
  readonly goal: number;
  /** How far the player is. */
  readonly value: (p: Progress) => number;
  /** The numbers are milliseconds. */
  readonly time?: boolean;
}

type Value = Achievement['value'];

const count = (o: object): number => Object.keys(o).length;
/** Over all games of every mode, and in the best one of them. */
const inAll = (id: CounterId | 'goals'): Value => (p) => p.all.sum[id] ?? 0;
const inOne = (id: CounterId): Value => (p) => p.all.best[id] ?? 0;
/** The same for the games of one mode. */
const allOf = (mode: ModeId, id: CounterId): Value => (p) => p.modes[mode]?.sum[id] ?? 0;
const bestOf = (mode: ModeId, id: CounterId): Value => (p) => p.modes[mode]?.best[id] ?? 0;
/** A race that was won in so much time or less. */
const within = (mode: ModeId, variant: string, ms: number): Value => (p) => ((p.modes[mode]?.fastest[variant] ?? Infinity) <= ms ? 1 : 0);

const MINUTE = 60_000;
const SMALL = 100;
const MIDDLE = 200;
const LARGE = 500;

function lines(id: string, name: string, text: string, value: Value, goal: number, xp: number): Achievement {
  return { id, name, text, group: 'clears', value, goal, xp };
}
function mode(of: ModeId, name: string, text: string, value: Value, goal: number, xp = MIDDLE, id: string = of): Achievement {
  return { id, name, text, group: 'modes', mode: of, value, goal, xp };
}
/** So many minutes in a mode: of one game, or of all of them. */
const minutesIn = (of: ModeId, name: string, text: string, value: Value, minutes: number): Achievement => ({ ...mode(of, name, text, value, minutes * MINUTE), time: true });
/** So many lines in one game of a mode. */
const linesIn = (of: ModeId, called: string, name: string, goal: number, xp = MIDDLE): Achievement => mode(of, name, `Clear ${goal} lines in one game of ${called}.`, bestOf(of, 'lines'), goal, xp);

/** Modes that count as seen: those of the mode screen. What a player makes or is dealt is not one of them. */
const APART: readonly string[] = ['voyage', 'daily', 'random'];
export const MODES_TO_SEE = 42;
export function modesSeen(p: Progress): number {
  return Object.entries(p.modes).filter(([key, m]) => !APART.includes(key) && !key.startsWith('custom:') && (m.sum.games ?? 0) > 0).length;
}

const isSunday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

export const ACHIEVEMENTS: readonly Achievement[] = [
  // ------------------------------------------------------------------ lines
  lines('lines.100', 'The first hundred', 'Clear 100 lines.', inAll('lines'), 100, SMALL),
  lines('lines.1000', 'A thousand lines', 'Clear 1,000 lines.', inAll('lines'), 1000, MIDDLE),
  lines('lines.10000', 'Ten thousand lines', 'Clear 10,000 lines.', inAll('lines'), 10_000, LARGE),
  lines('quad', 'Four at once', 'Clear four lines with one piece.', inAll('quads'), 1, SMALL),
  lines('quads.10', 'Ten in a game', 'Clear ten QUADs in one game.', inOne('quads'), 10, MIDDLE),
  lines('quads.100', 'A hundred QUADs', 'Clear 100 QUADs.', inAll('quads'), 100, MIDDLE),
  lines('tspin', 'Round the corner', 'Turn a T into a gap it could not fall into.', inAll('tSpins'), 1, SMALL),
  lines('tspins.100', 'A hundred corners', 'Do 100 T-spins.', inAll('tSpins'), 100, MIDDLE),
  // The second of two in a row is the first that counts as back-to-back.
  lines('b2b.6', 'No small change', 'Clear six QUADs or T-spins in a row, with nothing smaller between them.', (p) => ((n) => (n > 0 ? n + 1 : 0))(p.all.best.backToBack ?? 0), 6, MIDDLE),
  lines('combo.8', 'One after another', 'Reach a combo of 8.', inOne('combo'), 8, MIDDLE),
  lines('clean', 'Swept clean', 'Leave the well empty with a clear.', inAll('perfectClears'), 1, MIDDLE),
  // ------------------------------------------------------------------ modes
  mode('marathon', 'The long way', 'Finish a Marathon.', allOf('marathon', 'wins'), 1),
  mode('sprint', 'Two minutes', 'Clear 40 lines in Sprint in two minutes or less.', within('sprint', '40', 2 * MINUTE), 1),
  mode('sprint', 'A minute and a quarter', 'Clear 40 lines in Sprint in 75 seconds or less.', within('sprint', '40', 75_000), 1, LARGE, 'sprint.75'),
  mode('ultra', 'Every second counts', 'Score 25,000 in Ultra.', bestOf('ultra', 'score'), 25_000),
  linesIn('endless', 'Endless', 'Still going', 200),
  linesIn('hexagons', 'Hexagons', 'Honeycomb', 60),
  linesIn('triangles', 'Triangles', 'To the point', 60),
  mode('timeAttack', 'To do, done', 'Do five of the tasks in one game of Time Attack.', bestOf('timeAttack', 'objectives'), 5),
  mode('highScore', 'Well spent', 'Score 80,000 in High Score.', bestOf('highScore', 'score'), 80_000),
  minutesIn('zen', 'A deep breath', 'Spend an hour in Zen.', allOf('zen', 'timeMs'), 60),
  linesIn('jelly', 'Jelly', 'Wobbly', 80),
  linesIn('floating', 'Floating', 'Light as a feather', 80),
  mode('master', 'Quick hands', 'Reach level 10 in Master.', bestOf('master', 'level'), 10),
  mode('master', 'Quicker hands', 'Reach level 20 in Master.', bestOf('master', 'level'), 20, LARGE, 'master.20'),
  mode('master', 'Master', 'Finish Master, all thirty levels of it.', allOf('master', 'wins'), 1, 2 * LARGE, 'master.30'),
  minutesIn('survival', 'Head above water', 'Last four minutes in Survival.', bestOf('survival', 'timeMs'), 4),
  minutesIn('countdown', 'Time to spare', 'Keep the clock of Countdown running for four minutes.', bestOf('countdown', 'timeMs'), 4),
  mode('targetHunt', 'Straight to the point', 'Clear all twelve rounds of Target Hunt.', allOf('targetHunt', 'wins'), 1),
  mode('purification', 'A clean bill of health', 'Get through the ten waves of Purification.', allOf('purification', 'wins'), 1),
  mode('combo', 'Do not stop', 'Reach a combo of 15 in Combo.', bestOf('combo', 'streak'), 15),
  mode('challenge', 'Top of the ladder', 'Get to the last rung of Challenge.', allOf('challenge', 'wins'), 1, LARGE),
  mode('perfectClear', 'Nothing left over', 'Solve eight puzzles in one game of Perfect Clear.', bestOf('perfectClear', 'puzzles'), 8),
  linesIn('narrow', 'Narrow Well', 'Breathe in', 60),
  mode('colorChallenge', 'By the brush', 'Fill eight orders in one game of Colour Challenge.', bestOf('colorChallenge', 'objectives'), 8),
  mode('shapeChallenge', 'The right piece', 'Fill eight orders in one game of Shape Challenge.', bestOf('shapeChallenge', 'objectives'), 8),
  mode('mystery', 'Unimpressed', 'Live through 20 surprises in one game of Mystery.', bestOf('mystery', 'surprises'), 20),
  linesIn('upsideDown', 'Upside-Down', 'Head over heels', 60),
  linesIn('mirror', 'Mirror', 'The other left', 60),
  mode('gravityFlip', 'What goes up', 'Live through ten turns in one game of Gravity Flip.', bestOf('gravityFlip', 'flips'), 10),
  mode('bomb', 'A long fuse', 'Let one bomb of Bomb set off two others in a row.', bestOf('bomb', 'blast'), 3),
  linesIn('doubleTrouble', 'Double Trouble', 'Both hands full', 50),
  linesIn('invisible', 'Invisible', 'A good memory', 30),
  linesIn('darkness', 'Darkness', 'Night vision', 60),
  linesIn('giant', 'Giant', 'Heavy lifting', 100),
  linesIn('tiny', 'Tiny', 'A steady hand', 40),
  linesIn('earthquake', 'Earthquake', 'Standing firm', 60),
  linesIn('slippery', 'Slippery', 'Thin ice', 60),
  linesIn('sticky', 'Sticky', 'Clean fingers', 60),
  linesIn('speedBurst', 'Speed Burst', 'Holding on', 60),
  linesIn('rotating', 'Rotating Board', 'Sea legs', 60),
  linesIn('randomizer', 'Randomizer', 'Whatever comes', 60),
  linesIn('reverseQueue', 'Reverse Queue', 'Back to front', 60),
  mode('chainReaction', 'Dominoes', 'Let one clear bring on three more in Chain Reaction.', bestOf('chainReaction', 'chain'), 3),
  linesIn('unstable', 'Unstable Stack', 'Held together', 60),
  // ------------------------------------------------------------------ places
  { id: 'modes.10', name: 'Curious', text: 'Play ten different modes.', group: 'places', value: modesSeen, goal: 10, xp: SMALL },
  { id: 'modes.25', name: 'More, please', text: 'Play 25 different modes.', group: 'places', value: modesSeen, goal: 25, xp: MIDDLE },
  { id: 'modes.all', name: 'Seen it all', text: 'Play all forty-two modes.', group: 'places', value: modesSeen, goal: MODES_TO_SEE, xp: LARGE },
  { id: 'worlds.10', name: 'Traveler', text: 'Play in ten worlds.', group: 'places', value: (p) => Object.values(p.stages).filter((s) => s.plays > 0).length, goal: 10, xp: SMALL },
  { id: 'worlds.30', name: 'Far and wide', text: 'Play in 30 worlds.', group: 'places', value: (p) => Object.values(p.stages).filter((s) => s.plays > 0).length, goal: 30, xp: LARGE },
  { id: 'voyage.1', name: 'Land in sight', text: 'Complete an area of Voyage.', group: 'places', mode: 'voyage', value: (p) => p.voyage.completedAreas.length, goal: 1, xp: MIDDLE },
  { id: 'voyage.4', name: 'There and back', text: 'Complete the four areas of Voyage.', group: 'places', mode: 'voyage', value: (p) => p.voyage.completedAreas.length, goal: 4, xp: LARGE },
  { id: 'own', name: 'House rules', text: 'Reach the goal of a mode you made yourself.', group: 'places', mode: 'custom', value: (p) => Object.entries(p.modes).reduce((n, [key, m]) => n + (key.startsWith('custom:') ? (m.sum.wins ?? 0) : 0), 0), goal: 1, xp: MIDDLE },
  { id: 'power.each', name: 'Fully equipped', text: 'Use each of the nine power-ups.', group: 'places', value: (p) => ABILITY_IDS.filter((id) => (p.all.sum[`power.${id}`] ?? 0) > 0).length, goal: ABILITY_IDS.length, xp: MIDDLE },
  { id: 'power.100', name: 'Full of energy', text: 'Use a hundred power-ups.', group: 'places', value: inAll('power'), goal: 100, xp: MIDDLE },
  { id: 'bombs.100', name: 'Mind the bang', text: 'Set off a hundred bombs.', group: 'places', value: inAll('bombs'), goal: 100, xp: MIDDLE },
  // ------------------------------------------------------------------ days
  { id: 'daily.1', name: 'Today’s game', text: 'Play the challenge of a day.', group: 'days', mode: 'daily', value: (p) => count(p.days), goal: 1, xp: SMALL },
  { id: 'week', name: 'A line of days', text: 'Play every challenge from a Monday to its Sunday.', group: 'days', value: (p) => fullWeeks(p.days), goal: 1, xp: MIDDLE },
  { id: 'daily.30', name: 'Thirty days', text: 'Play the challenges of thirty days.', group: 'days', value: (p) => count(p.days), goal: 30, xp: LARGE },
  { id: 'sunday', name: 'No day of rest', text: 'Reach the goal on a Sunday, the hardest day of the week.', group: 'days', value: (p) => Object.entries(p.days).filter(([day, d]) => d.won && isSunday(day)).length, goal: 1, xp: MIDDLE },
  { id: 'random.10', name: 'Well dealt', text: 'Reach the goal of ten random challenges.', group: 'days', mode: 'random', value: allOf('random', 'wins'), goal: 10, xp: MIDDLE },
  { id: 'goals.30', name: 'Small things', text: 'Reach thirty goals of the day.', group: 'days', value: inAll('goals'), goal: 30, xp: MIDDLE },
];

export const isEarned = (a: Achievement, p: Progress): boolean => p.achievements[a.id] !== undefined;

/** Achievements whose number is reached and that have not been earned yet. */
export function dueAchievements(p: Progress): readonly Achievement[] {
  return ACHIEVEMENTS.filter((a) => !isEarned(a, p) && a.value(p) >= a.goal);
}
