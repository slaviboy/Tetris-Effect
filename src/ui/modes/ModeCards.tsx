import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { goBack } from '../../app/stores';
import { cleanVariantId, highScoreKey, modesIn, MODE_CATEGORIES, type ModeDefinition, type ModeId } from '../../game/modes/modes';
import { useSettings } from '../../settings/store';
import { getStage } from '../../stages/registry';
import type { HighScoreEntry } from '../../storage/repositories';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { bring, Icon, REST_MS, toneOf, useOverflow, useRested } from '../menus/cards';
import { KeyCap } from '../menus/MenuScreen';
import { StageArt } from '../menus/StageSelect';
import { usePicture } from '../menus/WorldBackdrop';
import { hoverFocus, restFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { Emblem } from './Emblem';
import { ModeFacts, useBests } from './Facts';
import { resultText } from './modeFacts';
import { ModeShow } from './ModeShow';

/** So long the player has to stay with a mode before it begins to play itself. */
const SHOW_MS = 170;

/** The modes under their categories. Voyage has a place of its own in the main menu. */
const SECTIONS = MODE_CATEGORIES.map((c) => ({ ...c, modes: modesIn(c.id).filter((m) => m.id !== 'voyage') }));
const ALL = SECTIONS.flatMap((s) => s.modes);

function Tile(props: { mode: ModeDefinition; best: HighScoreEntry | undefined; current: boolean; onLook: () => void; onPick: () => void }): ReactNode {
  const { mode, best, current } = props;
  const world = getStage(shell.worldFor(mode.id));
  return (
    <button
      type="button"
      className={`world-tile mode-tile${current ? ' is-current' : ''}`}
      style={toneOf(world)}
      data-focusable
      data-nav-current={current ? '' : undefined}
      data-testid={`mode-${mode.id}`}
      onFocus={props.onLook}
      onPointerMove={restFocus}
      onClick={props.onPick}
    >
      <StageArt info={world} />
      <Emblem mode={mode.id} />
      <span className="world-tile-line">
        <span className="world-tile-name">{mode.name}</span>
        {best ? (
          <span className="world-tile-score">
            <Icon name="star" />
            {resultText(mode, best)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/**
 * Every mode as a card under its category, and the one in focus beside them: it plays itself, with
 * what it is, how hard and how long it is, and the best run so far. A press on a card goes on to its
 * settings; Play begins at once with those of the last time.
 */
export function ModeCards(props: { onPick: (id: ModeId) => void; onPlay: (id: ModeId) => void }): ReactNode {
  const { lastMode, variants } = useSettings((s) => s.setup);
  const [focusId, setFocusId] = useState<ModeId>(() => (ALL.some((m) => m.id === lastMode) ? lastMode : 'marathon'));
  const mode = ALL.find((m) => m.id === focusId) as ModeDefinition;
  const world = getStage(shell.worldFor(focusId));
  const variantId = cleanVariantId(mode, variants[focusId]);
  const bests = useBests();
  const { confirm, back } = useConfirmBackLabels();
  const keys = useTabLabels();

  const look = (id: ModeId): void => {
    if (id === focusId) return;
    setFocusId(id);
    shell.browse(shell.worldFor(id));
  };
  const cancel = (): void => {
    shell.browse(shell.menuStageId(), true);
    goBack();
  };
  usePicture(useRested(world, REST_MS));

  const shown = useRested(focusId, SHOW_MS);
  const showing = ALL.find((m) => m.id === shown) as ModeDefinition;

  const grid = useRef<HTMLDivElement>(null);
  const long = useOverflow(grid, null);
  const at = SECTIONS.findIndex((s) => s.modes.includes(mode));
  const open = (section: number): void => {
    const next = SECTIONS[(section + SECTIONS.length) % SECTIONS.length];
    const heading = grid.current?.querySelector<HTMLElement>(`[data-section="${next?.id}"]`);
    const card = grid.current?.querySelector<HTMLElement>(`[data-testid="mode-${next?.modes[0]?.id}"]`);
    if (!heading || !card) return;
    card.focus({ preventScroll: true });
    grid.current?.scrollTo({ top: heading.offsetTop - parseFloat(getComputedStyle(grid.current).paddingTop), behavior: 'auto' });
  };
  const ref = useNavScope<HTMLDivElement>({ onBack: cancel, onTab: (by) => open(at + by), autoFocus: false });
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
      </header>
      <nav className="cards-themes" aria-label="Kinds of modes">
        <KeyCap label={keys.prev} />
        <div className="cards-tabs">
          {SECTIONS.map((s, i) => (
            <button key={s.id} type="button" className="cards-tab" aria-current={i === at ? 'true' : undefined} data-testid={`category-${s.id}`} onClick={() => open(i)}>
              {s.name}
              <span className="cards-tab-count">{s.modes.length}</span>
            </button>
          ))}
        </div>
        <KeyCap label={keys.next} />
      </nav>
      <div className="cards-list">
        <div className="cards-grid" ref={grid}>
          {SECTIONS.map((s) => (
            <section key={s.id} className="mode-section" aria-labelledby={`modes-${s.id}`} data-section={s.id}>
              <h2 id={`modes-${s.id}`}>
                {s.name}
                <span>{s.text}</span>
              </h2>
              {s.modes.map((m) => (
                <Tile
                  key={m.id}
                  mode={m}
                  best={bests.get(highScoreKey(m.id, cleanVariantId(m, variants[m.id])))}
                  current={m === mode}
                  onLook={() => look(m.id)}
                  onPick={() => props.onPick(m.id)}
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
      <section className="cards-hero mode-hero" aria-label={mode.name}>
        <div className="mode-hero-words">
          <div key={focusId} className="cards-about" data-testid="mode-details">
            <h2 className="cards-name">{mode.name}</h2>
            <p className="mode-hero-tagline">{mode.tagline}</p>
            <p className="cards-text">{mode.description}</p>
            <ModeFacts mode={mode} variantId={variantId} bests={bests} />
          </div>
          <div className="cards-actions" data-nav-aside>
            <button type="button" className="cards-button is-main" data-focusable data-testid="modes-play" onMouseEnter={hoverFocus} onClick={() => props.onPlay(focusId)}>
              <Icon name="play" />
              Play
            </button>
            <button type="button" className="cards-button" data-focusable data-testid="modes-setup" onMouseEnter={hoverFocus} onClick={() => props.onPick(focusId)}>
              <KeyCap label={confirm} />
              Set up
            </button>
            <button type="button" className="cards-button" data-focusable data-testid="modes-back" onMouseEnter={hoverFocus} onClick={cancel}>
              <KeyCap label={back} />
              Back
            </button>
          </div>
        </div>
        <div className={`mode-stage${shown === focusId ? '' : ' is-waiting'}`}>
          <ModeShow modeId={shown} variantId={cleanVariantId(showing, variants[shown])} />
        </div>
      </section>
    </div>
  );
}
