import type { ReactNode } from 'react';
import { updateSection, useSettings } from '../../settings/store';
import { AbilityGrid } from './AbilityGrid';

/** The three power-ups that go along, out of all there are. They are the same in every mode. */
export function LoadoutPicker(): ReactNode {
  const ids = useSettings((s) => s.setup.loadout);
  return <AbilityGrid ids={ids} least={1} label="Power-ups that go along" onChange={(next) => updateSection('setup', { loadout: [...next] })} />;
}
