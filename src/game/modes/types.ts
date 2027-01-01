import type { RuleConfig } from '../rules/rules';
import type { ModeOption } from './options';
import type { Recipe } from './recipe';

export const MODE_IDS = [
  // the modes the game began with
  'voyage', 'marathon', 'sprint', 'ultra', 'zen', 'practice',
  // classic
  'endless', 'timeAttack', 'highScore',
  // other cells than squares
  'hexagons', 'triangles',
  // relax
  'jelly', 'floating',
  // challenge
  'master', 'survival', 'countdown', 'targetHunt', 'purification', 'combo', 'challenge', 'perfectClear', 'narrow', 'colorChallenge', 'shapeChallenge',
  // chaos
  'mystery', 'upsideDown', 'mirror', 'gravityFlip', 'bomb', 'doubleTrouble',
  // experimental
  'invisible', 'darkness', 'giant', 'tiny', 'earthquake', 'slippery', 'sticky', 'speedBurst', 'rotating', 'randomizer', 'reverseQueue', 'chainReaction', 'unstable',
  // made up on the spot: the player's own modes, the challenge of the day, a random one
  'custom', 'daily', 'random',
] as const;
export type ModeId = (typeof MODE_IDS)[number];

export type ModeCategory = 'classic' | 'relax' | 'challenge' | 'chaos' | 'experimental';

/** How a finished run is ranked. */
export type ResultMetric = 'score' | 'time' | 'lines' | 'none';

export interface ModeVariant {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly rules: Partial<RuleConfig>;
}

export interface ModeLook {
  /** The world the mode is at home in; the player's own choice where there is none. */
  readonly stage?: string;
  /** Blocks keep the colours of their pieces in every world: the mode asks for them. */
  readonly pieceColors?: boolean;
  /** A block design of the library that belongs to the mode, whatever the world's blocks are. */
  readonly blocks?: string;
}

export interface ModeDefinition {
  readonly id: ModeId;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly metric: ResultMetric;
  /** Whether a lower metric is better (Sprint time). */
  readonly lowerIsBetter: boolean;
  readonly variants: readonly ModeVariant[];
  readonly defaultVariant: string;
  /** Whether the player picks the stage (false: the mode controls stages, e.g. Voyage). */
  readonly stageSelectable: boolean;
  readonly showTimer: boolean;
  readonly baseRules: Partial<RuleConfig>;
  /** Where the mode screen shows it; modes made on the spot have none. */
  readonly category: ModeCategory | null;
  /** 1 (anyone) to 5 (experts). */
  readonly difficulty: 1 | 2 | 3 | 4 | 5;
  /** Minutes a game takes as a rule; null: as long as you like. */
  readonly minutes: readonly [number, number] | null;
  /** Settings beside the variant. */
  readonly options: readonly ModeOption[];
  /** What to know before the first game: short lines. */
  readonly tips: readonly string[];
  readonly look: ModeLook;
  /** Another mode whose score tables this one shares (Endless is a variant of Marathon as well). */
  readonly recordsOf?: ModeId;
  /** What it was made from, for modes made on the spot. */
  readonly recipe?: Recipe;
  /** Every game of it brings the same pieces and the same surprises: a challenge of the day, or one with a code. */
  readonly seed?: number;
}

/** Modes that are in no list: they are made from a recipe, and their variant id says which. */
export const MADE_MODES = ['custom', 'daily', 'random'] as const satisfies readonly ModeId[];
export type MadeModeId = (typeof MADE_MODES)[number];

export function isMade(id: ModeId): id is MadeModeId {
  return (MADE_MODES as readonly ModeId[]).includes(id);
}
