import type { ReactNode } from 'react';
import { useSettings } from '../../settings/store';
import { WorldList } from './StageSelect';
import { WorldCards } from './WorldCards';

/** Choosing a world: picture cards by theme, or one world below the other (Settings, Interface). */
export function WorldChooser(): ReactNode {
  return useSettings((s) => s.interface.worldChooser) === 'list' ? <WorldList /> : <WorldCards />;
}
