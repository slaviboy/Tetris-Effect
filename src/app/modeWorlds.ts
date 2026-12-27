import { getMode, type ModeId } from '../game/modes/modes';
import type { Settings } from '../settings/schema';

type Setup = Settings['setup'];

/**
 * The world a mode is played in: the one the player picked for this mode, else the one the mode is at
 * home in, else the world chosen for play in general. Worlds that are not there are passed over.
 */
export function worldFor(setup: Pick<Setup, 'worlds' | 'stageId'>, modeId: ModeId, there: (stageId: string) => boolean): string {
  for (const id of [setup.worlds[modeId], homeOf(modeId)]) if (id && there(id)) return id;
  return setup.stageId;
}

/** What has to change in the set-up when a world is picked for a mode. */
export function pickWorld(setup: Pick<Setup, 'worlds' | 'stageId'>, modeId: ModeId, stageId: string): Partial<Setup> {
  const home = homeOf(modeId);
  // Modes without a home share one choice, as they always have.
  if (!home) return { stageId };
  const { [modeId]: _before, ...others } = setup.worlds;
  return { worlds: stageId === home ? others : { ...others, [modeId]: stageId } };
}

export function homeOf(modeId: ModeId): string | null {
  return getMode(modeId).look.stage ?? null;
}
