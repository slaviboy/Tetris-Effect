import { useMemo, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { dailyMode, randomMode } from '../../app/challenges';
import { chooseMode, dealAnother, modeNow } from '../../app/modes';
import { useProgress } from '../../app/progressStore';
import { goBack } from '../../app/stores';
import { changeVariant, cleanVariantId, getChoices, getMode, getVariant, highScoreKey, usesPower, type ModeDefinition, type ModeId } from '../../game/modes/modes';
import { PLAIN_RECIPE, recipeConditions, recipeTagline } from '../../game/modes/recipe';
import { MOD_CATALOG } from '../../game/mods/catalog';
import { addDays, dayWords, today } from '../../progress/days';
import { updateSection, useSettings } from '../../settings/store';
import { getStage } from '../../stages/registry';
import { Button, ChoiceRow } from '../components/controls';
import { formatDate } from '../format';
import { useConfirmBackLabels, useTouch } from '../hints';
import { ControlHints, MenuScreen } from '../menus/MenuScreen';
import { PracticeOptions } from '../menus/PracticeOptions';
import { CodeField, HOW_HARD } from '../modes/ChallengeSetup';
import { useBests } from '../modes/Facts';
import { resultText } from '../modes/modeFacts';
import { WorldRow } from '../modes/ModeSetup';
import { PLAY_LIST } from '../modes/sections';
import { ClassicMaker } from './Maker';
import { PowerRows } from './PowerRows';

function Best(props: { mode: ModeDefinition; variantId: string }): ReactNode {
  const { mode, variantId } = props;
  const best = useBests().get(highScoreKey(mode.id, variantId));
  if (best) {
    return (
      <p className="setup-best">
        Best: <strong>{resultText(mode, best)}</strong> on {formatDate(best.date)}
      </p>
    );
  }
  return mode.metric === 'none' ? null : <p className="setup-best">No record yet — this run sets it.</p>;
}

/** The page before a game: its title, the rows, and Start under them. Under fingers Start stands beside the way back. */
function SetupScreen(props: { mode: ModeDefinition; subtitle: string; onStart: () => void; more?: ReactNode; children: ReactNode; testId: string }): ReactNode {
  const { mode } = props;
  const { confirm, back } = useConfirmBackLabels();
  const touch = useTouch();
  const start = (
    <>
      <Button tone="primary" onClick={props.onStart} autoFocus testId="setup-start">
        Start
      </Button>
      {props.more}
    </>
  );
  return (
    <MenuScreen
      title={mode.name}
      subtitle={props.subtitle}
      className="classic classic-setup"
      onBack={() => goBack()}
      testId={props.testId}
      picture={getStage(shell.worldFor(mode))}
      action={start}
      footer={
        <ControlHints
          hints={[
            { keys: confirm, label: 'Select' },
            { keys: back, label: 'Back' },
          ]}
        />
      }
    >
      <div className="setup-rows">{props.children}</div>
      {touch ? null : <div className="setup-actions">{start}</div>}
    </MenuScreen>
  );
}

function ModePage(props: { modeId: ModeId; onStart: () => void }): ReactNode {
  const mode = getMode(props.modeId);
  const setup = useSettings((s) => s.setup);
  const variantId = cleanVariantId(mode, setup.variants[mode.id]);
  const variant = getVariant(mode, variantId);
  const choices = getChoices(mode, variantId);
  // Blocks of another shape are new to everyone, so these two are explained although they are on the list.
  const known = PLAY_LIST.includes(mode.id) && !mode.baseRules.grid;
  const set = (change: Parameters<typeof changeVariant>[2]): void => updateSection('setup', { variants: { ...setup.variants, [mode.id]: changeVariant(mode, variantId, change) } });
  return (
    <SetupScreen mode={mode} subtitle={mode.tagline} onStart={props.onStart} testId="mode-setup">
      {known ? null : <p className="setup-desc">{[mode.description, ...mode.tips].join(' ')}</p>}
      {mode.stageSelectable ? <WorldRow mode={mode} /> : null}
      {mode.id === 'practice' ? <PracticeOptions /> : null}
      {mode.variants.length > 1 ? (
        <ChoiceRow
          label="Rules"
          description={variant.description}
          value={variant.id}
          options={mode.variants.map((v) => ({ value: v.id, label: v.label }))}
          onChange={(v) => set({ variant: v })}
          testId="setup-variant"
        />
      ) : known && mode.id !== 'practice' ? (
        <p className="setup-desc">{mode.description}</p>
      ) : null}
      {mode.options.map((o) => (
        <ChoiceRow
          key={o.id}
          label={o.label}
          description={o.hint}
          value={choices.get(o)?.id ?? o.standard}
          options={o.choices.map((c) => ({ value: c.id, label: c.label }))}
          onChange={(choice) => set({ option: o.id, choice })}
          testId={`setup-${o.id}`}
        />
      ))}
      {usesPower(mode.id, variantId) ? <PowerRows ids={setup.loadout} least={1} onChange={(ids) => updateSection('setup', { loadout: [...ids] })} /> : null}
      <Best mode={mode} variantId={variantId} />
    </SetupScreen>
  );
}

/** What is in a challenge that was dealt: every modifier with what it does, and the rest in a line. */
function Parts(props: { mode: ModeDefinition }): ReactNode {
  const recipe = props.mode.recipe ?? PLAIN_RECIPE;
  const rest = recipeConditions(recipe);
  const world = getStage(shell.worldFor(props.mode))?.manifest?.name;
  return (
    <div className="classic-parts" data-testid="challenge-parts">
      {recipe.mods.map(({ id }) => {
        const info = MOD_CATALOG.find((m) => m.id === id);
        return (
          <p key={id} className="setup-desc">
            <strong>{info?.name}.</strong> {info?.text}
          </p>
        );
      })}
      {rest || world ? (
        <p className="setup-desc">
          {rest} {world ? `It is played in ${world}.` : null}
        </p>
      ) : null}
    </div>
  );
}

/** Days that can be gone back to. */
const DAYS = 35;

/** The day of a challenge: today, or one of the last weeks. */
function DayRow(props: { day: string }): ReactNode {
  const played = useProgress((s) => s.progress.days);
  const now = today();
  const options = useMemo(
    () =>
      Array.from({ length: DAYS }, (_, i) => addDays(now, i - DAYS + 1)).map((day) => {
        const run = played[day];
        const name = day === now ? 'Today' : dayWords(day);
        return { value: day, label: run ? `${name}, ${run.won ? 'goal reached' : 'played'}` : name };
      }),
    [now, played],
  );
  return <ChoiceRow label="Day" description="Days you missed can still be played." value={props.day} options={options} onChange={(day) => chooseMode(dailyMode(day))} testId="challenge-day" />;
}

function ChallengePage(props: { modeId: 'daily' | 'random'; onStart: () => void }): ReactNode {
  const { modeId } = props;
  const mode = useSettings((s) => modeNow(s, modeId));
  const hard = useSettings((s) => s.setup.dealHard);
  const line = recipeTagline(mode.recipe ?? PLAIN_RECIPE);
  const variantId = mode.defaultVariant;
  return (
    <SetupScreen
      mode={mode}
      subtitle={modeId === 'daily' ? `${dayWords(variantId, true)}: ${line.toLowerCase()}` : line}
      onStart={props.onStart}
      more={
        modeId === 'random' ? (
          <Button onClick={() => dealAnother()} testId="challenge-another">
            Deal another
          </Button>
        ) : null
      }
      testId="challenge-setup"
    >
      <Parts mode={mode} />
      {modeId === 'daily' ? (
        <DayRow day={variantId} />
      ) : (
        <>
          <ChoiceRow
            label="How hard"
            value={hard}
            options={HOW_HARD}
            onChange={(v) => {
              updateSection('setup', { dealHard: v });
              dealAnother();
            }}
            testId="challenge-hard"
          />
          <CodeField code={variantId} onCode={(code) => chooseMode(randomMode(code))} />
        </>
      )}
      <Best mode={mode} variantId={variantId} />
    </SetupScreen>
  );
}

/** The page before a game in the classic menus: each kind of mode has other things to set. */
export function ClassicSetup(props: { modeId: ModeId; onStart: () => void }): ReactNode {
  const { modeId, onStart } = props;
  if (modeId === 'custom') return <ClassicMaker onStart={onStart} />;
  if (modeId === 'daily' || modeId === 'random') return <ChallengePage key={modeId} modeId={modeId} onStart={onStart} />;
  return <ModePage modeId={modeId} onStart={onStart} />;
}
