import type { Progress } from '../storage/repositories';
import { levelAt } from './levels';

export type ExtraKind = 'blocks' | 'colors';

/** What it takes: a level of the player, or an achievement. */
export type Need = { readonly level: number } | { readonly achievement: string };

/**
 * Something that is earned by playing: a design for the blocks (BLOCK_DESIGNS) or a set of colours for
 * the menus (COLOR_SETS). Nothing a game needs is ever one: worlds, modes and the other designs are
 * open from the start, and one setting (`interface.allExtras`) opens these as well.
 */
export interface Extra {
  readonly id: string;
  readonly kind: ExtraKind;
  readonly item: string;
  readonly needs: Need;
}

const extra = (kind: ExtraKind, item: string, needs: Need): Extra => ({ id: `${kind}.${item}`, kind, item, needs });

/** In the order in which most players will reach them, each kind for itself. */
export const EXTRAS: readonly Extra[] = [
  extra('blocks', 'knit', { level: 3 }),
  extra('blocks', 'houses', { level: 7 }),
  extra('blocks', 'lava', { achievement: 'zen' }),
  extra('blocks', 'kintsugi', { level: 13 }),
  extra('blocks', 'meter', { level: 16 }),
  extra('blocks', 'planet', { achievement: 'worlds.30' }),
  extra('blocks', 'damascus', { level: 25 }),
  extra('blocks', 'stars', { achievement: 'modes.all' }),
  extra('blocks', 'moonlight', { level: 40 }),
  extra('blocks', 'gold', { level: 50 }),
  extra('colors', 'ember', { level: 2 }),
  extra('colors', 'sea', { level: 5 }),
  extra('colors', 'dusk', { achievement: 'week' }),
  extra('colors', 'polar', { level: 10 }),
  extra('colors', 'chart', { achievement: 'voyage.4' }),
  extra('colors', 'petals', { level: 20 }),
  extra('colors', 'graphite', { level: 30 }),
  extra('colors', 'lacquer', { level: 50 }),
];

/** Whether it has been earned. */
export function isOpen({ needs }: Extra, p: Progress): boolean {
  return 'level' in needs ? levelAt(p.xp).level >= needs.level : p.achievements[needs.achievement] !== undefined;
}

/** The ones that come next by playing on: of those that take a level, all of the lowest one still ahead. */
export function nextByLevel(p: Progress): { readonly level: number; readonly extras: readonly Extra[] } | null {
  const now = levelAt(p.xp).level;
  const level = Math.min(...EXTRAS.map(({ needs }) => ('level' in needs && needs.level > now ? needs.level : Infinity)));
  return Number.isFinite(level) ? { level, extras: EXTRAS.filter(({ needs }) => 'level' in needs && needs.level === level) } : null;
}
