import { makeMode } from '../game/modes/made';
import type { ModeDefinition, ModeId } from '../game/modes/modes';
import { cleanRecipe, PLAIN_RECIPE, recipeSign, type Recipe } from '../game/modes/recipe';
import type { OwnMode, Settings } from '../settings/schema';
import { getSettings, updateSection } from '../settings/store';

/**
 * The modes players make for themselves. They are saved with the settings. In a variant id one is
 * called "<its id>~<sign of its rules>": a mode whose rules were changed starts new score tables,
 * and has the old ones back when the rules are as they were.
 */
type Saved = Pick<Settings, 'creator' | 'setup'>;

export const ownIdOf = (variantId: string): string => variantId.split('~')[0] ?? '';

/** What the games of a mode are counted under: each mode of the player's own for itself, whatever its rules were. */
export const countsKey = (modeId: ModeId, variantId: string): string => (modeId === 'custom' ? `custom:${ownIdOf(variantId)}` : modeId);

export function findOwn(settings: Pick<Settings, 'creator'>, variantId: string): OwnMode | undefined {
  const id = ownIdOf(variantId);
  return settings.creator.modes.find((m) => m.id === id);
}

/** The one that is chosen for play, or being changed. */
export function chosenOwn(settings: Saved): OwnMode | undefined {
  return findOwn(settings, settings.setup.variants.custom ?? '') ?? settings.creator.modes[0];
}

export const ownVariant = (own: Pick<OwnMode, 'id' | 'recipe'>): string => `${own.id}~${recipeSign(own.recipe)}`;

const made = new WeakMap<OwnMode, ModeDefinition>();

export function ownDefinition(own: OwnMode): ModeDefinition {
  let mode = made.get(own);
  if (!mode) {
    const look = { ...(own.stageId ? { stage: own.stageId } : {}), ...(own.blocks !== 'stage' ? { blocks: own.blocks } : {}), ...(own.pieceColors ? { pieceColors: true } : {}) };
    mode = makeMode('custom', ownVariant(own), own.recipe, { name: own.name.trim() }, look);
    made.set(own, mode);
  }
  return mode;
}

function newId(): string {
  return `m${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Saves a new mode and chooses it. */
export function addOwn(from: { readonly name?: string; readonly recipe?: Recipe } & Partial<Pick<OwnMode, 'stageId' | 'blocks' | 'pieceColors'>> = {}): OwnMode {
  const recipe = cleanRecipe(from.recipe ?? PLAIN_RECIPE);
  const own: OwnMode = {
    id: newId(),
    name: from.name ?? '',
    created: Date.now(),
    recipe: { ...recipe, mods: [...recipe.mods], pieces: [...recipe.pieces], abilities: [...recipe.abilities] },
    stageId: from.stageId ?? '',
    blocks: from.blocks ?? 'stage',
    pieceColors: from.pieceColors ?? false,
  };
  updateSection('creator', { modes: [...getSettings().creator.modes, own] });
  chooseOwn(own.id);
  return own;
}

export function chooseOwn(id: string): void {
  updateSection('setup', { variants: { ...getSettings().setup.variants, custom: id } });
}

export function changeOwn(id: string, change: Partial<Pick<OwnMode, 'name' | 'stageId' | 'blocks' | 'pieceColors'>> & { readonly recipe?: Partial<Recipe> }): void {
  const { recipe, ...rest } = change;
  updateSection('creator', {
    modes: getSettings().creator.modes.map((m) => {
      if (m.id !== id) return m;
      const next = recipe ? cleanRecipe({ ...m.recipe, ...recipe }) : m.recipe;
      return { ...m, ...rest, recipe: { ...next, mods: [...next.mods], pieces: [...next.pieces], abilities: [...next.abilities] } };
    }),
  });
}

/** Takes a mode out of the settings; its scores are the shell's to remove (`GameShell.deleteOwnMode`). */
export function dropOwn(id: string): void {
  updateSection('creator', { modes: getSettings().creator.modes.filter((m) => m.id !== id) });
}

/** Nothing was chosen and no name given: not worth keeping. */
export function isBlank(own: OwnMode): boolean {
  return own.name.trim() === '' && own.stageId === '' && own.blocks === 'stage' && !own.pieceColors && recipeSign(own.recipe) === recipeSign(PLAIN_RECIPE);
}
