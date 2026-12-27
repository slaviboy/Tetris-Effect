import { modeOf } from '../../app/modes';
import { findOwn } from '../../app/ownModes';
import type { ModeDefinition, ModeId } from '../../game/modes/modes';
import { MODE_IDS } from '../../game/modes/modes';
import { ACHIEVEMENTS, isEarned, type Achievement } from '../../progress/achievements';
import type { Settings } from '../../settings/schema';
import type { ModeCounts, Progress } from '../../storage/repositories';
import { formatScore } from '../format';

/** How much of an achievement is done, from 0 to 1. */
export const shareOf = (a: Achievement, p: Progress): number => (isEarned(a, p) ? 1 : Math.min(1, a.value(p) / a.goal));

const MINUTE = 60_000;

/** "34 of 80", or for a time "12 of 60 min"; nothing where there is only yes or no. */
export function wayOf(a: Pick<Achievement, 'goal' | 'time'>, value: number): string {
  if (a.goal <= 1) return '';
  const done = Math.min(a.goal, value);
  return a.time ? `${Math.floor(done / MINUTE)} of ${a.goal / MINUTE} min` : `${formatScore(Math.floor(done))} of ${formatScore(a.goal)}`;
}

/** What to go for next: the achievements the player has come closest to, and for a beginner the first ones there are. */
export function nearest(p: Progress, count: number): readonly Achievement[] {
  const open = ACHIEVEMENTS.filter((a) => !isEarned(a, p));
  return [...open].sort((a, b) => shareOf(b, p) - shareOf(a, p) || a.xp - b.xp).slice(0, count);
}

/** The achievements earned last, the newest first. */
export function latest(p: Progress, count: number): readonly Achievement[] {
  const when = (a: Achievement): string => p.achievements[a.id] ?? '';
  return ACHIEVEMENTS.filter((a) => isEarned(a, p))
    .sort((a, b) => when(b).localeCompare(when(a)))
    .slice(0, count);
}

export interface ModeRow {
  readonly key: string;
  readonly mode: ModeDefinition;
  readonly counts: ModeCounts;
}

/** Every mode that was played, the one with the most time in it first. What the player made and deleted again is left out. */
export function playedModes(p: Progress, settings: Pick<Settings, 'creator'>): readonly ModeRow[] {
  const modeOfKey = (key: string): ModeDefinition | null => {
    if (key.startsWith('custom:')) return findOwn(settings, key.slice('custom:'.length)) ? modeOf('custom', key.slice('custom:'.length), settings) : null;
    return (MODE_IDS as readonly string[]).includes(key) ? modeOf(key as ModeId, '', settings) : null;
  };
  const rows = Object.entries(p.modes).flatMap(([key, counts]): ModeRow[] => {
    const mode = modeOfKey(key);
    return mode && (counts.sum.games ?? 0) > 0 ? [{ key, mode, counts }] : [];
  });
  const of = (row: ModeRow, id: string): number => row.counts.sum[id] ?? 0;
  return rows.sort((a, b) => of(b, 'timeMs') - of(a, 'timeMs') || of(b, 'games') - of(a, 'games'));
}
