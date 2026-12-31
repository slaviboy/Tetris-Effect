import { chooseMode, modeNow } from '../../app/modes';
import { navigate } from '../../app/stores';
import type { ModeId } from '../../game/modes/modes';
import { getSettings, updateSection } from '../../settings/store';
import { PLAY_LIST } from '../modes/sections';
import { forgetFocus } from '../navigation/useNavScope';

/** From the progress to a mode: to where it is chosen, or to where Voyage begins. */
export function goTo(mode: ModeId | undefined): void {
  if (mode === 'voyage') return navigate('voyage');
  if (mode === 'custom' && getSettings().creator.modes.length === 0) updateSection('setup', { lastMode: 'custom' });
  else if (mode) chooseMode(modeNow(getSettings(), mode));
  forgetFocus('mode-select', 'more-modes');
  const behind = mode !== undefined && !PLAY_LIST.includes(mode) && getSettings().interface.menuStyle === 'classic';
  navigate(behind ? 'moreModes' : 'modes');
}
