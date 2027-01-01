import { useState, type CSSProperties, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { modeNow } from '../../app/modes';
import { chooseWorld, suits } from '../../app/modeWorlds';
import { goBack, toast } from '../../app/stores';
import { useProgress } from '../../app/progressStore';
import type { ModeDefinition } from '../../game/modes/modes';
import type { Progress } from '../../storage/repositories';
import { availableStages, discoverStages, getStage, type StageInfo } from '../../stages/registry';
import type { StageManifest } from '../../stages/schema';
import { getSettings, useSettings } from '../../settings/store';
import { MenuList } from '../components/controls';
import { formatScore } from '../format';
import { useConfirmBackLabels } from '../hints';
import { ControlHints, MenuScreen } from './MenuScreen';
import { hoverFocus } from '../navigation/hoverFocus';
import { thumbnailUrl } from './WorldBackdrop';

/** Stages in play order (manifest `order`, then name); for a mode, those it can be played in. */
export function orderedStages(mode?: ModeDefinition): StageInfo[] {
  return availableStages().filter((s) => !mode || suits(mode, s.manifest)).sort((a, b) => (a.manifest?.order ?? 1000) - (b.manifest?.order ?? 1000) || (a.manifest?.name ?? a.id).localeCompare(b.manifest?.name ?? b.id));
}

/** Whether the menus build focused worlds live (heavy) rather than showing their pictures. */
export function liveWorldPreviews(): boolean {
  return getSettings().interface.liveWorldPreviews;
}

/** Artwork: the rendered thumbnail, or a card painted from the stage palette when none exists. */
export function StageArt(props: { info: StageInfo | undefined; className?: string }): ReactNode {
  const url = thumbnailUrl(props.info);
  const p = props.info?.manifest?.palette;
  const style = { '--art-a': p?.accent ?? '#6e8bff', '--art-b': p?.fog ?? '#120f2a' } as CSSProperties;
  return url ? <img className={`stage-art ${props.className ?? ''}`} src={url} alt="" loading="lazy" /> : <span className={`stage-art generated ${props.className ?? ''}`} style={style} aria-hidden />;
}

/** What the player has done in a world so far. */
function statusLine(m: StageManifest, progress: Progress): string {
  const rec = progress.stages[m.id];
  if (!rec || rec.plays === 0) return 'Not played yet';
  return `Best ${formatScore(rec.bestScore)}, ${rec.plays} ${rec.plays === 1 ? 'play' : 'plays'}`;
}

/** Details of the focused world, shown over its picture (or itself). */
function WorldDetails(props: { info: StageInfo | undefined }): ReactNode {
  const m = props.info?.manifest;
  if (!m) return null;
  const track = m.music.tracks.find((t) => t.id === m.music.defaultTrack) ?? m.music.tracks[0];
  return (
    <div className="world-details" data-testid="world-details">
      <h2 className="world-details-name">{m.name}</h2>
      <p className="world-details-desc">{m.description}</p>
      {track ? (
        <p className="world-details-music">
          Music: {track.title}, {track.bpm ?? m.music.bpm} BPM
          {m.music.tracks.length > 1 ? `. Its ${m.music.tracks.length} tracks take turns, one per game.` : null}
        </p>
      ) : null}
    </div>
  );
}

export interface WorldChoice {
  /** The worlds there are for the mode, and those whose files are not valid: they stay listed, with the reason, instead of vanishing. */
  readonly worlds: readonly StageInfo[];
  readonly broken: readonly StageInfo[];
  /** The world chosen now, and the one in focus. */
  readonly selected: string;
  readonly focus: StageInfo | undefined;
  /** Shows a world behind the menu, its picture or itself, and plays its music once the player stays with it. */
  readonly look: (info: StageInfo) => void;
  /** Takes it and goes back; one that could not be loaded says why instead. */
  readonly choose: (info: StageInfo) => void;
  readonly cancel: () => void;
}

/**
 * What every way of choosing a world does, for the mode that is being set up. Every world is always
 * open: nothing has to be unlocked.
 */
export function useWorldChoice(): WorldChoice {
  const mode = useSettings((s) => modeNow(s, s.setup.lastMode));
  const selected = shell.worldFor(mode);
  const [focusId, setFocusId] = useState(selected);
  const worlds = orderedStages(mode);
  return {
    worlds,
    broken: discoverStages().filter((info) => !info.available && suits(mode, info.manifest)),
    selected,
    focus: getStage(focusId) ?? worlds[0],
    look: (info) => {
      setFocusId(info.id);
      shell.browse(info.id);
    },
    choose: (info) => {
      if (!info.available) {
        toast(`${info.manifest?.name ?? info.id} is unavailable: ${info.errors.join('; ')}`, 'warning', 6000);
        return;
      }
      chooseWorld(mode, info.id);
      shell.browse(info.id, true);
      goBack();
    },
    cancel: () => {
      shell.browse(selected, true);
      goBack();
    },
  };
}

/** One world below the other, each with its picture and what the player has done there. */
export function WorldList(): ReactNode {
  const progress = useProgress((s) => s.progress);
  const { worlds, broken, selected, focus, look, choose, cancel } = useWorldChoice();
  const { confirm, back } = useConfirmBackLabels();

  return (
    <MenuScreen
      title="Choose a world"
      onBack={cancel}
      testId="stage-select"
      picture={focus}
      aside={<WorldDetails info={focus} />}
      footer={
        <ControlHints
          hints={[
            { keys: confirm, label: 'Choose' },
            { keys: back, label: 'Back' },
          ]}
        />
      }
    >
      <MenuList className="world-list">
        {worlds.map((info) => {
          const m = info.manifest;
          if (!m) return null;
          return (
            <button
              key={info.id}
              type="button"
              className={`world-card${info.id === selected ? ' is-selected' : ''}`}
              data-focusable
              data-autofocus={info.id === selected ? '' : undefined}
              data-testid={`world-${info.id}`}
              onFocus={() => look(info)}
              onMouseEnter={hoverFocus}
              onClick={() => choose(info)}
            >
              <StageArt info={info} className="world-card-art" />
              <span className="world-card-text">
                <span className="world-card-name">{m.name}</span>
                <span className="world-card-meta">{statusLine(m, progress)}</span>
              </span>
            </button>
          );
        })}
        {broken.map((info) => (
          <button
            key={info.id}
            type="button"
            className="world-card is-unavailable"
            data-focusable
            data-testid={`world-${info.id}`}
            onMouseEnter={hoverFocus}
            onClick={() => choose(info)}
          >
            <StageArt info={info} className="world-card-art" />
            <span className="world-card-text">
              <span className="world-card-name">{info.manifest?.name ?? info.id}</span>
              <span className="world-card-meta">Unavailable ({info.errors[0] ?? 'invalid'})</span>
            </span>
          </button>
        ))}
      </MenuList>
    </MenuScreen>
  );
}
