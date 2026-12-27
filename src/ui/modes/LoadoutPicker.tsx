import { useState, type ReactNode } from 'react';
import { ABILITIES, ABILITY_IDS, type AbilityId } from '../../game/mods/abilities';
import { ABILITY_INFO } from '../../game/mods/catalog';
import { updateSection, useSettings } from '../../settings/store';
import { AbilityIcon } from '../components/AbilityIcon';
import { useAbilityKeys } from '../hints';
import { KeyCap } from '../menus/MenuScreen';
import { hoverFocus } from '../navigation/hoverFocus';
import { pickAbility } from './loadout';

/** The three power-ups that go along, out of all there are. They are the same in every mode. */
export function LoadoutPicker(): ReactNode {
  const ids = useSettings((s) => s.setup.loadout);
  const keys = useAbilityKeys();
  const [turn, setTurn] = useState(0);
  const [shown, setShown] = useState<AbilityId>(ids[0] ?? 'slow');
  const pick = (id: AbilityId): void => {
    const next = pickAbility({ ids, turn }, id);
    setTurn(next.turn);
    if (next.ids !== ids) updateSection('setup', { loadout: [...next.ids] });
  };
  return (
    <div className="loadout" role="group" aria-label="Power-ups that go along" data-testid="loadout">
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
