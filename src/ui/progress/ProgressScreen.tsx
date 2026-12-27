import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { dailyMode } from '../../app/challenges';
import { itemOf } from '../../app/extras';
import { chooseMode, modeNow } from '../../app/modes';
import { useProgress } from '../../app/progressStore';
import { goBack, navigate } from '../../app/stores';
import type { ModeId } from '../../game/modes/modes';
import { ACHIEVEMENT_GROUPS, ACHIEVEMENTS, isEarned, type Achievement } from '../../progress/achievements';
import { dayWords, today } from '../../progress/days';
import { EXTRAS, isOpen, nextByLevel } from '../../progress/extras';
import { goalsOf } from '../../progress/goals';
import { levelAt } from '../../progress/levels';
import { getSettings, updateSection, useSettings } from '../../settings/store';
import type { LifetimeStats, Progress } from '../../storage/repositories';
import { formatDate, formatDuration, formatScore } from '../format';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { toneOf } from '../menus/cards';
import { KeyCap } from '../menus/MenuScreen';
import { useChosenWorld, usePicture } from '../menus/WorldBackdrop';
import type { EmblemData } from '../modes/emblems';
import { Emblem, Sign } from '../modes/Emblem';
import { hoverFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { ExtrasPage } from './ExtrasPage';
import { LevelRow } from './LevelRow';
import { latest, nearest, playedModes, shareOf, wayOf } from './progressFacts';
import { signOf, signOfGoal } from './signs';

/** From here to a mode: to its card, or to where Voyage begins. */
function goTo(mode: ModeId | undefined): void {
  if (mode === 'voyage') return navigate('voyage');
  if (mode === 'custom' && getSettings().creator.modes.length === 0) updateSection('setup', { lastMode: 'custom' });
  else if (mode) chooseMode(modeNow(getSettings(), mode));
  navigate('modes');
}

/** How much of something is done: a thin bar. */
function Bar(props: { share: number }): ReactNode {
  return (
    <span className="progress-bar" aria-hidden>
      <span style={{ '--share': props.share } as CSSProperties} />
    </span>
  );
}

/** Something to do: its sign, what it is, how far it is, and a press leads to where it can be done. */
function Task(props: { sign: EmblemData; name: string; text?: string; share: number; way: string; done?: string; mode: ModeId | undefined; testId?: string }): ReactNode {
  return (
    <button type="button" className={`progress-task${props.done ? ' is-done' : ''}`} data-focusable data-testid={props.testId} onMouseEnter={hoverFocus} onClick={() => goTo(props.mode)}>
      <Sign sign={props.sign} />
      <span className="progress-task-name">
        {props.name}
        {props.text ? <span>{props.text}</span> : null}
      </span>
      {props.done ? (
        <b>{props.done}</b>
      ) : props.way ? (
        <span className="progress-way">
          <Bar share={props.share} />
          {props.way}
        </span>
      ) : null}
    </button>
  );
}

function Overview(props: { progress: Progress }): ReactNode {
  const p = props.progress;
  const now = levelAt(p.xp);
  const day = today();
  const counts = p.goals.day === day ? p.goals.counts : {};
  const daily = dailyMode(day);
  const played = p.days[day];
  const earned = latest(p, 3);
  const next = nextByLevel(p);
  return (
    <div className="progress-overview">
      <section className="progress-level" aria-label="Level">
        <h2 data-testid="progress-level">Level {now.level}</h2>
        <LevelRow xp={p.xp} />
        <p>
          {formatScore(now.into)} of {formatScore(now.size)} points, {formatScore(now.size - now.into)} to level {now.level + 1}
          {next ? `. Level ${next.level} brings ${next.extras.map((e) => `the ${e.kind === 'blocks' ? 'blocks' : 'colours'} “${itemOf(e).name}”`).join(' and ')}.` : null}
        </p>
      </section>
      <section className="progress-today" aria-labelledby="progress-today">
        <h2 id="progress-today">
          For today <span>New ones tomorrow</span>
        </h2>
        {goalsOf(day).map((goal) => {
          const value = counts[goal.id] ?? 0;
          return (
            <Task
              key={goal.id}
              sign={signOfGoal(goal)}
              name={goal.text}
              share={value / goal.goal}
              way={wayOf(goal, value)}
              done={value >= goal.goal ? 'Done' : undefined}
              mode={goal.mode}
              testId={`goal-${goal.id}`}
            />
          );
        })}
        <Task sign={signOfGoal({ id: 'daily', mode: 'daily' })} name="Challenge of the day" text={daily.tagline} share={0} way="" done={played ? (played.won ? 'Goal reached' : 'Played') : undefined} mode="daily" testId="goal-challenge" />
      </section>
      <section className="progress-near" aria-labelledby="progress-near">
        <h2 id="progress-near">
          Next <span>What you are closest to</span>
        </h2>
        {nearest(p, 4).map((a) => (
          <Task key={a.id} sign={signOf(a)} name={a.name} text={a.text} share={shareOf(a, p)} way={wayOf(a, a.value(p))} mode={a.mode} testId={`near-${a.id}`} />
        ))}
      </section>
      {earned.length > 0 ? (
        <section className="progress-latest" aria-labelledby="progress-latest">
          <h2 id="progress-latest">Latest achievements</h2>
          <ul>
            {earned.map((a) => (
              <li key={a.id}>
                <Sign sign={signOf(a)} />
                <span className="progress-task-name">
                  {a.name}
                  <span>{formatDate(p.achievements[a.id] ?? '')}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function AchievementCard(props: { achievement: Achievement; progress: Progress }): ReactNode {
  const { achievement: a, progress: p } = props;
  const earned = isEarned(a, p);
  const way = wayOf(a, a.value(p));
  return (
    <button type="button" className={`achievement${earned ? ' is-earned' : ''}`} data-focusable data-testid={`achievement-${a.id}`} onMouseEnter={hoverFocus} onClick={() => goTo(a.mode)}>
      <Sign sign={signOf(a)} />
      <span className="achievement-name">{a.name}</span>
      <span className="achievement-text">{a.text}</span>
      {earned ? (
        <span className="achievement-state">Earned {formatDate(p.achievements[a.id] ?? '')}</span>
      ) : (
        <span className="achievement-state">
          {way ? <Bar share={shareOf(a, p)} /> : null}
          {way || `${formatScore(a.xp)} points`}
        </span>
      )}
    </button>
  );
}

function Achievements(props: { progress: Progress }): ReactNode {
  return (
    <>
      {ACHIEVEMENT_GROUPS.map((group) => {
        const all = ACHIEVEMENTS.filter((a) => a.group === group.id);
        return (
          <section key={group.id} className="achievements" aria-labelledby={`achievements-${group.id}`}>
            <h2 id={`achievements-${group.id}`}>
              {group.name}
              <span>
                {all.filter((a) => isEarned(a, props.progress)).length} of {all.length}. {group.text}
              </span>
            </h2>
            {all.map((a) => (
              <AchievementCard key={a.id} achievement={a} progress={props.progress} />
            ))}
          </section>
        );
      })}
    </>
  );
}

function Statistics(props: { progress: Progress; lifetime: LifetimeStats }): ReactNode {
  const { lifetime: all } = props;
  const creator = useSettings((s) => s.creator);
  const rows = playedModes(props.progress, { creator });
  const most = Math.max(1, ...rows.map((r) => r.counts.sum.timeMs ?? 0));
  const figures: readonly (readonly [string, string])[] = [
    ['Games', formatScore(all.games)],
    ['Time played', formatDuration(all.playTimeMs)],
    ['Lines', formatScore(all.lines)],
    ['Pieces', formatScore(all.pieces)],
    ['QUADs', formatScore(all.quads)],
    ['T-spins', formatScore(all.tSpins + all.tSpinMinis)],
    ['Perfect clears', formatScore(all.perfectClears)],
    ['Best combo', formatScore(all.maxCombo)],
    ['Best back-to-back', formatScore(all.maxBackToBack)],
  ];
  return (
    <>
      <dl className="stats-all" data-testid="stats-all">
        {figures.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {rows.length > 0 ? (
        <table className="stats-modes" data-testid="stats-modes">
          <thead>
            <tr>
              <th scope="col">Mode</th>
              <th scope="col">Time played</th>
              <th scope="col">Games</th>
              <th scope="col">Goals reached</th>
              <th scope="col">Lines</th>
              <th scope="col">Most lines</th>
              <th scope="col">Best score</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, mode, counts }) => {
              const { sum, best } = counts;
              return (
                <tr key={key}>
                  <th scope="row">
                    <button type="button" data-focusable data-testid={`stats-${key}`} onMouseEnter={hoverFocus} onClick={() => goTo(mode.id)}>
                      <Emblem mode={mode} />
                      {mode.name}
                    </button>
                  </th>
                  <td>
                    <span className="progress-way">
                      <Bar share={(sum.timeMs ?? 0) / most} />
                      {formatDuration(sum.timeMs ?? 0)}
                    </span>
                  </td>
                  <td>{formatScore(sum.games ?? 0)}</td>
                  <td>{sum.wins ? formatScore(sum.wins) : <i>–</i>}</td>
                  <td>{formatScore(sum.lines ?? 0)}</td>
                  <td>{formatScore(best.lines ?? 0)}</td>
                  <td>{formatScore(best.score ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="cards-text">Every mode you play gets a line of its own here.</p>
      )}
    </>
  );
}

type Tab = 'overview' | 'achievements' | 'extras' | 'statistics';
const TABS: readonly { readonly id: Tab; readonly name: string }[] = [
  { id: 'overview', name: 'Overview' },
  { id: 'achievements', name: 'Achievements' },
  { id: 'extras', name: 'Extras' },
  { id: 'statistics', name: 'Statistics' },
];

/** What the player has done so far: the level, goals for today, achievements, and the numbers of every mode. */
export function ProgressScreen(): ReactNode {
  const { progress, lifetime } = useProgress((s) => s);
  const allExtras = useSettings((s) => s.interface.allExtras);
  const [tab, setTab] = useState<Tab>('overview');
  const { back } = useConfirmBackLabels();
  const keys = useTabLabels();
  const world = useChosenWorld();
  usePicture(world);
  const at = TABS.findIndex((t) => t.id === tab);
  const ref = useNavScope<HTMLDivElement>({ onBack: () => goBack(), onTab: (by) => setTab((TABS[(at + by + TABS.length) % TABS.length] ?? TABS[0]!).id), autoFocus: false });
  // Every page is read from its beginning.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.progress-page [data-focusable], .progress-actions [data-focusable]')?.focus({ preventScroll: true });
  }, [ref, tab]);
  const counts: Partial<Record<Tab, readonly [number, number]>> = {
    achievements: [ACHIEVEMENTS.filter((a) => isEarned(a, progress)).length, ACHIEVEMENTS.length],
    extras: [EXTRAS.filter((e) => allExtras || isOpen(e, progress)).length, EXTRAS.length],
  };
  return (
    <div className="cards-screen progress-screen" data-nav-scope ref={ref} data-testid="progress-screen" style={toneOf(world)}>
      <div className="cards-scrim" aria-hidden />
      <header className="cards-head">
        <h1 className="cards-title">Progress</h1>
        <span className="cards-played">{dayWords(today(), true)}</span>
      </header>
      <nav className="cards-themes">
        <KeyCap label={keys.prev} />
        <div className="cards-tabs" role="tablist" aria-label="Progress">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" className="cards-tab" aria-selected={t.id === tab} data-testid={`progress-tab-${t.id}`} onClick={() => setTab(t.id)}>
              {t.name}
              {counts[t.id] ? <span className="cards-tab-count">{counts[t.id]?.join(' of ')}</span> : null}
            </button>
          ))}
        </div>
        <KeyCap label={keys.next} />
      </nav>
      <div key={tab} className={`progress-page is-${tab}`} role="tabpanel" aria-label={TABS[at]?.name}>
        {tab === 'overview' ? <Overview progress={progress} /> : null}
        {tab === 'achievements' ? <Achievements progress={progress} /> : null}
        {tab === 'extras' ? <ExtrasPage progress={progress} /> : null}
        {tab === 'statistics' ? <Statistics progress={progress} lifetime={lifetime} /> : null}
      </div>
      <div className="cards-actions scores-actions progress-actions">
        <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="progress-back" onMouseEnter={hoverFocus} onClick={() => goBack()}>
          <KeyCap label={back} />
          Back
        </button>
      </div>
    </div>
  );
}
