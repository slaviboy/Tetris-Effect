import { useState, type ReactNode } from 'react';
import { ABILITIES, ABILITY_IDS, type AbilityId } from '../../game/mods/abilities';
import { ABILITY_INFO } from '../../game/mods/catalog';
import { AbilityIcon } from '../components/AbilityIcon';
import { useAbilityKeys } from '../hints';
import { KeyCap } from '../menus/MenuScreen';
import { hoverFocus } from '../navigation/hoverFocus';
import { pickAbility } from './loadout';

/** All power-ups, to choose up to three from, and what the one in focus does. `least` of them always stay in. */
export function AbilityGrid(props: { ids: readonly AbilityId[]; least: 0 | 1; label: string; onChange: (ids: readonly AbilityId[]) => void }): ReactNode {
  const { ids } = props;
  const keys = useAbilityKeys();
  const [turn, setTurn] = useState(0);
  const [shown, setShown] = useState<AbilityId>(ids[0] ?? 'slow');
  const pick = (id: AbilityId): void => {
    const next = pickAbility({ ids, turn }, id, props.least);
    setTurn(next.turn);
    if (next.ids !== ids) props.onChange(next.ids);
  };
  return (
    <div className="loadout" role="group" aria-label={props.label} data-testid="loadout">
      <div className="loadout-grid">
        {ABILITY_IDS.map((id) => {
          const slot = ids.indexOf(id);
          const { name, short, text } = ABILITY_INFO[id];
          return (
            <button
              key={id}
              type="button"
              className={`loadout-item${slot >= 0 ? ' is-in' : ''}`}
              aria-pressed={slot >= 0}
              aria-label={`${name}: ${text}`}
              data-focusable
              data-testid={`loadout-${id}`}
              onFocus={() => setShown(id)}
              onMouseEnter={hoverFocus}
              onClick={() => pick(id)}
            >
              <AbilityIcon id={id} />
              <span>{short}</span>
              {slot >= 0 && keys[slot] ? <KeyCap label={keys[slot]} /> : null}
            </button>
          );
        })}
      </div>
      <p className="loadout-text">
        <strong>{ABILITY_INFO[shown].name}.</strong> {ABILITY_INFO[shown].text} Takes {ABILITIES[shown].cost} of 100 energy; clears bring it back.
      </p>
    </div>
  );
}
