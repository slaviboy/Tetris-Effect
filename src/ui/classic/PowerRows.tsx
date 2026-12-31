import type { ReactNode } from 'react';
import { ABILITIES, ABILITY_IDS, ABILITY_SLOTS, type AbilityId } from '../../game/mods/abilities';
import { ABILITY_INFO } from '../../game/mods/catalog';
import { ChoiceRow } from '../components/controls';
import { withPower } from '../modes/loadout';

const NONE = 'none';
const LABELS = ['First power-up', 'Second power-up', 'Third power-up'] as const;

/** Up to three power-ups in the classic menus: a row for each. `least` of them always stay in. */
export function PowerRows(props: { ids: readonly AbilityId[]; least: 0 | 1; onChange: (ids: readonly AbilityId[]) => void }): ReactNode {
  const { ids, least } = props;
  // One more row than there are, to put another one in.
  const rows = LABELS.slice(0, Math.min(ABILITY_SLOTS, ids.length + 1));
  return rows.map((label, i) => {
    const now = ids[i];
    const free = ABILITY_IDS.filter((id) => id === now || !ids.includes(id)).map((id) => ({ value: id as string, label: ABILITY_INFO[id].name }));
    return (
      <ChoiceRow
        key={label}
        label={label}
        description={now ? `${ABILITY_INFO[now].text} Takes ${ABILITIES[now].cost} of 100 energy; clears bring it back.` : 'Clears charge it. You set it off with a key of its own.'}
        value={now ?? NONE}
        options={now && ids.length <= least ? free : [{ value: NONE, label: 'None' }, ...free]}
        onChange={(v) => props.onChange(withPower(ids, i, v === NONE ? null : (v as AbilityId)))}
        testId={`power-${i + 1}`}
      />
    );
  });
}
