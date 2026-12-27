import { LevelCreatorScreen } from './menus/LevelCreator';
import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { shell } from '../app/GameShell';
import { BRAND } from '../config/branding';
import { navigate, useApp } from '../app/stores';
import { getSettings, updateSection, useSettings } from '../settings/store';
import type { ModeId } from '../game/modes/modes';
import { cleanVariantId, getMode } from '../game/modes/modes';
import { Hud } from './hud/Hud';
import { PauseOverlay } from './menus/PauseOverlay';
import { HighScoresScreen } from './menus/HighScores';
import { BootScreen, CreditsScreen, LoadingScreen, MainMenu, ResultsScreen } from './menus/screens';
import { ModeCards } from './modes/ModeCards';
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
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast tone-${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function App(): ReactNode {
  const screen = useApp((s) => s.screen);
  const fatal = useApp((s) => s.fatalError);
  const lastMode = useSettings((s) => s.setup.lastMode);
  const animations = useSettings((s) => s.interface.menuAnimations && !reducedMotion(s));
  const dashboard = useSettings((s) => s.developer.enabled && s.developer.audioDashboard);

  if (fatal) {
    return (
      <div className="fatal" role="alert">
        <h1>{BRAND.title} could not start</h1>
        <p>{fatal}</p>
      </div>
    );
  }

  const pickMode = (id: ModeId): void => {
    updateSection('setup', { lastMode: id });
    navigate('setup');
  };

  /** Begins a game with what is set for the mode. */
  const start = (id: ModeId): void => {
    updateSection('setup', { lastMode: id });
    const s = getSettings();
    const mode = getMode(id);
    shell.startGame({ modeId: mode.id, variantId: cleanVariantId(mode, s.setup.variants[mode.id]), stageId: shell.worldFor(mode.id) });
  };

  return (
    <div className={`ui-layer ${animations ? 'animated' : 'still'}`} data-screen={screen}>
      <WorldBackdrop />
      {screen === 'boot' ? <BootScreen onStart={() => { shell.unlockAudio(); navigate('main', true); }} /> : null}
      {screen === 'main' ? <MainMenu /> : null}
      {screen === 'modes' ? <ModeCards onPick={pickMode} onPlay={start} /> : null}
      {screen === 'setup' ? <ModeSetup modeId={lastMode} onStart={() => start(lastMode)} /> : null}
      {screen === 'stages' ? <WorldChooser /> : null}
      {screen === 'voyage' ? <VoyageScreen /> : null}
      {screen === 'musicRoom' ? <MusicRoom /> : null}
      {screen === 'loading' ? <LoadingScreen /> : null}
      {screen === 'results' ? <ResultsScreen /> : null}
      {screen === 'highscores' ? <HighScoresScreen /> : null}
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
