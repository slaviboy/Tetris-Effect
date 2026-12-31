import { LevelCreatorScreen } from './menus/LevelCreator';
import { Component, lazy, Suspense, useLayoutEffect, type ErrorInfo, type ReactNode } from 'react';
import { shell } from '../app/GameShell';
import { BRAND } from '../config/branding';
import { colorVars, getColorSet } from '../config/colorSets';
import { navigate, useApp, useHud } from '../app/stores';
import { updateSection, useSettings } from '../settings/store';
import { chooseMode } from '../app/modes';
import { addOwn } from '../app/ownModes';
import type { ModeDefinition, ModeId } from '../game/modes/modes';
import type { Recipe } from '../game/modes/recipe';
import { Hud } from './hud/Hud';
import { PauseOverlay } from './menus/PauseOverlay';
import { ClassicHighScores } from './classic/HighScores';
import { MoreModes, PlayList } from './classic/Play';
import { ClassicProgress } from './classic/Progress';
import { ClassicSetup } from './classic/Setup';
import { useClassic } from './menuStyle';
import { HighScoreCards } from './menus/HighScores';
import { ProgressCards } from './progress/ProgressScreen';
import { BootScreen, CreditsScreen, LoadingScreen, MainMenu, ResultsScreen } from './menus/screens';
import { forgetFocus } from './navigation/useNavScope';
import { ChallengeSetup } from './modes/ChallengeSetup';
import { ModeCards } from './modes/ModeCards';
import { ModeMaker } from './modes/maker/ModeMaker';
import { ModeSetup } from './modes/ModeSetup';
import { SettingsScreen } from './settings/SettingsScreen';
import { WorldChooser } from './menus/WorldChooser';
import { VoyageScreen } from './menus/VoyageScreen';
import { MusicRoom } from './menus/MusicRoom';
import { ReplayControls } from './menus/ReplayControls';
import { WorldBackdrop } from './menus/WorldBackdrop';
import { reducedMotion } from '../settings/store';
import { PerfOverlay } from './hud/PerfOverlay';
import './settings/graphicsPanels';
import './settings/audioPanels';
import './settings/developerPanels';
import './settings/ControlsPanel';
import './settings/ControllerPanel';
import { VRPresentingOverlay } from './vr/VRControls';
import './vr/VRBindings';

/** Developer-only, loaded on first use. */
const AudioDashboardPanel = lazy(() => import('./devtools/AudioDashboardPanel'));

function Toasts(): ReactNode {
  const toasts = useApp((s) => s.toasts);
  // A well that fills the screen leaves the room over its middle for them, between the held piece and the next.
  const playing = useApp((s) => s.screen === 'game' || s.screen === 'replay');
  const over = useHud((h) => (h.layout.tall && h.boardRect ? Math.round(h.boardRect.y - h.boardRect.row) : null));
  const inside = playing && over !== null;
  return (
    <div className={`toasts ${inside ? 'is-over' : ''}`} style={inside ? { top: over } : undefined} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast tone-${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** The page before a game in the new menus: each kind of mode has other things to set. */
function Setup(props: { modeId: ModeId; onStart: () => void }): ReactNode {
  const { modeId, onStart } = props;
  if (modeId === 'custom') return <ModeMaker onStart={onStart} />;
  if (modeId === 'daily' || modeId === 'random') return <ChallengeSetup key={modeId} modeId={modeId} onStart={onStart} />;
  return <ModeSetup modeId={modeId} onStart={onStart} />;
}

export function App(): ReactNode {
  const screen = useApp((s) => s.screen);
  const fatal = useApp((s) => s.fatalError);
  const lastMode = useSettings((s) => s.setup.lastMode);
  const animations = useSettings((s) => s.interface.menuAnimations && !reducedMotion(s));
  const dashboard = useSettings((s) => s.developer.enabled && s.developer.audioDashboard);
  const colors = useSettings((s) => s.interface.colors);
  const device = useApp((s) => s.device);
  const classic = useClassic();
  useLayoutEffect(() => {
    for (const [name, value] of Object.entries(colorVars(getColorSet(colors)))) document.documentElement.style.setProperty(name, value);
  }, [colors]);

  if (fatal) {
    return (
      <div className="fatal" role="alert">
        <h1>{BRAND.title} could not start</h1>
        <p>{fatal}</p>
      </div>
    );
  }

  const setUp = (mode: ModeDefinition): void => {
    chooseMode(mode);
    navigate('setup');
  };
  const play = (mode: ModeDefinition): void => {
    chooseMode(mode);
    shell.playMode(mode.id);
  };
  const make = (recipe?: Recipe): void => {
    addOwn(recipe ? { recipe } : {});
    updateSection('setup', { lastMode: 'custom' });
    // The way back leads to the new one, not to what it was begun with.
    forgetFocus('more-modes');
    navigate('setup');
  };
  const start = (): void => shell.playMode(lastMode);

  return (
    <div className={`ui-layer ${animations ? 'animated' : 'still'}`} data-screen={screen} data-device={device}>
      <WorldBackdrop />
      {screen === 'boot' ? <BootScreen onStart={() => { shell.unlockAudio(); navigate('main', true); }} /> : null}
      {screen === 'main' ? <MainMenu /> : null}
      {classic && screen === 'modes' ? <PlayList onPick={setUp} /> : null}
      {classic && screen === 'moreModes' ? <MoreModes onPick={setUp} onMake={make} /> : null}
      {!classic && (screen === 'modes' || screen === 'moreModes') ? <ModeCards onPick={setUp} onPlay={play} onMake={make} /> : null}
      {screen === 'setup' ? classic ? <ClassicSetup modeId={lastMode} onStart={start} /> : <Setup modeId={lastMode} onStart={start} /> : null}
      {screen === 'stages' ? <WorldChooser /> : null}
      {screen === 'voyage' ? <VoyageScreen /> : null}
      {screen === 'musicRoom' ? <MusicRoom /> : null}
      {screen === 'loading' ? <LoadingScreen /> : null}
      {screen === 'results' ? <ResultsScreen /> : null}
      {screen === 'progress' ? classic ? <ClassicProgress /> : <ProgressCards /> : null}
      {screen === 'highscores' ? classic ? <ClassicHighScores /> : <HighScoreCards /> : null}
      {screen === 'settings' ? <SettingsScreen /> : null}
      {screen === 'credits' ? <CreditsScreen /> : null}
      {screen === 'creator' ? <LevelCreatorScreen /> : null}
      {screen === 'game' || screen === 'replay' ? <Hud /> : null}
      {screen === 'game' ? <PauseOverlay /> : null}
      {screen === 'replay' ? <ReplayControls /> : null}
      <VRPresentingOverlay />
      <PerfOverlay />
      {dashboard ? (
        <Suspense fallback={null}>
          <AudioDashboardPanel />
        </Suspense>
      ) : null}
      <Toasts />
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ui] crashed', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="fatal" role="alert">
          <h1>The interface hit an error</h1>
          <p>{this.state.error.message}</p>
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
