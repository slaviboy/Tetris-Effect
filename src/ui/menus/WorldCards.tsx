import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useProgress } from '../../app/progressStore';
import { discoverStages, type StageInfo } from '../../stages/registry';
import type { StageProgress } from '../../storage/repositories';
import { formatScore } from '../format';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { hoverFocus, restFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { KeyCap } from './MenuScreen';
import { StageArt, orderedStages, useWorldChoice } from './StageSelect';
import { usePicture } from './WorldBackdrop';
import { Icon, REST_MS, bring, toneOf, useOverflow, useRested } from './cards';
import { anyOther, groupsOf, type WorldGroup } from './themes';

/** The tab the player used last: whoever chose a desert finds the deserts again. */
let lastTab: WorldGroup['id'] = 'all';

/** So many worlds stand in so many columns, larger than in the full grid; more of them fill it as it comes. */
const columnsFor = (worlds: number): number | undefined => (worlds <= 4 ? 2 : worlds <= 6 ? 3 : undefined);

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const nameOf = (info: StageInfo): string => info.manifest?.name ?? info.id;

function Tile(props: { info: StageInfo; record: StageProgress | undefined; chosen: boolean; current: boolean; onLook: () => void; onChoose: () => void }): ReactNode {
  const { info, record, current } = props;
  return (
    <button
      type="button"
      className={`world-tile${current ? ' is-current' : ''}${info.available ? '' : ' is-unavailable'}`}
      style={toneOf(info)}
      data-focusable
      data-nav-current={current ? '' : undefined}
      data-testid={`world-${info.id}`}
      aria-current={props.chosen ? 'true' : undefined}
      onFocus={props.onLook}
      onPointerMove={restFocus}
      onClick={props.onChoose}
    >
      <StageArt info={info} />
      {props.chosen ? <span className="world-tile-chosen">Chosen</span> : null}
      <span className="world-tile-line">
        <span className="world-tile-name">{nameOf(info)}</span>
        {record?.plays ? (
          <span className="world-tile-score">
            <Icon name="star" />
            {formatScore(record.bestScore)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** The world in focus: its name large over its picture, what the player has done there, and what can be done now. */
function About(props: { info: StageInfo; record: StageProgress | undefined }): ReactNode {
  const { info, record } = props;
  const m = info.manifest;
  return (
    <div className="cards-about" data-testid="world-details">
      <h2 className="cards-name">{nameOf(info)}</h2>
      {info.available ? <p className="cards-text">{m?.description}</p> : <p className="cards-text">This world could not be loaded: {info.errors[0] ?? 'its files are not valid'}</p>}
      <ul className="cards-facts">
        {record?.plays ? (
          <>
            <li className="is-best">
              <Icon name="star" />
              Best {formatScore(record.bestScore)}
            </li>
            <li>
              <Icon name="play" />
              {count(record.plays, 'game')}
            </li>
          </>
        ) : (
          <li>Not played yet</li>
        )}
        {m ? (
          <li>
            <Icon name="note" />
            {count(m.music.tracks.length, 'track')}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/**
 * Every world as a picture card, sorted into tabs by theme, and the one in focus large beside them.
 * A card is chosen with one press or click; the pointer only has to rest on it to see more of it.
 */
export function WorldCards(): ReactNode {
  const progress = useProgress((s) => s.progress);
  const { selected, focus, look, choose, cancel } = useWorldChoice();
  const { confirm, back } = useConfirmBackLabels();
  const keys = useTabLabels();
  const worlds = [...orderedStages(), ...discoverStages().filter((s) => !s.available)];
  const groups = groupsOf(worlds);
  const [tab, setTab] = useState(() => (groups.find((g) => g.id === lastTab)?.worlds.some((w) => w.id === selected) ? lastTab : 'all'));
  const at = Math.max(0, groups.findIndex((g) => g.id === tab));
  const group = groups[at]!;
  const columns = columnsFor(group.worlds.length);

  const open = (next: WorldGroup): void => {
    setTab(next.id);
    // The world in focus stays there if this tab has it, else the chosen one, else the first.
    const world = next.worlds.find((w) => w.id === focus?.id) ?? next.worlds.find((w) => w.id === selected) ?? next.worlds[0];
    if (world && world.id !== focus?.id) look(world);
  };
  const ref = useNavScope<HTMLDivElement>({ onBack: cancel, onTab: (by) => open(groups[(at + by + groups.length) % groups.length]!), autoFocus: false });
  usePicture(useRested(focus, REST_MS));
  useEffect(() => {
    lastTab = tab;
  }, [tab]);

  const grid = useRef<HTMLDivElement>(null);
  const long = useOverflow(grid, tab);
  // Opening the chooser or another tab shows the world in focus at once, ready to go on from there.
  useLayoutEffect(() => {
    const card = grid.current?.querySelector<HTMLElement>('[data-nav-current]');
    if (card) {
      bring(card, 'instant');
      card.focus({ preventScroll: true });
    }
    ref.current?.querySelector('[role="tab"][aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, [tab, ref]);

  // The player stays at the button: another press, another world.
  const random = (): void => {
    const other = anyOther(group.worlds, focus?.id ?? '');
    const card = other && grid.current?.querySelector<HTMLElement>(`[data-testid="world-${CSS.escape(other.id)}"]`);
    if (!card) return;
    look(other);
    bring(card, 'auto');
  };

  return (
    <div className="cards-screen" data-nav-scope ref={ref} data-testid="stage-select" style={focus ? toneOf(focus) : undefined}>
      <div className="cards-scrim" aria-hidden />
      <header className="cards-head">
        <h1 className="cards-title">Choose a world</h1>
        <span className="cards-played">
          {worlds.filter((w) => progress.stages[w.id]?.plays).length} of {worlds.length} played
        </span>
      </header>
      <nav className="cards-themes">
        <KeyCap label={keys.prev} />
        <div className="cards-tabs" role="tablist" aria-label="Themes">
          {groups.map((g) => (
            <button key={g.id} type="button" role="tab" className="cards-tab" aria-selected={g === group} data-testid={`theme-${g.id}`} onClick={() => open(g)}>
              {g.name}
              <span className="cards-tab-count">{g.worlds.length}</span>
            </button>
          ))}
        </div>
        <KeyCap label={keys.next} />
      </nav>
      <div className="cards-list">
        <div className={`cards-grid${columns ? ' has-few' : ''}`} style={{ '--columns': columns } as CSSProperties} ref={grid} role="tabpanel" aria-label={group.name}>
          {group.worlds.map((info) => (
            <Tile
              key={info.id}
              info={info}
              record={progress.stages[info.id]}
              chosen={info.id === selected}
              current={info.id === focus?.id}
              onLook={() => look(info)}
              onChoose={() => choose(info)}
            />
          ))}
        </div>
        {long ? (
          <div className="cards-rail" aria-hidden>
            <i />
          </div>
        ) : null}
      </div>
      {focus ? (
        <section className="cards-hero">
          <About key={focus.id} info={focus} record={progress.stages[focus.id]} />
          <div className="cards-actions" data-nav-aside>
            <button type="button" className="cards-button is-main" data-focusable data-testid="cards-choose" onMouseEnter={hoverFocus} onClick={() => choose(focus)}>
              <KeyCap label={confirm} />
              Choose this world
            </button>
            <button type="button" className="cards-button" data-focusable data-testid="cards-random" disabled={group.worlds.length < 2} onMouseEnter={hoverFocus} onClick={random}>
              <Icon name="shuffle" />
              Random
            </button>
            <button type="button" className="cards-button" data-focusable data-testid="cards-back" onMouseEnter={hoverFocus} onClick={cancel}>
              <KeyCap label={back} />
              Back
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
