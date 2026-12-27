import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { dailyMode } from '../../app/challenges';
import { dealAnother, modeNow } from '../../app/modes';
import { findOwn, ownDefinition } from '../../app/ownModes';
import { useProgress } from '../../app/progressStore';
import { goBack } from '../../app/stores';
import { IDEAS, surprise, type Idea } from '../../game/modes/ideas';
import { cleanVariantId, highScoreKey, isMade, modesIn, MODE_CATEGORIES, type ModeDefinition } from '../../game/modes/modes';
import type { Recipe } from '../../game/modes/recipe';
import { MODES_TO_SEE, modesSeen } from '../../progress/achievements';
import { today } from '../../progress/days';
import { getSettings, useSettings } from '../../settings/store';
import type { OwnMode } from '../../settings/schema';
import { getStage } from '../../stages/registry';
import type { HighScoreEntry } from '../../storage/repositories';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { bring, Icon, REST_MS, toneOf, useOverflow, useRested, useTabInView } from '../menus/cards';
import { KeyCap } from '../menus/MenuScreen';
import { StageArt } from '../menus/StageSelect';
import { usePicture } from '../menus/WorldBackdrop';
import { hoverFocus, restFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { Emblem } from './Emblem';
import { ModeFacts, useBests } from './Facts';
import { resultText } from './modeFacts';
import { IdeaShow, ModeShow } from './ModeShow';

/** So long the player has to stay with a mode before it begins to play itself. */
const SHOW_MS = 170;

/** A card: a mode, or the place where the player makes one (null). */
interface Entry {
  /** The id of a listed mode, "own-<id>" for one of the player's, "new" for the one there is not yet. */
  readonly key: string;
  readonly mode: ModeDefinition | null;
}

interface Section {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly entries: readonly Entry[];
}

const NEW: Entry = { key: 'new', mode: null };

/** The modes under their categories. Voyage has a place of its own in the main menu. */
const LISTED: readonly Section[] = MODE_CATEGORIES.map((c) => ({
  ...c,
  entries: modesIn(c.id)
    .filter((m) => m.id !== 'voyage')
    .map((mode) => ({ key: mode.id, mode })),
}));

const ownKey = (id: string): string => `own-${id}`;

/** The challenge of the day or a random one: what is in it says the line under its name. */
const isDealt = (mode: ModeDefinition): boolean => mode.id === 'daily' || mode.id === 'random';

function sectionsWith(own: readonly OwnMode[], random: ModeDefinition): readonly Section[] {
  const mine = [...own].reverse().map((m) => ({ key: ownKey(m.id), mode: ownDefinition(m) }));
  const daily = dailyMode(today());
  return [{ id: 'today', name: 'Today', text: 'One challenge for the whole day, and as many others as you like', entries: [{ key: daily.id, mode: daily }, { key: random.id, mode: random }] }, ...LISTED, { id: 'mine', name: 'My modes', text: 'Put together by you', entries: [NEW, ...mine] }];
}

/** Where the player was last: with the mode that was played or set up. */
function lastKey(): string {
  const s = getSettings();
  const { lastMode, variants } = s.setup;
  if (lastMode === 'custom') {
    const own = findOwn(s, variants.custom ?? '');
    return own ? ownKey(own.id) : NEW.key;
  }
  return isMade(lastMode) || LISTED.some((c) => c.entries.some((e) => e.key === lastMode)) ? lastMode : 'marathon';
}

function Tile(props: { entry: Entry; best: HighScoreEntry | undefined; current: boolean; onLook: () => void; onPick: () => void }): ReactNode {
  const { mode, key } = props.entry;
  const world = mode ? getStage(shell.worldFor(mode)) : undefined;
  return (
    <button
      type="button"
      className={`world-tile mode-tile${mode ? '' : ' is-new'}${props.current ? ' is-current' : ''}`}
      style={toneOf(world)}
      data-focusable
      data-nav-current={props.current ? '' : undefined}
      data-testid={`mode-${key}`}
      onFocus={props.onLook}
      onPointerMove={restFocus}
      onClick={props.onPick}
    >
      {mode ? (
        <>
          <StageArt info={world} />
          <Emblem mode={mode} />
        </>
      ) : (
        <Emblem mode={{ id: 'custom' }} />
      )}
      <span className="world-tile-line">
        <span className="world-tile-name">{mode ? mode.name : 'New mode'}</span>
        {mode && props.best ? (
          <span className="world-tile-score">
            <Icon name="star" />
            {resultText(mode, props.best)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** Beside the card for a new mode: what can be made, and mixtures to begin with. */
function Making(props: { ideas: readonly Idea[]; onIdea: (index: number) => void; onMake: (recipe?: Recipe) => void; onBack: () => void }): ReactNode {
  const { back } = useConfirmBackLabels();
  return (
    <div className="mode-hero-words" data-nav-aside>
      <div className="cards-about" data-testid="mode-details">
        <h2 className="cards-name">Make your own</h2>
        <p className="mode-hero-tagline">Mix what you like</p>
        <p className="cards-text">Choose what happens in it, the size of the well, the speed, the goal and the power-ups. It keeps its own high scores.</p>
        <div className="mode-ideas" role="group" aria-labelledby="mode-ideas">
          <p id="mode-ideas">Or begin with one of these</p>
          {props.ideas.map((idea, i) => (
            <button
              key={idea.name}
              type="button"
              className="mode-idea"
              data-focusable
              data-testid={`idea-${i}`}
              onFocus={() => props.onIdea(i)}
              onMouseEnter={hoverFocus}
              onClick={() => props.onMake(idea.recipe)}
            >
              {idea.name}
            </button>
          ))}
        </div>
      </div>
      <div className="cards-actions">
        <button type="button" className="cards-button is-main" data-focusable data-testid="modes-new" onMouseEnter={hoverFocus} onClick={() => props.onMake()}>
          New mode
        </button>
        <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="modes-back" onMouseEnter={hoverFocus} onClick={props.onBack}>
          <KeyCap label={back} />
          Back
        </button>
      </div>
    </div>
  );
}

/**
 * Every mode as a card under its category, and the one in focus beside them: it plays itself, with
 * what it is, how hard and how long it is, and the best run so far. A press on a card goes on to its
 * settings; Play begins at once with those of the last time. The last section holds what the player
 * made, and the card to make another one.
 */
export function ModeCards(props: { onPick: (mode: ModeDefinition) => void; onPlay: (mode: ModeDefinition) => void; onMake: (recipe?: Recipe) => void }): ReactNode {
  const { variants } = useSettings((s) => s.setup);
  const own = useSettings((s) => s.creator.modes);
  const random = useSettings((s) => modeNow(s, 'random'));
  const sections = useMemo(() => sectionsWith(own, random), [own, random]);
  const all = sections.flatMap((s) => s.entries);
  const [focusKey, setFocusKey] = useState(lastKey);
  const entry = all.find((e) => e.key === focusKey) ?? NEW;
  const { mode } = entry;
  const worldOf = (e: Entry): string => (e.mode ? shell.worldFor(e.mode) : shell.menuStageId());
  const variantOf = (m: ModeDefinition): string => (isMade(m.id) ? m.defaultVariant : cleanVariantId(m, variants[m.id]));
  const world = getStage(worldOf(entry));
  const bests = useBests();
  const seen = useProgress((s) => modesSeen(s.progress));
  const [ideas] = useState<readonly Idea[]>(() => [...IDEAS, surprise()]);
  const [idea, setIdea] = useState(0);
  const { confirm, back } = useConfirmBackLabels();
  const keys = useTabLabels();

  const look = (e: Entry): void => {
    if (e.key === entry.key) return;
    setFocusKey(e.key);
    shell.browse(worldOf(e));
  };
  const cancel = (): void => {
    shell.browse(shell.menuStageId(), true);
    goBack();
  };
  const another = (): void => {
    dealAnother();
    shell.browse(shell.worldFor(modeNow(getSettings(), 'random')));
  };
  const pick = (e: Entry): void => (e.mode ? props.onPick(e.mode) : props.onMake());
  usePicture(useRested(world, REST_MS));

  const shown = useRested(entry.key, SHOW_MS);
  const showing = (all.find((e) => e.key === shown) ?? entry).mode;

  const grid = useRef<HTMLDivElement>(null);
  const long = useOverflow(grid, null);
  const at = sections.findIndex((s) => s.entries.some((e) => e.key === entry.key));
  const open = (section: number): void => {
    const next = sections[(section + sections.length) % sections.length];
    const heading = grid.current?.querySelector<HTMLElement>(`[data-section="${next?.id}"]`);
    const card = grid.current?.querySelector<HTMLElement>(`[data-testid="mode-${next?.entries[0]?.key}"]`);
    if (!heading || !card) return;
    card.focus({ preventScroll: true });
    grid.current?.scrollTo({ top: heading.offsetTop - parseFloat(getComputedStyle(grid.current).paddingTop), behavior: 'auto' });
  };
  const ref = useNavScope<HTMLDivElement>({ onBack: cancel, onTab: (by) => open(at + by), autoFocus: false });
  useTabInView(ref, sections[at]?.id);
  // The mode of the last time is in the middle, ready to go on from there.
  useLayoutEffect(() => {
    const card = grid.current?.querySelector<HTMLElement>('[data-nav-current]');
    if (!card) return;
    bring(card, 'instant');
    card.focus({ preventScroll: true });
  }, []);

  return (
    <div className="cards-screen modes-screen" data-nav-scope ref={ref} data-testid="mode-select" style={toneOf(world)}>
      <div className="cards-scrim" aria-hidden />
      <header className="cards-head">
        <h1 className="cards-title">Choose a mode</h1>
        {seen > 0 ? (
          <span className="cards-played">
            {seen} of {MODES_TO_SEE} played
          </span>
        ) : null}
      </header>
      <nav className="cards-themes" aria-label="Kinds of modes">
        <KeyCap label={keys.prev} />
        <div className="cards-tabs">
          {sections.map((s, i) => (
            <button key={s.id} type="button" className="cards-tab" aria-current={i === at ? 'true' : undefined} data-testid={`category-${s.id}`} onClick={() => open(i)}>
              {s.name}
              <span className="cards-tab-count">{s.entries.filter((e) => e.mode).length || null}</span>
            </button>
          ))}
        </div>
        <KeyCap label={keys.next} />
      </nav>
      <div className="cards-list">
        <div className="cards-grid" ref={grid}>
          {sections.map((s) => (
            <section key={s.id} className="mode-section" aria-labelledby={`modes-${s.id}`} data-section={s.id}>
              <h2 id={`modes-${s.id}`}>
                {s.name}
                <span>{s.text}</span>
              </h2>
              {s.entries.map((e) => (
                <Tile
                  key={e.key}
                  entry={e}
                  best={e.mode ? bests.get(highScoreKey(e.mode.id, variantOf(e.mode))) : undefined}
                  current={e.key === entry.key}
                  onLook={() => look(e)}
                  onPick={() => pick(e)}
                />
              ))}
            </section>
          ))}
        </div>
        {long ? (
          <div className="cards-rail" aria-hidden>
            <i />
          </div>
        ) : null}
      </div>
      <section className={`cards-hero mode-hero${!mode ? ' is-making' : isDealt(mode) ? ' is-dealt' : ''}`} aria-label={mode ? mode.name : 'Make your own'}>
        {mode ? (
          <div className="mode-hero-words">
            <div key={entry.key} className="cards-about" data-testid="mode-details">
              <h2 className={`cards-name${mode.name.length > 18 ? ' is-long' : ''}`}>{mode.name}</h2>
              <p className={`mode-hero-tagline${isDealt(mode) ? ' is-kept' : ''}`}>{mode.tagline}</p>
              <p className="cards-text">{mode.description}</p>
              <ModeFacts mode={mode} variantId={variantOf(mode)} bests={bests} />
            </div>
            <div className="cards-actions" data-nav-aside>
              <button type="button" className="cards-button is-main" data-focusable data-testid="modes-play" onMouseEnter={hoverFocus} onClick={() => props.onPlay(mode)}>
                <Icon name="play" />
                Play
              </button>
              <button type="button" className="cards-button" data-focusable data-testid="modes-setup" onMouseEnter={hoverFocus} onClick={() => props.onPick(mode)}>
                <KeyCap label={confirm} />
                {mode.id === 'custom' ? 'Edit' : mode.id === 'daily' ? 'All days' : 'Set up'}
              </button>
              {mode.id === 'random' ? (
                <button type="button" className="cards-button" data-focusable data-testid="modes-another" onMouseEnter={hoverFocus} onClick={another}>
                  <Icon name="shuffle" />
                  Deal another
                </button>
              ) : null}
              <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="modes-back" onMouseEnter={hoverFocus} onClick={cancel}>
                <KeyCap label={back} />
                Back
              </button>
            </div>
          </div>
        ) : (
          <Making ideas={ideas} onIdea={setIdea} onMake={props.onMake} onBack={cancel} />
        )}
        <div className={`mode-stage${shown === entry.key ? '' : ' is-waiting'}`}>
          {showing ? <ModeShow modeId={showing.id} variantId={variantOf(showing)} /> : <IdeaShow mode={(ideas[idea] ?? IDEAS[0]).mode} accent={world?.manifest?.palette.accent} />}
        </div>
      </section>
    </div>
  );
}
