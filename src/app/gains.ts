import { ACHIEVEMENTS } from '../progress/achievements';
import { levelAt } from '../progress/levels';
import type { Gains } from '../progress/record';
import { extrasOf, itemOf } from './extras';
import { toast } from './stores';

/** A game that is left has no results screen: what it brought is told in passing. */
export function tellGains({ from, xp, goals, achievements, extras }: Gains): void {
  for (const { text } of goals) toast(`Goal of the day: ${text}`, 'success', 5000);
  const names = ACHIEVEMENTS.filter((a) => achievements.includes(a.id)).map((a) => a.name);
  if (names.length > 0) toast(names.length > 2 ? `${names.length} achievements` : names.map((name) => `Achievement: ${name}`).join(', '), 'success', 5000);
  const { level } = levelAt(from + xp);
  if (level > levelAt(from).level) toast(`Level ${level}`, 'success', 5000);
  for (const extra of extrasOf(extras)) toast(`${extra.kind === 'blocks' ? 'New blocks' : 'New colours'}: ${itemOf(extra).name}`, 'success', 5000);
}
