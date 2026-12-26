import type { StageInfo } from '../../stages/registry';
import { WORLD_THEMES, type WorldTheme } from '../../stages/schema';

/** What the chooser calls the themes that a world can name in its manifest. */
const NAMES: Readonly<Record<WorldTheme, string>> = {
  space: 'Space',
  heights: 'Sky and mountains',
  ice: 'Ice and snow',
  woods: 'Woods and gardens',
  open: 'Open country',
  cities: 'Cities and ruins',
  deserts: 'Deserts',
  shore: 'Sea and shore',
  underwater: 'Under water',
  fire: 'Fire and dark',
};

export interface WorldGroup {
  readonly id: WorldTheme | 'all' | 'other';
  readonly name: string;
  readonly worlds: readonly StageInfo[];
}

/** All worlds, and then the worlds of each theme, in the order they came in. A theme without worlds is left out; worlds that name none come last. */
export function groupsOf(worlds: readonly StageInfo[]): WorldGroup[] {
  const of = (id: WorldGroup['id']): StageInfo[] => worlds.filter((w) => (w.manifest?.theme ?? 'other') === id);
  const themes: WorldGroup[] = [...WORLD_THEMES.map((id) => ({ id, name: NAMES[id], worlds: of(id) })), { id: 'other', name: 'Other worlds', worlds: of('other') }];
  return [{ id: 'all', name: 'All', worlds }, ...themes.filter((t) => t.worlds.length > 0)];
}

/** One of the worlds by chance, never the one that is in focus already; undefined when there is no other. */
export function anyOther(worlds: readonly StageInfo[], focusId: string, chance = Math.random()): StageInfo | undefined {
  const others = worlds.filter((w) => w.available && w.id !== focusId);
  return others[Math.min(others.length - 1, Math.floor(chance * others.length))];
}
