import { isMade, type ModeDefinition } from '../game/modes/modes';
import type { Settings } from '../settings/schema';
import type { StageManifest } from '../stages/schema';
import { getSettings, updateSection } from '../settings/store';
import { changeOwn, ownIdOf } from './ownModes';

type Setup = Settings['setup'];

/**
 * Whether a mode can be played in a world. Square blocks are in all of them; hexagons and triangles
 * come world by world, and a world that has them says so in its file (`blocks.shapes`).
 */
export function suits(mode: Pick<ModeDefinition, 'baseRules'>, world: { readonly blocks: Pick<StageManifest['blocks'], 'shapes'> } | null | undefined): boolean {
  const grid = mode.baseRules.grid ?? 'square';
  return grid === 'square' || (world?.blocks.shapes.includes(grid) ?? false);
}

/**
 * The world a mode is played in: the one the player picked for this mode, else the one the mode is at
 * home in, else the world chosen for play in general. Worlds that are not there, or do not suit the
 * mode, are passed over.
 */
export function worldFor(setup: Pick<Setup, 'worlds' | 'stageId'>, mode: ModeDefinition, there: (stageId: string) => boolean): string {
  for (const id of [setup.worlds[mode.id], homeOf(mode)]) if (id && there(id)) return id;
  return setup.stageId;
}

/** What has to change in the set-up when a world is picked for a mode of the list. */
export function pickWorld(setup: Pick<Setup, 'worlds' | 'stageId'>, mode: ModeDefinition, stageId: string): Partial<Setup> {
  const home = homeOf(mode);
  // Modes without a home share one choice, as they always have.
  if (!home) return { stageId };
  const { [mode.id]: _before, ...others } = setup.worlds;
  return { worlds: stageId === home ? others : { ...others, [mode.id]: stageId } };
}

/** Picks a world for a mode. A mode of the player's own keeps it with the rest of what it is. */
export function chooseWorld(mode: ModeDefinition, stageId: string): void {
  if (mode.id === 'custom') changeOwn(ownIdOf(mode.defaultVariant), { stageId });
  else updateSection('setup', pickWorld(getSettings().setup, mode, stageId));
}

export function homeOf(mode: ModeDefinition): string | null {
  return mode.look.stage ?? null;
}

/** The blocks a mode asks for: its maker's choice comes before those of a level, and a level's before those of a listed mode. */
export function blocksFor(mode: ModeDefinition, level: string | null): string | null {
  const own = mode.look.blocks ?? null;
  return isMade(mode.id) ? (own ?? level) : (level ?? own);
}
