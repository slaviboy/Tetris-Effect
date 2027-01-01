import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { PieceType } from '../game/pieces/pieces';
import type { ModeDefinition, ModeId } from '../game/modes/modes';
import type { SessionStats } from '../game/core/types';
import type { ModStatus } from '../game/mods/modifier';
import type { Gains } from '../progress/record';
import type { HighScoreEntry } from '../storage/repositories';
import type { PadInfo } from '../input/types';
import type { BoardRect } from '../rendering/view';
import { NO_EDGES, type ScreenLayout } from './screenLayout';

export type Screen =
  | 'boot'
  | 'title'
  | 'main'
  | 'modes'
  /** In the classic menus: the modes that Play does not list itself. */
  | 'moreModes'
  | 'setup'
  | 'stages'
  | 'voyage'
  | 'loading'
  | 'game'
  | 'results'
  | 'progress'
  | 'highscores'
  | 'settings'
  | 'musicRoom'
  | 'credits'
  | 'creator'
  | 'replay';

export interface Toast {
  readonly id: number;
  readonly text: string;
  readonly tone: 'info' | 'success' | 'warning';
}

export interface GameResults {
  readonly modeId: ModeId;
  readonly variantId: string;
  readonly stageId: string;
  readonly outcome: 'complete' | 'gameOver' | 'quit';
  /** How it ended, in words. */
  readonly verdict: string;
  readonly score: number;
  readonly timeMs: number;
  readonly lines: number;
  readonly level: number;
  readonly stats: SessionStats;
  readonly rank: number | null;
  readonly best: HighScoreEntry | null;
  readonly isPersonalBest: boolean;
  readonly replayId: string | null;
  /** What it brought for the player's level; null if it could not be recorded. */
  readonly gains: Gains | null;
  readonly voyage: { readonly legsCleared: number; readonly legs: number; readonly lastStage: string; readonly lastStageId: string; readonly areaName: string } | null;
}

export interface RendererInfo {
  readonly backend: 'webgpu' | 'webgl2' | 'canvas2d';
  readonly adapter: string;
  readonly fallback: boolean;
}

export interface AppState {
  readonly screen: Screen;
  readonly history: readonly Screen[];
  readonly paused: boolean;
  readonly pauseView: 'menu' | 'settings';
  readonly results: GameResults | null;
  readonly toasts: readonly Toast[];
  readonly audioUnlocked: boolean;
  readonly renderer: RendererInfo | null;
  readonly pads: readonly PadInfo[];
  /** The world being entered, and the mode it is entered for. */
  readonly loading: { readonly stageId: string; readonly label: string; readonly progress: number; readonly mode?: ModeDefinition } | null;
  /**
   * The world whose still picture stands behind the menus in place of the world itself, or null.
   * Menu screens set it (usePicture); while it is there the shell neither draws nor builds a world.
   */
  readonly picture: string | null;
  readonly storageKind: string;
  readonly fatalError: string | null;
  /** Device used most recently (for button hints). */
  readonly device: 'keyboard' | 'gamepad' | 'touch';
  readonly padFamily: 'playstation' | 'xbox' | 'generic';
}

export const appStore = createStore<AppState>(() => ({
  screen: 'boot',
  history: [],
  paused: false,
  pauseView: 'menu',
  results: null,
  toasts: [],
  audioUnlocked: false,
  renderer: null,
  pads: [],
  loading: null,
  picture: null,
  storageKind: 'unknown',
  fatalError: null,
  device: 'keyboard',
  padFamily: 'generic',
}));

export function useApp<T>(selector: (s: AppState) => T): T {
  return useStore(appStore, selector);
}

export function navigate(screen: Screen, replace = false): void {
  const s = appStore.getState();
  if (s.screen === screen) return;
  appStore.setState({ screen, history: replace ? s.history : [...s.history, s.screen].slice(-20) });
}

export function goBack(fallback: Screen = 'main'): void {
  const s = appStore.getState();
  const history = [...s.history];
  let prev = history.pop();
  // Never go "back" into transient screens.
  while (prev && (prev === 'loading' || prev === 'game' || prev === 'boot' || prev === 'results' || prev === 'replay')) prev = history.pop();
  appStore.setState({ screen: prev ?? fallback, history });
}

let toastId = 0;
export function toast(text: string, tone: Toast['tone'] = 'info', ms = 3200): void {
  const t: Toast = { id: ++toastId, text, tone };
  appStore.setState({ toasts: [...appStore.getState().toasts, t].slice(-4) });
  setTimeout(() => appStore.setState({ toasts: appStore.getState().toasts.filter((x) => x.id !== t.id) }), ms);
}

// ----------------------------------------------------------------------------- HUD

export interface Callout {
  readonly id: number;
  readonly title: string;
  readonly detail: string;
  /** 0..1+ — drives size/emphasis. */
  readonly intensity: number;
  readonly tone: 'clear' | 'spin' | 'combo' | 'b2b' | 'pc' | 'level' | 'info' | 'mod' | 'warn' | 'power' | 'reward';
}

/** What stands over the well when a game is over, until the results come. */
export interface Ending {
  readonly title: string;
  readonly detail: string;
  readonly tone: 'won' | 'lost' | 'record';
}

export interface HudState {
  readonly visible: boolean;
  readonly modeId: ModeId | null;
  /** Runs of the mode are ranked by their time. */
  readonly byTime: boolean;
  readonly score: number;
  readonly best: number | null;
  readonly level: number;
  readonly lines: number;
  readonly linesGoal: number | null;
  readonly timeLimitMs: number | null;
  readonly combo: number;
  readonly backToBack: number;
  readonly hold: PieceType | null;
  readonly holdUsed: boolean;
  readonly next: readonly PieceType[];
  /** How many of them stand beside the well. */
  readonly nextShown: number;
  readonly pieces: number;
  /** Pieces the game is over after, where it counts them. */
  readonly piecesGoal: number | null;
  /** A piece can turn half round in one go: fingers need to know, and a button for it. */
  readonly halfTurns: boolean;
  readonly inputs: number;
  readonly callouts: readonly Callout[];
  readonly intro: 'ready' | 'go' | null;
  readonly countdown: number | null;
  readonly danger: boolean;
  /** Time just won on the clock; `id` tells one gain from the next. */
  readonly timeGain: { readonly id: number; readonly ms: number } | null;
  readonly ending: Ending | null;
  /** Board rectangle in CSS pixels for anchoring the HUD (from the view). */
  readonly boardRect: BoardRect | null;
  /** How the well and the display are set into the screen. */
  readonly layout: ScreenLayout;
  readonly stageName: string;
  /** Voyage: current leg (null outside Voyage). */
  readonly voyage: { readonly leg: number; readonly legs: number; readonly stage: string } | null;
}

export const hudStore = createStore<HudState>(() => ({
  visible: false,
  modeId: null,
  byTime: false,
  score: 0,
  best: null,
  level: 1,
  lines: 0,
  linesGoal: null,
  timeLimitMs: null,
  combo: -1,
  backToBack: -1,
  hold: null,
  holdUsed: false,
  next: [],
  nextShown: 1,
  pieces: 0,
  piecesGoal: null,
  halfTurns: false,
  inputs: 0,
  callouts: [],
  intro: null,
  countdown: null,
  danger: false,
  timeGain: null,
  ending: null,
  boardRect: null,
  layout: { tall: false, low: false, insets: NO_EDGES, scale: 1, pad: null },
  stageName: '',
  voyage: null,
}));

export function useHud<T>(selector: (s: HudState) => T): T {
  return useStore(hudStore, selector);
}

/**
 * What the modifiers of the running game are up to, read by the shell some ten times a second; null in
 * games without them. It has a store of its own, so that its clocks do not redraw the rest of the HUD.
 */
export const modHudStore = createStore<{ readonly status: ModStatus | null }>(() => ({ status: null }));

export function useModHud<T>(selector: (s: ModStatus | null) => T): T {
  return useStore(modHudStore, (s) => selector(s.status));
}

let calloutId = 0;
export function pushCallout(c: Omit<Callout, 'id'>, ms = 1600): void {
  const callout: Callout = { ...c, id: ++calloutId };
  hudStore.setState({ callouts: [...hudStore.getState().callouts, callout].slice(-3) });
  setTimeout(() => hudStore.setState({ callouts: hudStore.getState().callouts.filter((x) => x.id !== callout.id) }), ms);
}
