import type { AbilityId } from './abilities';
import type { ModId, ModSpec } from './config';

/** Words for the modifiers: for the mode creator, for Mystery's surprises and for the gauges beside the well. */
export interface ModInfo {
  readonly id: ModId;
  readonly name: string;
  /** What it does, in one sentence. */
  readonly text: string;
  /** From mild to strong; a player picks one of them in the creator. */
  readonly strengths: readonly { readonly label: string; readonly spec: ModSpec }[];
  /** The strength it starts with. */
  readonly standard: number;
  readonly group: ModGroup;
  /** Other modifiers it cannot be put together with. */
  readonly not?: readonly ModId[];
}

export type ModGroup = 'well' | 'stack' | 'pieces' | 'sight' | 'time';

export const MOD_GROUPS: readonly { readonly id: ModGroup; readonly name: string }[] = [
  { id: 'well', name: 'The well' },
  { id: 'stack', name: 'The stack' },
  { id: 'pieces', name: 'The pieces' },
  { id: 'sight', name: 'What you see' },
  { id: 'time', name: 'Time and goals' },
];

/** The modifiers a player can build a mode from, group by group. */
export const MOD_CATALOG: readonly ModInfo[] = [
  // ---- the well
  { id: 'upsideDown', name: 'Upside down', text: 'The well stands on its head and pieces rise.', group: 'well', standard: 0, strengths: [{ label: 'All the time', spec: { id: 'upsideDown' } }, { label: 'Turns over every 10 lines', spec: { id: 'upsideDown', everyLines: 10 } }, { label: 'Turns over every 5 lines', spec: { id: 'upsideDown', everyLines: 5 } }] },
  { id: 'mirror', name: 'Mirror', text: 'The well is seen in a mirror.', group: 'well', standard: 1, strengths: [{ label: 'All the time', spec: { id: 'mirror', everyMs: 0 } }, { label: 'Flips now and then', spec: { id: 'mirror' } }, { label: 'Flips often', spec: { id: 'mirror', everyMs: 7000, spreadMs: 6000 } }] },
  { id: 'gravityFlip', name: 'Gravity flip', text: 'The whole stack falls to the other side, with a warning.', group: 'well', standard: 1, strengths: [{ label: 'Every 30 seconds', spec: { id: 'gravityFlip', everyMs: 30_000 } }, { label: 'Every 20 seconds', spec: { id: 'gravityFlip', everyMs: 20_000 } }, { label: 'Every 12 seconds', spec: { id: 'gravityFlip', everyMs: 12_000, warnMs: 4000 } }] },
  { id: 'rotating', name: 'Turning well', text: 'The whole well turns slowly.', group: 'well', standard: 0, strengths: [{ label: 'Slowly', spec: { id: 'rotating', turnMs: 90_000 } }, { label: 'Steadily', spec: { id: 'rotating', turnMs: 55_000 } }, { label: 'Fast', spec: { id: 'rotating', turnMs: 32_000 } }] },
  { id: 'quake', name: 'Earthquake', text: 'After a rumble, rows of the stack slip sideways.', group: 'well', standard: 1, strengths: [{ label: 'Tremor', spec: { id: 'quake', everyMs: 20_000, rows: 2 } }, { label: 'Quake', spec: { id: 'quake' } }, { label: 'Big one', spec: { id: 'quake', everyMs: 10_000, rows: 5 } }] },
  // ---- the stack
  { id: 'jelly', name: 'Jelly', text: 'Soft blocks sag into the gaps below them.', group: 'stack', standard: 0, strengths: [{ label: 'Soft', spec: { id: 'jelly' } }, { label: 'Runny', spec: { id: 'jelly', runny: true } }] },
  { id: 'bombs', name: 'Bombs', text: 'Some blocks explode when their row goes, or when two of them touch.', group: 'stack', standard: 1, strengths: [{ label: 'A few', spec: { id: 'bombs', everyPieces: 6 } }, { label: 'Some', spec: { id: 'bombs', everyPieces: 4 } }, { label: 'Many', spec: { id: 'bombs', everyPieces: 2 } }] },
  { id: 'garbage', name: 'Rising rows', text: 'Rows push up from below; clears hold them back.', group: 'stack', standard: 1, strengths: [{ label: 'Slow', spec: { id: 'garbage', everyMs: 16_000, fastestMs: 7000 } }, { label: 'Steady', spec: { id: 'garbage' } }, { label: 'Flood', spec: { id: 'garbage', everyMs: 7000, fastestMs: 2500 } }] },
  { id: 'infection', name: 'Infection', text: 'Infected blocks spread until you clear their rows.', group: 'stack', standard: 0, strengths: [{ label: 'Without end', spec: { id: 'infection', waves: 0 } }, { label: 'Ten waves', spec: { id: 'infection', waves: 10 } }], not: ['perfectClear', 'comboWell'] },
  { id: 'targets', name: 'Targets', text: 'Places in the well glow: clear those rows.', group: 'stack', standard: 0, strengths: [{ label: 'Without end', spec: { id: 'targets', rounds: 0 } }, { label: 'Twelve rounds', spec: { id: 'targets', rounds: 12 } }] },
  { id: 'chainReaction', name: 'Chain reaction', text: 'A clear takes nearly full rows beside it along.', group: 'stack', standard: 1, strengths: [{ label: 'Only almost full rows', spec: { id: 'chainReaction', filled: 9 } }, { label: 'Nearly full rows', spec: { id: 'chainReaction' } }, { label: 'Well filled rows', spec: { id: 'chainReaction', filled: 7, most: 6 } }] },
  { id: 'unstable', name: 'Unstable stack', text: 'Blocks crack and fall out of the stack.', group: 'stack', standard: 1, strengths: [{ label: 'Crumbs', spec: { id: 'unstable', blocks: 2, everyMs: 12_000 } }, { label: 'Cracks', spec: { id: 'unstable' } }, { label: 'Ruin', spec: { id: 'unstable', blocks: 6, everyMs: 7000 } }] },
  { id: 'sticky', name: 'Sticky', text: 'Pieces cling to blocks beside them, and what hangs together falls together.', group: 'stack', standard: 0, strengths: [{ label: 'Sticky', spec: { id: 'sticky' } }, { label: 'Glue', spec: { id: 'sticky', clingMs: 1500 } }] },
  // ---- the pieces
  { id: 'size', name: 'Giant pieces', text: 'Every block is four blocks.', group: 'pieces', standard: 0, strengths: [{ label: 'Giant', spec: { id: 'size', size: 'giant' } }] },
  { id: 'slippery', name: 'Slippery', text: 'A piece that lands slides on the way it last went.', group: 'pieces', standard: 1, strengths: [{ label: 'Up to 2 cells', spec: { id: 'slippery', cells: 2 } }, { label: 'Up to 3 cells', spec: { id: 'slippery', cells: 3 } }, { label: 'To the wall', spec: { id: 'slippery', cells: 12 } }] },
  { id: 'floating', name: 'Floating', text: 'Pieces drift down and hover before they lock.', group: 'pieces', standard: 0, strengths: [{ label: 'Floating', spec: { id: 'floating' } }] },
  { id: 'randomizer', name: 'Shape shifters', text: 'Pieces turn by themselves or become another piece.', group: 'pieces', standard: 1, strengths: [{ label: 'Seldom', spec: { id: 'randomizer', chance: 25 } }, { label: 'Often', spec: { id: 'randomizer' } }, { label: 'Always', spec: { id: 'randomizer', chance: 100 } }] },
  { id: 'reverseQueue', name: 'Reverse queue', text: 'The queue runs backwards, and turns round again and again.', group: 'pieces', standard: 0, strengths: [{ label: 'Every 7 pieces', spec: { id: 'reverseQueue' } }, { label: 'Every 3 pieces', spec: { id: 'reverseQueue', everyPieces: 3 } }] },
  { id: 'doubleTrouble', name: 'Double trouble', text: 'Two pieces fall at once; Hold switches between them.', group: 'pieces', standard: 0, strengths: [{ label: 'Two at once', spec: { id: 'doubleTrouble' } }] },
  // ---- sight
  { id: 'invisible', name: 'Invisible', text: 'Blocks fade away soon after they land.', group: 'sight', standard: 1, strengths: [{ label: 'After 4 seconds', spec: { id: 'invisible', afterMs: 4000 } }, { label: 'After 2 seconds', spec: { id: 'invisible' } }, { label: 'At once', spec: { id: 'invisible', afterMs: 250 } }] },
  { id: 'darkness', name: 'Darkness', text: 'Only what is near the falling piece can be seen.', group: 'sight', standard: 1, strengths: [{ label: 'Lantern', spec: { id: 'darkness', radius: 4.8 } }, { label: 'Candle', spec: { id: 'darkness', radius: 3.8 } }, { label: 'Match', spec: { id: 'darkness', radius: 2.8 } }] },
  { id: 'hideNext', name: 'No preview', text: 'The next pieces are hidden.', group: 'sight', standard: 0, strengths: [{ label: 'Hidden', spec: { id: 'hideNext' } }] },
  { id: 'noGhost', name: 'No outline', text: 'Nothing shows where a piece will land.', group: 'sight', standard: 0, strengths: [{ label: 'Hidden', spec: { id: 'noGhost' } }] },
  // ---- time
  { id: 'mystery', name: 'Mystery', text: 'Every few pieces a surprise, for a short time.', group: 'time', standard: 1, strengths: [{ label: 'Every 12 pieces', spec: { id: 'mystery', everyPieces: 12 } }, { label: 'Every 8 pieces', spec: { id: 'mystery' } }, { label: 'Every 4 pieces', spec: { id: 'mystery', everyPieces: 4, ms: 9000 } }] },
  { id: 'speedBurst', name: 'Speed bursts', text: 'Now and then everything falls much faster, and counts double.', group: 'time', standard: 1, strengths: [{ label: 'Gusts', spec: { id: 'speedBurst', factor: 5 } }, { label: 'Bursts', spec: { id: 'speedBurst' } }, { label: 'Storm', spec: { id: 'speedBurst', factor: 16, everyMs: 14_000 } }] },
  { id: 'speedUp', name: 'Rising speed', text: 'The level rises with time.', group: 'time', standard: 1, strengths: [{ label: 'Every 40 seconds', spec: { id: 'speedUp', everyMs: 40_000 } }, { label: 'Every 25 seconds', spec: { id: 'speedUp' } }, { label: 'Every 12 seconds', spec: { id: 'speedUp', everyMs: 12_000 } }] },
  { id: 'clockBlocks', name: 'Clock blocks', text: 'Clearing a block with a clock gives time back.', group: 'time', standard: 0, strengths: [{ label: 'Every 5 pieces', spec: { id: 'clockBlocks' } }, { label: 'Every 9 pieces', spec: { id: 'clockBlocks', everyPieces: 9 } }] },
];

/** Names of modifiers that players meet but cannot pick, or that have another name on the way. */
const OTHER_NAMES: Partial<Record<ModId, string>> = {
  clock: 'Clock',
  comboWell: 'Combo well',
  perfectClear: 'Puzzle',
  objectives: 'Objective',
  noHold: 'No Hold',
  rush: 'Rush',
  bonus: 'Triple points',
};

/** What the ones do that cannot be picked. */
const OTHER_TEXTS: Partial<Record<ModId, string>> = {
  noHold: 'Hold does not work.',
  rush: 'Everything falls nine times as fast.',
  bonus: 'Every point counts three times.',
};

/** What a surprise does, in one sentence. */
export function modText(spec: ModSpec): string {
  if (spec.id === 'size' && spec.size === 'tiny') return 'Pieces of one to three blocks.';
  return OTHER_TEXTS[spec.id] ?? MOD_CATALOG.find((m) => m.id === spec.id)?.text ?? '';
}

/** What a surprise is called on the screen. */
export function modName(spec: ModSpec | { readonly id: ModId }): string {
  if (spec.id === 'size' && 'size' in spec && spec.size === 'tiny') return 'Tiny pieces';
  return MOD_CATALOG.find((m) => m.id === spec.id)?.name ?? OTHER_NAMES[spec.id] ?? spec.id;
}

export interface AbilityInfo {
  readonly name: string;
  /** One word, for the button beside the well. */
  readonly short: string;
  readonly text: string;
}

export const ABILITY_INFO: Readonly<Record<AbilityId, AbilityInfo>> = {
  slow: { name: 'Slow motion', short: 'Slow', text: 'Pieces fall at a third of their speed for 9 seconds.' },
  freeze: { name: 'Freeze', short: 'Freeze', text: 'Nothing falls and no clock runs for 5 seconds.' },
  bomb: { name: 'Bomb', short: 'Bomb', text: 'Your piece becomes a bomb: steer it, drop it, and it clears five by five blocks.' },
  lineCleaner: { name: 'Line cleaner', short: 'Row', text: 'Takes out the row your piece would land on.' },
  shuffle: { name: 'Shuffle', short: 'Shuffle', text: 'Deals the next pieces in a new order.' },
  gravity: { name: 'Gravity control', short: 'Climb', text: 'Your piece climbs back up for 4 seconds.' },
  shield: { name: 'Shield', short: 'Shield', text: 'No rows from below, no quakes, no infection and no cracks for 20 seconds.' },
  double: { name: 'Double points', short: 'Double', text: 'Everything counts double for 20 seconds.' },
  clearScreen: { name: 'Clear screen', short: 'Clear', text: 'Empties the whole well. Takes all your energy.' },
};
