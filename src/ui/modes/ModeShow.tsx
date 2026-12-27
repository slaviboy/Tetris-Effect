import { useMemo, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { practiceRules } from '../../app/gameRules';
import { modeOf } from '../../app/modes';
import { buildModeRules, type ModeDefinition, type ModeId } from '../../game/modes/modes';
import { useSettings } from '../../settings/store';
import { getStage } from '../../stages/registry';
import { ModePreview } from '../preview/ModePreview';
import { demoOf } from '../preview/scripts';

const PLAIN_LIGHT = '#6e8bff';

/** A mode that plays itself with the settings it has now, in the light of its world. A mode's variant id says all there is to its rules. */
export function ModeShow(props: { modeId: ModeId; variantId: string }): ReactNode {
  const { modeId, variantId } = props;
  const practice = useSettings((s) => (modeId === 'practice' ? s.practice : null));
  const [rules, script] = useMemo(() => {
    const mode = modeOf(modeId, variantId);
    return [buildModeRules(mode, variantId, practice ? practiceRules(practice) : {}), demoOf(mode)] as const;
  }, [modeId, variantId, practice]);
  const mode = modeOf(modeId, variantId);
  const accent = getStage(shell.worldFor(mode))?.manifest?.palette.accent ?? PLAIN_LIGHT;
  return <ModePreview rules={rules} script={script} accent={accent} label={`${mode.name} playing itself`} />;
}

/** A mode that is not saved anywhere, playing itself. */
export function IdeaShow(props: { mode: ModeDefinition; accent?: string }): ReactNode {
  const { mode } = props;
  const [rules, script] = useMemo(() => [buildModeRules(mode, mode.defaultVariant), demoOf(mode)] as const, [mode]);
  return <ModePreview rules={rules} script={script} accent={props.accent ?? PLAIN_LIGHT} label={`${mode.name} playing itself`} />;
}
