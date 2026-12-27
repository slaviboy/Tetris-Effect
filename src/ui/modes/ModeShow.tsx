import { useMemo, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { practiceRules } from '../../app/gameRules';
import { buildModeRules, getMode, type ModeId } from '../../game/modes/modes';
import { useSettings } from '../../settings/store';
import { getStage } from '../../stages/registry';
import { ModePreview } from '../preview/ModePreview';
import { demoOf } from '../preview/scripts';

/** A mode that plays itself with the settings it has now, in the light of its world. */
export function ModeShow(props: { modeId: ModeId; variantId: string }): ReactNode {
  const { modeId, variantId } = props;
  const practice = useSettings((s) => (modeId === 'practice' ? s.practice : null));
  const rules = useMemo(() => buildModeRules(modeId, variantId, practice ? practiceRules(practice) : {}), [modeId, variantId, practice]);
  const accent = getStage(shell.worldFor(modeId))?.manifest?.palette.accent ?? '#6e8bff';
  return <ModePreview rules={rules} script={demoOf(modeId)} accent={accent} label={`${getMode(modeId).name} playing itself`} />;
}
