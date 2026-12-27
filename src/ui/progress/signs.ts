import type { Achievement } from '../../progress/achievements';
import type { DailyGoal } from '../../progress/goals';
import { EMBLEMS, type EmblemData } from '../modes/emblems';

/** Signs of what belongs to no mode, laid out of blocks like those of the modes (src/ui/modes/emblems.ts). */
const SIGNS = {
  lines: { rows: ['.......', '.......', 'bbbbbbb', 'aaa.aaa', 'aa.aaaa'] },
  moreLines: { rows: ['.......', 'wwwwwww', 'wwwwwww', 'aaa.aaa', 'aa.aaaa'] },
  mostLines: { rows: ['yyyyyyy', 'yyyyyyy', 'yyyyyyy', 'aaa.aaa', 'aa.aaaa'] },
  quad: { rows: ['aaaaw.a', 'aaaawaa', 'aaaawaa', 'aaaawaa', 'aaaa.aa'] },
  quads: { rows: ['awawawa', 'awawawa', 'awawawa', 'awawawa'] },
  manyQuads: { rows: ['ayayaya', 'ayayaya', 'ayayaya', 'ayayaya'] },
  spin: { rows: ['aaa...a', 'aawwwaa', 'aaawaaa', 'aaaaaaa'], stroke: 'M3.5 .85A1.5 1.5 0 0 1 5.7 -.3M5.75 -.95V-.25H5' },
  spins: { rows: ['aaa...a', 'aayyyaa', 'aaayaaa', 'aaaaaaa'], stroke: 'M3.5 .85A1.5 1.5 0 0 1 5.7 -.3M5.75 -.95V-.25H5' },
  row: { rows: ['aw...wa', 'aw...wa', 'aw...wa', 'aw...wa'], stroke: 'M2.35 2H4.65M4 1.35L4.65 2L4 2.65' },
  steps: { rows: ['......w', '....b.b', '..a.a.a', 'a.a.a.a'] },
  clean: { rows: ['o..w..o', 'o.w.w.o', 'o..w..o', 'o.....o', 'ooooooo'] },
  few: { rows: ['aa.yy', 'aa.yy', '.....', 'cc.hh', 'cc.hh'] },
  more: { rows: ['aa.yy.gg', 'aa.yy.gg', '........', 'cc.hh.bb', 'cc.hh.bb'] },
  all: { rows: ['aa.yy.gg', 'aa.yy.gg', '........', 'cc.ww.bb', 'cc.ww.bb', '........', 'hh.gg.cc', 'hh.gg.cc'] },
  globe: { rows: ['..aaa..', '.abbaa.', 'aabbaab', 'aaaabbb', '.aaaba.', '..aaa..'] },
  wideGlobe: { rows: ['..aaa..', '.ayyaa.', 'aayyaay', 'aaaayyy', '.aaaya.', '..aaa..'] },
  bolt: { rows: ['...cc..', '..cc...', '.ccccc.', '...cc..', '..cc...'] },
  hotBolt: { rows: ['...yy..', '..yy...', '.yyyyy.', '...yy..', '..yy...'] },
  week: { rows: ['ddddddd', 'ddddddd', 'yyyyyyy', 'ddddddd'] },
  month: { rows: ['a.aaa.a', 'aaaaaaa', 'yyyyyyy', 'yyyyyyy', 'yyyyyyy', 'yyyyyyy'] },
  sun: { rows: ['...y...', '.y...y.', '...h...', 'y.hhh.y', '...h...', '.y...y.', '...y...'] },
  check: { rows: ['......g', '.....g.', 'g...g..', '.g.g...', '..g....'] },
  pieces: { rows: ['aa..bb.', '.aa.bb.', '.......', 'www....', '.w.yyyy'] },
  up: { rows: ['......w', '...b..w', '...b..w', 'a..b..w', 'a..b..w'] },
} as const satisfies Readonly<Record<string, EmblemData>>;

type SignId = keyof typeof SIGNS;

const OF_ACHIEVEMENT: Readonly<Record<string, SignId>> = {
  'lines.100': 'lines', 'lines.1000': 'moreLines', 'lines.10000': 'mostLines',
  quad: 'quad', 'quads.10': 'quads', 'quads.100': 'manyQuads', tspin: 'spin', 'tspins.100': 'spins',
  'b2b.6': 'row', 'combo.8': 'steps', clean: 'clean',
  'modes.10': 'few', 'modes.25': 'more', 'modes.all': 'all', 'worlds.10': 'globe', 'worlds.30': 'wideGlobe',
  'power.each': 'bolt', 'power.100': 'hotBolt', week: 'week', 'daily.30': 'month', sunday: 'sun', 'goals.30': 'check',
};

/** The sign of an achievement: its own, or that of its mode. */
export function signOf({ id, mode }: Pick<Achievement, 'id' | 'mode'>): EmblemData {
  const own = OF_ACHIEVEMENT[id];
  return own ? SIGNS[own] : EMBLEMS[mode ?? (id === 'bombs.100' ? 'bomb' : 'custom')];
}

const OF_COUNTER: Readonly<Record<string, SignId>> = { lines: 'lines', quads: 'quad', tSpins: 'spin', pieces: 'pieces', combo: 'steps', level: 'up' };

/** The sign of a goal of the day: that of its mode, or of what is counted. */
export function signOfGoal({ id, mode }: Pick<DailyGoal, 'id' | 'mode'>): EmblemData {
  const counter = OF_COUNTER[id.replace('once.', '').split('.')[0] ?? ''];
  if (mode) return EMBLEMS[mode];
  return counter ? SIGNS[counter] : EMBLEMS.highScore;
}
