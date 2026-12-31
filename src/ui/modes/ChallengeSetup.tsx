import { useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { dailyMode, randomMode } from '../../app/challenges';
import { chooseMode, dealAnother, modeNow } from '../../app/modes';
import { useProgress } from '../../app/progressStore';
import { goBack } from '../../app/stores';
import { readCode } from '../../game/modes/deal';
import type { ModeDefinition } from '../../game/modes/modes';
import { PLAIN_RECIPE, recipeConditions, recipeTagline, type Recipe } from '../../game/modes/recipe';
import { MOD_CATALOG } from '../../game/mods/catalog';
import { addDays, dayWords, today, weekOf } from '../../progress/days';
import { updateSection, useSettings } from '../../settings/store';
import { getStage } from '../../stages/registry';
import { SegmentRow } from '../components/controls';
import { useConfirmBackLabels } from '../hints';
import { Icon, toneOf, useRested } from '../menus/cards';
import { KeyCap } from '../menus/MenuScreen';
import { usePicture } from '../menus/WorldBackdrop';
import { hoverFocus } from '../navigation/hoverFocus';
import { leaveFieldWithArrows } from '../navigation/leaveField';
import { useNavScope } from '../navigation/useNavScope';
import { Emblem, ModSign } from './Emblem';
import { ModeFacts, useBests } from './Facts';
import { DIFFICULTY } from './modeFacts';
import { ModeShow } from './ModeShow';

/** So long a day or a code has to stand before its game begins to play itself. */
const SHOW_MS = 260;
/** Weeks in the calendar; what lies in them can still be played. */
const WEEKS = 5;

/** What a challenge is made of: every modifier with what it does, and the rest in a line. */
function Parts(props: { recipe: Recipe }): ReactNode {
  const { recipe } = props;
  const rest = recipeConditions(recipe);
  return (
    <>
      <ul className="challenge-parts" data-testid="challenge-parts">
        {recipe.mods.map(({ id }) => {
          const info = MOD_CATALOG.find((m) => m.id === id);
          return (
            <li key={id}>
              <ModSign id={id} />
              <strong>{info?.name}</strong>
              <span>{info?.text}</span>
            </li>
          );
        })}
      </ul>
      {rest ? <p className="cards-text">{rest}</p> : null}
    </>
  );
}

/** The last weeks as a well seven blocks wide: a day that was played is a block, a week without gaps is a line. */
function Calendar(props: { chosen: string; onDay: (day: string) => void }): ReactNode {
  const days = useProgress((s) => s.progress.days);
  const now = today();
  const weeks = Array.from({ length: WEEKS }, (_, i) => weekOf(addDays(now, (i - WEEKS + 1) * 7)));
  return (
    <div className="calendar">
      <div className="calendar-well" role="group" aria-label="The last five weeks" data-testid="calendar">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, i) => (
          <span key={i} className="calendar-weekday" aria-hidden>
            {letter}
          </span>
        ))}
        {weeks.map((week) => {
          const line = week.every((d) => days[d]);
          return week.map((day) => {
            const played = days[day];
            const state = played ? (played.won ? ' is-won' : ' is-played') : day > now ? ' is-ahead' : '';
            return (
              <button
                key={day}
                type="button"
                className={`calendar-day${state}${line ? ' is-line' : ''}${day === now ? ' is-today' : ''}`}
                disabled={day > now}
                data-focusable={day > now ? undefined : ''}
                data-nav-current={day === props.chosen ? '' : undefined}
                data-testid={`day-${day}`}
                aria-pressed={day === props.chosen}
                aria-label={`${dayWords(day, true)}${played ? (played.won ? ', goal reached' : ', played') : ''}`}
                onMouseEnter={hoverFocus}
                onClick={() => props.onDay(day)}
              >
                {Number(day.slice(8))}
              </button>
            );
          });
        })}
      </div>
      <p className="calendar-note">
        A day you play sets its block, and a bright one if you reach the goal. A week without gaps is a line. Days you missed can still be played.
      </p>
    </div>
  );
}

/** A code that somebody passed on, or the one of this challenge to pass on. */
export function CodeField(props: { code: string; onCode: (code: string) => void }): ReactNode {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="segment-row code-row">
      <span className="segment-label">Code</span>
      <input
        className="code-field"
        data-focusable
        data-testid="challenge-code"
        aria-label="Code of the challenge"
        value={text ?? props.code}
        maxLength={9}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const code = readCode(e.target.value);
          setText(code ? null : e.target.value.toUpperCase());
          if (code) props.onCode(code);
        }}
        onBlur={() => setText(null)}
        onKeyDown={leaveFieldWithArrows}
      />
      <span className="segment-desc">Whoever types it gets the same challenge and the same pieces.</span>
    </label>
  );
}

export const HOW_HARD = [{ value: '0', label: 'Any' }, ...DIFFICULTY.map((label, i) => ({ value: String(i + 1), label }))] as { value: '0' | '1' | '2' | '3' | '4' | '5'; label: string }[];

/** The page of a challenge that was dealt: what is in it, and which one to play: another day, or another code. */
export function ChallengeSetup(props: { modeId: 'daily' | 'random'; onStart: () => void }): ReactNode {
  const { modeId } = props;
  const mode = useSettings((s) => modeNow(s, modeId));
  const hard = useSettings((s) => s.setup.dealHard);
  const variantId = mode.defaultVariant;
  const recipe = mode.recipe ?? PLAIN_RECIPE;
  const world = getStage(shell.worldFor(mode));
  const bests = useBests();
  const shown = useRested(variantId, SHOW_MS);
  const { confirm, back } = useConfirmBackLabels();
  const leave = (): void => goBack();
  const ref = useNavScope<HTMLDivElement>({ onBack: leave });
  usePicture(world);
  const take = (next: ModeDefinition): void => chooseMode(next);

  return (
    <div className="cards-screen setup-screen challenge-screen" data-nav-scope ref={ref} data-testid="challenge-setup" style={toneOf(world)}>
      <div className="cards-scrim" aria-hidden />
      <section className="setup-panel">
        <div className="setup-about">
          <header className="setup-head">
            <Emblem mode={mode} />
            <h1 className="cards-name">{mode.name}</h1>
            <p className="setup-tagline" data-testid="challenge-line">
              {modeId === 'daily' ? `${dayWords(variantId, true)}: ${recipeTagline(recipe).toLowerCase()}` : recipeTagline(recipe)}
            </p>
          </header>
          <Parts recipe={recipe} />
          <ModeFacts mode={mode} variantId={variantId} bests={bests} place={world?.manifest?.name} />
        </div>
        <div className="setup-choices">
          {modeId === 'daily' ? (
            <Calendar chosen={variantId} onDay={(day) => take(dailyMode(day))} />
          ) : (
            <div className="setup-rows">
              <SegmentRow
                label="How hard"
                value={hard}
                options={HOW_HARD}
                onChange={(v) => {
                  updateSection('setup', { dealHard: v });
                  dealAnother();
                }}
                testId="challenge-hard"
              />
              <CodeField code={variantId} onCode={(code) => take(randomMode(code))} />
            </div>
          )}
        </div>
      </section>
      <div className="cards-actions setup-actions">
        <button type="button" className="cards-button is-main" data-focusable data-autofocus data-testid="setup-start" onMouseEnter={hoverFocus} onClick={props.onStart}>
          <KeyCap label={confirm} />
          Start
        </button>
        {modeId === 'random' ? (
          <button type="button" className="cards-button" data-focusable data-testid="challenge-another" onMouseEnter={hoverFocus} onClick={() => dealAnother()}>
            <Icon name="shuffle" />
            Deal another
          </button>
        ) : null}
        <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="setup-back" onMouseEnter={hoverFocus} onClick={leave}>
          <KeyCap label={back} />
          Back
        </button>
      </div>
      <div className="mode-stage">
        <ModeShow modeId={modeId} variantId={shown} />
      </div>
    </div>
  );
}
