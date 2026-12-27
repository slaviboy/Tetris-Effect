import { DEFAULT_LOADOUT } from '../mods/abilities';
import type { RuleConfig } from '../rules/rules';

/** A setting of a mode, chosen before the game. The standard choices share the mode's main score table; others have their own. */
export interface ModeOption {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly choices: readonly ModeChoice[];
  readonly standard: string;
}

export interface ModeChoice {
  readonly id: string;
  readonly label: string;
  readonly rules: Partial<RuleConfig>;
}

/** Many modes go on until a number of lines, or for ever. */
export function length(standard: 'short' | 'full' | 'endless' = 'full', scale = 1): ModeOption {
  const lines = (n: number): Partial<RuleConfig> => ({ goal: { kind: 'lines', lines: Math.round(n * scale) } });
  return {
    id: 'length',
    label: 'Length',
    hint: 'When the game is won.',
    standard,
    choices: [
      { id: 'short', label: `${Math.round(40 * scale)} lines`, rules: lines(40) },
      { id: 'full', label: `${Math.round(100 * scale)} lines`, rules: lines(100) },
      { id: 'endless', label: 'Endless', rules: { goal: { kind: 'none' } } },
    ],
  };
}

/** The level a game begins with. */
export function speed(standard: 'calm' | 'normal' | 'fast' = 'normal'): ModeOption {
  return {
    id: 'speed',
    label: 'Starting speed',
    hint: 'It rises from there.',
    standard,
    choices: [
      { id: 'calm', label: 'Calm', rules: { startLevel: 1 } },
      { id: 'normal', label: 'Normal', rules: { startLevel: 3 } },
      { id: 'fast', label: 'Fast', rules: { startLevel: 6 } },
      { id: 'wild', label: 'Wild', rules: { startLevel: 10 } },
    ],
  };
}

/** Whether the player's power-ups go along. */
export function power(standard: 'on' | 'off'): ModeOption {
  return {
    id: 'power',
    label: 'Power-ups',
    hint: 'Three abilities of your choice. Clears charge them.',
    standard,
    choices: [
      { id: 'off', label: 'Off', rules: {} },
      { id: 'on', label: 'On', rules: { mods: { list: [], abilities: DEFAULT_LOADOUT } } },
    ],
  };
}

/** In a well that is turned over or mirrored: whose left is left. */
export function controls(standard: 'screen' | 'board'): ModeOption {
  return {
    id: 'controls',
    label: 'Controls',
    hint: 'Reversed keys turn along with the well.',
    standard,
    choices: [
      { id: 'screen', label: 'Normal', rules: { mods: { list: [], controls: 'screen' } } },
      { id: 'board', label: 'Reversed', rules: { mods: { list: [], controls: 'board' } } },
    ],
  };
}
