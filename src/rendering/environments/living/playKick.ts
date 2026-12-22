import type { StageGameEvent } from '../../../sdk/types';
import type { BackgroundLevels } from './intensity';
import type { MusicDrive } from './musicDirector';

/**
 * The player's part in a living world. A world already moves with its music (the Environment Music
 * Director's drives); what the player does lifts those same drives for a moment, so everything in
 * the world that follows the music (light, density, pace, sparkle) answers the play too: it keeps
 * moving as it was, only more vividly. A clear is the big one and grows with its size; a long hard
 * drop and a lock are the faintest of nudges (a player who drops every piece must not make the
 * world's light flicker). The lift decays in about a second.
 */
export const PLAY_KICK = { decay: 0.85, max: 1.2 } as const;

/** How much one gameplay event adds to the kick (0 = nothing). */
export function kickOf(event: StageGameEvent): number {
  switch (event.kind) {
    case 'clear':
      return Math.min(1.1, 0.3 + event.lines * 0.16 + (event.perfectClear ? 0.3 : 0) + (event.spin ? 0.12 : 0) + (event.backToBack ? 0.08 : 0) + Math.min(0.2, Math.max(0, event.combo) * 0.03));
    case 'hardDrop':
      return Math.min(0.07, 0.02 + event.rows * 0.003);
    case 'lock':
      return 0.015;
    case 'levelUp':
      return 0.7;
    default:
      return 0;
  }
}

/** The kick after `dt` seconds. */
export function decayKick(kick: number, dt: number): number {
  const next = kick * Math.exp(-Math.max(0, dt) / PLAY_KICK.decay);
  return next < 0.002 ? 0 : next;
}

/**
 * How strongly this player's settings let play lift the world: the Background intensity "events"
 * level, halved with flash reduction and eased under reduced motion.
 */
export function kickScale(levels: BackgroundLevels, comfort: { flashReduction: boolean; reducedMotion: boolean }): number {
  return Math.min(1.5, Math.max(0, levels.events)) * (comfort.flashReduction ? 0.5 : 1) * (comfort.reducedMotion ? 0.6 : 1);
}

/** Share of the kick each drive takes. Slow drives take most: they are what the big layers follow. */
const SHARE = { intensity: 0.6, motion: 0.7, detail: 0.7, body: 0.4, swell: 0.3, energy: 0.5, shimmer: 0.5, flux: 0.5, accent: 0.4 } as const;

/** Writes `drive` lifted by `kick` (already scaled) into `out`: the drives rise towards 1, calm recedes. */
export function liftDrive(drive: Readonly<MusicDrive>, kick: number, out: MusicDrive): MusicDrive {
  Object.assign(out, drive);
  if (kick <= 0) return out;
  const k = Math.min(PLAY_KICK.max, kick);
  for (const name of Object.keys(SHARE) as (keyof typeof SHARE)[]) out[name] = Math.min(1, drive[name] + k * SHARE[name]);
  out.calm = drive.calm * Math.max(0, 1 - k);
  return out;
}
