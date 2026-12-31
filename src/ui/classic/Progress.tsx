import { useState, type ReactNode } from 'react';
import { dailyMode } from '../../app/challenges';
import { itemOf, useLocked, wear, wornNow } from '../../app/extras';
import { useProgress } from '../../app/progressStore';
import { goBack, toast } from '../../app/stores';
import { ACHIEVEMENT_GROUPS, ACHIEVEMENTS, isEarned, type Achievement } from '../../progress/achievements';
import { today } from '../../progress/days';
import { EXTRAS, nextByLevel, type ExtraKind } from '../../progress/extras';
import { goalsOf } from '../../progress/goals';
import { levelAt } from '../../progress/levels';
import { updateSection, useSettings } from '../../settings/store';
import type { LifetimeStats, Progress } from '../../storage/repositories';
import { ToggleRow, ValueRow } from '../components/controls';
import { formatDate, formatDuration, formatScore } from '../format';
import { useChosenWorld, usePicture } from '../menus/WorldBackdrop';
import { hoverFocus } from '../navigation/hoverFocus';
import { ExtraPicture } from '../progress/ExtraPicture';
import { missing } from '../progress/ExtrasPage';
import { goTo } from '../progress/goTo';
import { latest, nearest, playedModes, wayOf } from '../progress/progressFacts';
import { TabbedScreen } from './TabbedScreen';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'extras', label: 'Extras' },
  { id: 'statistics', label: 'Statistics' },
] as const;

type Tab = (typeof TABS)[number]['id'];

function AchievementRow(props: { achievement: Achievement; progress: Progress; testId: string }): ReactNode {
  const { achievement: a, progress: p } = props;
  const state = isEarned(a, p) ? `Earned ${formatDate(p.achievements[a.id] ?? '')}` : wayOf(a, a.value(p)) || `${formatScore(a.xp)} points`;
  return <ValueRow label={a.name} description={a.text} value={state} onSelect={() => goTo(a.mode)} testId={props.testId} />;
}

function Overview(props: { progress: Progress }): ReactNode {
  const p = props.progress;
  const now = levelAt(p.xp);
  const next = nextByLevel(p);
  const day = today();
  const counts = p.goals.day === day ? p.goals.counts : {};
  const played = p.days[day];
  const earned = latest(p, 3);
  return (
    <>
      <p className="menu-note" data-testid="progress-level">
        <strong>Level {now.level}.</strong> {formatScore(now.into)} of {formatScore(now.size)} points, {formatScore(now.size - now.into)} to level {now.level + 1}.
        {next ? ` Level ${next.level} brings ${next.extras.map((e) => `the ${e.kind === 'blocks' ? 'blocks' : 'colours'} “${itemOf(e).name}”`).join(' and ')}.` : null}
      </p>
      <h3 className="settings-group">For today</h3>
      {goalsOf(day).map((goal) => {
        const value = counts[goal.id] ?? 0;
        return <ValueRow key={goal.id} label={goal.text} value={value >= goal.goal ? 'Done' : wayOf(goal, value)} onSelect={() => goTo(goal.mode)} testId={`goal-${goal.id}`} />;
      })}
      <ValueRow label="Challenge of the day" description={dailyMode(day).tagline} value={played ? (played.won ? 'Goal reached' : 'Played') : ''} onSelect={() => goTo('daily')} testId="goal-challenge" />
      <h3 className="settings-group">What you are closest to</h3>
      {nearest(p, 4).map((a) => (
        <AchievementRow key={a.id} achievement={a} progress={p} testId={`near-${a.id}`} />
      ))}
      {earned.length > 0 ? <h3 className="settings-group">Latest achievements</h3> : null}
      {earned.map((a) => (
        <AchievementRow key={a.id} achievement={a} progress={p} testId={`latest-${a.id}`} />
      ))}
    </>
  );
}

function Achievements(props: { progress: Progress }): ReactNode {
  return ACHIEVEMENT_GROUPS.map((group) => {
    const all = ACHIEVEMENTS.filter((a) => a.group === group.id);
    return (
      <div key={group.id} role="group" aria-label={group.name}>
        <h3 className="settings-group">
          {group.name}, {all.filter((a) => isEarned(a, props.progress)).length} of {all.length}
        </h3>
        {all.map((a) => (
          <AchievementRow key={a.id} achievement={a} progress={props.progress} testId={`achievement-${a.id}`} />
        ))}
      </div>
    );
  });
}

/** What there was before anything was earned. */
const FIRST: Readonly<Record<ExtraKind, { readonly item: string; readonly name: string }>> = {
  blocks: { item: '', name: 'Each world’s own' },
  colors: { item: 'night', name: itemOf({ kind: 'colors', item: 'night' }).name },
};

function Kind(props: { kind: ExtraKind; title: string; progress: Progress }): ReactNode {
  const { kind } = props;
  const locked = useLocked();
  const worn = useSettings((s) => wornNow(kind, s));
  const extras = EXTRAS.filter((e) => e.kind === kind);
  const card = (item: string, name: string, lock: ReturnType<typeof missing> | null): ReactNode => (
    <button
      key={item}
      type="button"
      className={`world-card extra-card${lock ? ' is-unavailable' : ''}`}
      data-focusable
      data-testid={`extra-${kind}-${item || 'own'}`}
      aria-pressed={lock ? undefined : worn === item}
      onMouseEnter={hoverFocus}
      onClick={() => (lock ? toast(lock.text) : wear(kind, item))}
    >
      <span className="world-card-art">
        <ExtraPicture kind={kind} item={item} />
      </span>
      <span className="world-card-text">
        <span className="world-card-name">{name}</span>
        <span className="world-card-meta">{lock ? lock.text.slice(name.length + 2).replace(/^o/, 'O') : worn === item ? 'In use' : ''}</span>
      </span>
    </button>
  );
  return (
    <div role="group" aria-label={props.title}>
      <h3 className="settings-group">
        {props.title}, {extras.filter((e) => !locked(kind, e.item)).length} of {extras.length}
      </h3>
      {card(FIRST[kind].item, FIRST[kind].name, null)}
      {extras.map((e) => card(e.item, itemOf(e).name, locked(kind, e.item) ? missing(e, props.progress) : null))}
    </div>
  );
}

function Extras(props: { progress: Progress }): ReactNode {
  const all = useSettings((s) => s.interface.allExtras);
  return (
    <>
      <ToggleRow label="Open all of them" description="Every design and all the colours at once. Levels and achievements go on as before." value={all} onChange={(allExtras) => updateSection('interface', { allExtras })} testId="extras-all" />
      <Kind kind="blocks" title="Blocks" progress={props.progress} />
      <Kind kind="colors" title="Colours for the menus" progress={props.progress} />
    </>
  );
}

function Statistics(props: { progress: Progress; lifetime: LifetimeStats }): ReactNode {
  const { lifetime: all } = props;
  const creator = useSettings((s) => s.creator);
  const rows = playedModes(props.progress, { creator });
  const figures: readonly (readonly [string, string])[] = [
    ['Games', formatScore(all.games)],
    ['Time played', formatDuration(all.playTimeMs)],
    ['Lines', formatScore(all.lines)],
    ['Pieces', formatScore(all.pieces)],
    ['Quads', formatScore(all.quads)],
    ['T-spins', formatScore(all.tSpins + all.tSpinMinis)],
    ['Perfect clears', formatScore(all.perfectClears)],
    ['Best combo', formatScore(all.maxCombo)],
    ['Best back-to-back', formatScore(all.maxBackToBack)],
  ];
  return (
    <>
      <dl className="results-stats" data-testid="stats-all">
        {figures.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="settings-group">Mode by mode</h3>
      {rows.length === 0 ? <p className="menu-note">Every mode you play gets a line of its own here.</p> : null}
      {rows.map(({ key, mode, counts: { sum, best } }) => (
        <ValueRow
          key={key}
          label={mode.name}
          description={`${formatScore(sum.lines ?? 0)} lines, ${formatScore(best.lines ?? 0)} of them in one game.${sum.wins ? ` Goal reached ${sum.wins === 1 ? 'once' : `${formatScore(sum.wins)} times`}.` : ''} Best score ${formatScore(best.score ?? 0)}.`}
          value={`${formatScore(sum.games ?? 0)} ${sum.games === 1 ? 'game' : 'games'}, ${formatDuration(sum.timeMs ?? 0)}`}
          onSelect={() => goTo(mode.id)}
          testId={`stats-${key}`}
        />
      ))}
    </>
  );
}

/** What the player has done so far, in the classic menus: rows like those of the settings. */
export function ClassicProgress(): ReactNode {
  const { progress, lifetime } = useProgress((s) => s);
  const [tab, setTab] = useState<Tab>('overview');
  usePicture(useChosenWorld());
  return (
    <TabbedScreen title="Progress" tabs={TABS} tab={tab} onTab={setTab} onBack={() => goBack()} press="Select" testId="progress-screen">
      <div className="settings-rows">
        {tab === 'overview' ? <Overview progress={progress} /> : null}
        {tab === 'achievements' ? <Achievements progress={progress} /> : null}
        {tab === 'extras' ? <Extras progress={progress} /> : null}
        {tab === 'statistics' ? <Statistics progress={progress} lifetime={lifetime} /> : null}
      </div>
    </TabbedScreen>
  );
}
