import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { shell } from '../../../app/GameShell';
import { changeOwn, chosenOwn, dropOwn, isBlank, ownDefinition } from '../../../app/ownModes';
import { goBack, toast } from '../../../app/stores';
import { highScoreKey } from '../../../game/modes/modes';
import { recipeName, type Recipe } from '../../../game/modes/recipe';
import type { OwnMode } from '../../../settings/schema';
import { useSettings } from '../../../settings/store';
import { getStage } from '../../../stages/registry';
import { useConfirmBackLabels, useTabLabels } from '../../hints';
import { Icon, toneOf, useRested, useTabInView } from '../../menus/cards';
import { KeyCap } from '../../menus/MenuScreen';
import { usePicture } from '../../menus/WorldBackdrop';
import { hoverFocus } from '../../navigation/hoverFocus';
import { leaveFieldWithArrows } from '../../navigation/leaveField';
import { useNavScope } from '../../navigation/useNavScope';
import { Emblem } from '../Emblem';
import { areRead, ModeFacts, useBests } from '../Facts';
import { ModeShow } from '../ModeShow';
import { Happenings, Looks, PowerUps, SpeedAndGoal, WellAndPieces } from './panels';

const TABS = [
  { id: 'mods', name: 'What happens' },
  { id: 'well', name: 'Well and pieces' },
  { id: 'speed', name: 'Speed and goal' },
  { id: 'power', name: 'Power-ups' },
  { id: 'look', name: 'World and look' },
] as const;

type TabId = (typeof TABS)[number]['id'];

/** So long a choice has to stand before the mode begins to play itself anew. */
const REPLAY_MS = 260;

/** The page that was open last, for whoever comes back from choosing a world. */
let last: { readonly own: string; readonly tab: TabId } = { own: '', tab: 'mods' };

/** The page where the player puts a mode of their own together. Every choice is saved at once, and the mode plays itself beside it. */
export function ModeMaker(props: { onStart: () => void }): ReactNode {
  const own = useSettings(chosenOwn);
  return own ? <Maker key={own.id} own={own} onStart={props.onStart} /> : null;
}

/** The name, in a field that grows with it to more lines. While there is none, the one it goes by stands there. */
function NameField(props: { value: string; standing: string; onChange: (name: string) => void }): ReactNode {
  return (
    <span className="cards-name maker-name" data-text={props.value || props.standing}>
      <textarea
        data-focusable
        data-testid="maker-name"
        aria-label="Name of the mode"
        maxLength={40}
        rows={1}
        value={props.value}
        placeholder={props.standing}
        onChange={(e) => props.onChange(e.target.value.replace(/\s+/g, ' '))}
        onKeyDown={leaveFieldWithArrows}
        spellCheck={false}
      />
    </span>
  );
}

function Maker(props: { own: OwnMode; onStart: () => void }): ReactNode {
  const { own } = props;
  const { recipe } = own;
  const mode = ownDefinition(own);
  const variantId = mode.defaultVariant;
  const world = getStage(shell.worldFor(mode));
  const bests = useBests();
  const [tabId, setTabId] = useState<TabId>(last.own === own.id ? last.tab : 'mods');
  const [asking, setAsking] = useState(false);
  const { confirm, back } = useConfirmBackLabels();
  const keys = useTabLabels();
  const shown = useRested(variantId, REPLAY_MS);
  usePicture(world);

  const change = (part: Partial<Recipe>): void => changeOwn(own.id, { recipe: part });
  const leave = (): void => {
    // A new mode in which nothing was chosen or played is not worth keeping.
    if (isBlank(own) && areRead(bests) && !bests.has(highScoreKey(mode.id, variantId))) dropOwn(own.id);
    goBack();
  };
  const remove = (): void => {
    if (!asking) {
      setAsking(true);
      return;
    }
    goBack();
    void shell.deleteOwnMode(own.id);
    toast(`Deleted ${mode.name}`);
  };
  useEffect(() => {
    last = { own: own.id, tab: tabId };
  }, [own.id, tabId]);
  const turn = (by: number): void => setTabId((TABS[(TABS.findIndex((t) => t.id === tabId) + by + TABS.length) % TABS.length] ?? TABS[0]).id);
  const ref = useNavScope<HTMLDivElement>({ onBack: leave, onTab: turn });
  useTabInView(ref, tabId);
  // Another page begins with its first choice. What was in focus went with the page before.
  useLayoutEffect(() => {
    const body = ref.current?.querySelector('.maker-body');
    const first = body?.querySelector<HTMLElement>('[data-autofocus]') ?? body?.querySelector<HTMLElement>('[data-focusable]');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'nearest' });
  }, [tabId, ref]);
  const count = { mods: recipe.mods.length, power: recipe.abilities.length } as Readonly<Partial<Record<TabId, number>>>;

  return (
    <div className="cards-screen setup-screen maker-screen" data-nav-scope ref={ref} data-testid="mode-maker" style={toneOf(world)}>
      <div className="cards-scrim" aria-hidden />
      <section className="setup-panel">
        <div className="setup-about">
          <header className="setup-head">
            <Emblem mode={mode} />
            <NameField value={own.name} standing={recipeName(recipe)} onChange={(name) => changeOwn(own.id, { name })} />
            <div className="maker-line">
              <p className="setup-tagline">{mode.tagline}</p>
              <ModeFacts mode={mode} variantId={variantId} bests={bests} />
            </div>
          </header>
        </div>
        <div className="setup-choices">
          <nav className="cards-themes" aria-label="What to choose">
            <KeyCap label={keys.prev} />
            <div className="cards-tabs" role="tablist">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" className="cards-tab" aria-selected={t.id === tabId} data-testid={`maker-tab-${t.id}`} onClick={() => setTabId(t.id)}>
                  {t.name}
                  <span className="cards-tab-count">{count[t.id] || null}</span>
                </button>
              ))}
            </div>
            <KeyCap label={keys.next} />
          </nav>
          {tabId === 'mods' ? <Happenings recipe={recipe} change={change} /> : null}
          {tabId === 'well' ? <WellAndPieces recipe={recipe} change={change} /> : null}
          {tabId === 'speed' ? <SpeedAndGoal recipe={recipe} change={change} /> : null}
          {tabId === 'power' ? <PowerUps recipe={recipe} change={change} /> : null}
          {tabId === 'look' ? <Looks own={own} mode={mode} /> : null}
        </div>
      </section>
      <div className="cards-actions setup-actions">
        <button type="button" className="cards-button is-main" data-focusable data-testid="maker-play" onMouseEnter={hoverFocus} onClick={props.onStart}>
          <Icon name="play" />
          Play
        </button>
        <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="maker-back" onMouseEnter={hoverFocus} onClick={leave}>
          <KeyCap label={back} />
          Back
        </button>
        <button type="button" className="cards-button is-quiet" data-focusable data-nav-exit data-testid="maker-delete" onMouseEnter={hoverFocus} onBlur={() => setAsking(false)} onClick={remove}>
          {asking ? (
            <>
              <KeyCap label={confirm} />
              Press again: it goes with its scores
            </>
          ) : (
            'Delete'
          )}
        </button>
      </div>
      <div className="mode-stage">
        <ModeShow modeId={mode.id} variantId={shown} />
      </div>
    </div>
  );
}
