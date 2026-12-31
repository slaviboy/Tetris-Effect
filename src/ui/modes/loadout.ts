import { ABILITY_SLOTS, type AbilityId } from '../../game/mods/abilities';

export interface Loadout {
  readonly ids: readonly AbilityId[];
  /** The place that the next one takes when all are full: they take turns. */
  readonly turn: number;
}

/** Puts a power-up in or, if it is in already, out. As a rule one always stays. */
export function pickAbility({ ids, turn }: Loadout, id: AbilityId, least = 1): Loadout {
  if (ids.includes(id)) return ids.length > least ? { ids: ids.filter((x) => x !== id), turn: 0 } : { ids, turn };
  if (ids.length < ABILITY_SLOTS) return { ids: [...ids, id], turn };
  return { ids: ids.map((x, i) => (i === turn % ABILITY_SLOTS ? id : x)), turn: (turn + 1) % ABILITY_SLOTS };
}

/** The power-ups with another one in this place, or with none there: then the ones behind it move up. */
export function withPower(ids: readonly AbilityId[], place: number, id: AbilityId | null): readonly AbilityId[] {
  if (id === null) return ids.filter((_, i) => i !== place);
  return place < ids.length ? ids.map((x, i) => (i === place ? id : x)) : [...ids, id];
}
