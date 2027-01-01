import { gridOf } from '../grid/grid';
import { mergeMods } from '../mods/config';
import { makeRules, type RuleConfig } from '../rules/rules';
import { CLASSIC_MODES } from './classicModes';
import type { ModeChoice, ModeOption } from './options';
import { SHAPE_MODES } from './shapeModes';
import { SPECIAL_MODES } from './specialModes';
import type { ModeCategory, ModeDefinition, ModeId, ModeVariant } from './types';

export { isMade, MODE_IDS } from './types';
export type { MadeModeId, ModeCategory, ModeDefinition, ModeId, ModeLook, ModeVariant, ResultMetric } from './types';
export type { ModeChoice, ModeOption } from './options';

/** Every mode of the game. To add one, add a line of rules to `specialModes.ts` (docs/game-modes/GAME_MODES.md). */
export const MODES: readonly ModeDefinition[] = [...CLASSIC_MODES, ...SHAPE_MODES, ...SPECIAL_MODES];

export const MODE_CATEGORIES: readonly { readonly id: ModeCategory; readonly name: string; readonly text: string }[] = [
  { id: 'classic', name: 'Classic', text: 'The rules you know: endurance, races and scores.' },
  { id: 'relax', name: 'Relax', text: 'No hurry. Play as long as you like.' },
  { id: 'challenge', name: 'Challenge', text: 'A goal to reach, and something that gets in the way.' },
  { id: 'chaos', name: 'Chaos', text: 'The well itself will not leave you in peace.' },
  { id: 'experimental', name: 'Experimental', text: 'One strange rule each.' },
];

export function modesIn(category: ModeCategory): readonly ModeDefinition[] {
  return MODES.filter((m) => m.category === category);
}

/** A mode of the list. What is made on the spot is not in it: `modeOf` in `src/app/modes.ts` knows both. */
export function getMode(id: ModeId): ModeDefinition {
  const mode = MODES.find((m) => m.id === id);
  if (!mode) throw new Error(`Unknown mode ${id}`);
  return mode;
}

/**
 * A variant id carries everything that was set for a game: the variant itself, then, after "+",
 * each setting that is not the standard one ("soft+length.short+power.on"), and after "@" a
 * qualifier (Voyage: "standard@first-light" is a difficulty at a start area). Score tables and
 * replays go by it, so every set-up has records of its own, and a plain id means what it always did.
 */
export function getVariant(mode: ModeDefinition, variantId: string): ModeVariant {
  const base = variantId.split(/[@+]/)[0];
  return mode.variants.find((v) => v.id === base) ?? (mode.variants.find((v) => v.id === mode.defaultVariant) as ModeVariant);
}

/** The choice of every setting of a mode; what an id does not know or name is the standard. */
export function getChoices(mode: ModeDefinition, variantId: string): ReadonlyMap<ModeOption, ModeChoice> {
  const named = new Map(
    variantId
      .split('@')[0]
      ?.split('+')
      .slice(1)
      .map((part) => part.split('.') as [string, string | undefined]),
  );
  return new Map(
    mode.options.map((option) => {
      const wanted = option.choices.find((c) => c.id === named.get(option.id));
      return [option, wanted ?? (option.choices.find((c) => c.id === option.standard) as ModeChoice)];
    }),
  );
}

/** The id of a variant with settings; standard choices are left out, and the order is always the same. */
export function variantIdOf(mode: ModeDefinition, variant: string, choices: Readonly<Record<string, string>> = {}): string {
  const base = getVariant(mode, variant).id;
  const changed = mode.options.flatMap((o) => {
    const choice = choices[o.id];
    return choice !== undefined && choice !== o.standard && o.choices.some((c) => c.id === choice) ? [`+${o.id}.${choice}`] : [];
  });
  return base + changed.join('');
}

/** The same id with another variant or another choice. */
export function changeVariant(mode: ModeDefinition, variantId: string, change: { readonly variant?: string; readonly option?: string; readonly choice?: string }): string {
  const choices = Object.fromEntries([...getChoices(mode, variantId)].map(([o, c]) => [o.id, c.id]));
  if (change.option !== undefined && change.choice !== undefined) choices[change.option] = change.choice;
  return variantIdOf(mode, change.variant ?? getVariant(mode, variantId).id, choices);
}

/** A tidy id from anything a save or a link may hold. */
export function cleanVariantId(mode: ModeDefinition, variantId: string | undefined): string {
  if (!variantId) return mode.defaultVariant;
  return changeVariant(mode, variantId, {});
}

/** What a game was set to, in words: "Runny · 40 lines · Fast". */
export function variantLabel(mode: ModeDefinition, variantId: string): string {
  const words = [getVariant(mode, variantId).label];
  for (const [option, choice] of getChoices(mode, variantId)) {
    if (choice.id === option.standard) continue;
    words.push(option.id === 'power' || option.id === 'controls' ? `${option.label}: ${choice.label.toLowerCase()}` : choice.label);
  }
  return words.join(' · ');
}

export function buildModeRules(of: ModeId | ModeDefinition, variantId: string, extra: Partial<RuleConfig> = {}): RuleConfig {
  const mode = typeof of === 'string' ? getMode(of) : of;
  const parts: Partial<RuleConfig>[] = [mode.baseRules, getVariant(mode, variantId).rules, ...[...getChoices(mode, variantId).values()].map((c) => c.rules), extra];
  const mods = mergeMods(...parts.map((p) => p.mods));
  const { mods: _mods, ...rules } = Object.assign({}, ...parts) as Partial<RuleConfig>;
  return makeRules(mods ? { ...rules, mods } : rules);
}

/** Whether the player's power-ups are part of a game set up like this. */
export function usesPower(mode: ModeId | ModeDefinition, variantId: string): boolean {
  return (buildModeRules(mode, variantId).mods?.abilities?.length ?? 0) > 0;
}

/** Seconds a quick and an unhurried player take for a piece. */
const PACE = [0.9, 2] as const;
/** Blocks in a piece of another size than usual; tiny ones have one, two or three. */
const BLOCKS = { giant: 16, tiny: 15 / 7, single: 1 } as const;

/** Minutes a game set up like this takes, from a quick player to an unhurried one; null: as long as it lasts. */
export function minutesOf(mode: ModeDefinition, variantId: string): readonly [number, number] | null {
  const rules = buildModeRules(mode, variantId);
  const { goal } = rules;
  if (goal.kind === 'time') return [goal.ms / 60_000, goal.ms / 60_000];
  if (goal.kind === 'none') {
    // The mode's own estimate, unless another length was chosen than the one it was made for.
    const length = [...getChoices(mode, variantId)].find(([o]) => o.id === 'length');
    return length && length[1].id !== length[0].standard ? null : mode.minutes;
  }
  const size = rules.mods?.list.find((m) => m.id === 'size');
  const blocks = size && 'size' in size && size.size ? BLOCKS[size.size] : gridOf(rules.grid, rules.pieceSet).blocks;
  const pieces = goal.kind === 'pieces' ? goal.pieces : (goal.lines * rules.boardWidth) / blocks;
  return [(pieces * PACE[0]) / 60, (pieces * PACE[1]) / 60];
}

export function highScoreKey(modeId: ModeId, variantId: string): string {
  return `${MODES.find((m) => m.id === modeId)?.recordsOf ?? modeId}:${variantId}`;
}

/** How the runs of a mode are ranked against each other. */
export type Ranking = 'score' | 'fastest' | 'longest';

export function rankingOf(mode: ModeDefinition): Ranking {
  if (mode.metric !== 'time') return 'score';
  return mode.lowerIsBetter ? 'fastest' : 'longest';
}
