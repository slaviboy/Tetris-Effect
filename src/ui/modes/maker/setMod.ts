import type { Recipe } from '../../../game/modes/recipe';
import type { ModId } from '../../../game/mods/config';

/** The same modifiers with this one at a certain strength, or without it (null). */
export function setMod(mods: Recipe['mods'], id: ModId, strength: number | null): Recipe['mods'] {
  if (strength === null) return mods.filter((m) => m.id !== id);
  return mods.some((m) => m.id === id) ? mods.map((m) => (m.id === id ? { id, strength } : m)) : [...mods, { id, strength }];
}
