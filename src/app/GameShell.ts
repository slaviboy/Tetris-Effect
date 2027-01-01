import { Vector3 } from 'three/webgpu';
import { emitCue, hasCueListeners } from '../audio/cues';
import { onStormSound, onWeather, onWorldDrone, onWorldRoar, onWorldSound } from '../audio/worldSounds';
import { modeWarning, modeWords } from '../xr/modeWords';
import { XRManager, type XRHost } from '../xr/XRManager';
import type { GameAction, GameEvent, GameOverReason } from '../game/core/types';
import type { Engine } from '../game/core/engine';
import { columnsOf } from '../game/grid/lattice';
import { GAME_ACTIONS } from '../game/core/types';
import { highScoreKey, MODE_CATEGORIES, modesIn, rankingOf, type ModeDefinition, type ModeId } from '../game/modes/modes';
import { InputManager } from '../input/inputManager';
import { MouseControl } from '../input/mouse/mouseControl';
import { TouchControl } from '../input/touch/touchControl';
import type { ActionEvent } from '../input/types';
import type { InputAction } from '../settings/schema';
import { getSettings, handlingFromSettings, reducedMotion, replaceSettings, settingsStore, subscribeSettings, updateSection } from '../settings/store';
import { openSaveBackend, requestPersistentStorage, type SaveBackend } from '../storage/backend';
import { catchUp, recordGame, type Gains } from '../progress/record';
import { GameTally } from '../progress/tally';
import {
  emptyProgress,
  HighScoreRepository,
  ProgressRepository,
  ReplayRepository,
  SettingsRepository,
  StatsRepository,
  type HighScoreEntry,
  type Progress,
} from '../storage/repositories';
import { colorNameOf, paletteFor } from '../config/palette';
import { DebugView } from '../rendering/debug/DebugView';
import { RenderSystem } from '../rendering/renderer/RenderSystem';
import type { GameView } from '../rendering/view';
import { GameSession, ReplaySession, type SessionConfig } from './GameSession';
import { appStore, goBack, hudStore, modHudStore, navigate, pushCallout, toast, type GameResults } from './stores';
import { progressStore } from './progressStore';
import { describeEvents } from './feedback';
import { choosePlacement } from '../game/ai/bot';
import { registerBuiltinComponents } from '../rendering/environments/builtins';
import { registerBuiltinEffects } from '../rendering/fx/lineClearEffects';
import { registerBuiltinTransitions } from '../rendering/fx/transitions';
import { StageManager } from '../stages/StageManager';
import { availableStages, getStage } from '../stages/registry';
import { getCampaign } from '../stages/registry';
import { planVoyage, VoyageRun, type VoyageDifficulty, type VoyageLeg } from '../stages/campaign';
import type { AudioFeatureSource, BeatEvent } from '../audio/analysis/features';
import { AudioSystem, type StageAudio } from '../audio/AudioSystem';
import type { Composition } from '../audio/sequencer/composition';
import { loadMusicModule, readTrackMeta, resolveAsset, type StageInfo } from '../stages/registry';
import { UserMusicLibrary } from '../audio/library/UserMusic';
import type { FileTrackMeta } from '../audio/music-director/tracks';
import { TrackRotation } from '../audio/music-director/trackRotation';
import { activeLevel, levelBlocks, levelMusic } from './levels';
import { describeEnding, verdictOf } from './ending';
import { tellGains } from './gains';
import { rulesFromSettings } from './gameRules';
import { modeNow, modeOf, variantNow } from './modes';
import { blocksFor, suits, worldFor } from './modeWorlds';
import { countsKey, dropOwn, ownIdOf } from './ownModes';
import { nextShown } from '../game/mods/modifiers/pieces';
import { panelOf } from '../game/mods/modifier';
import { screenLayout } from './screenLayout';
import { timeLeft } from '../game/simulation/clock';
import { formatTime } from '../ui/format';
import { resolveMaterialAudio, type MaterialAudioInput } from '../audio/sound-effects/materialAudio';
import type { StageManifest } from '../stages/schema';

/** How long the end of a game plays before the results screen: the stack collapses, or rises as light. */
const GAME_OVER_COLLAPSE_MS = 2600;
const WIN_MS = 1900;
/** How often the HUD reads what the modifiers are up to. */
const MODS_EVERY_MS = 100;
/** The modes behind "Other modes" in the headset's menu, in the order of the mode screen. Marathon, Zen and Voyage have entries of their own there. */
const MODES_IN_VR: readonly { readonly id: ModeId; readonly name: string }[] = [
  { id: 'daily', name: 'Daily challenge' },
  ...MODE_CATEGORIES.flatMap((c) => modesIn(c.id)).filter((m) => !['marathon', 'zen', 'voyage'].includes(m.id)),
];

/** A playable track: a world's own music or one of the player's files. */
export interface CatalogTrack {
  /** "stage:<stageId>:<trackId>" or "user:<id>". */
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly bpm: number;
  readonly source: 'world' | 'user';
}

export interface StartOptions {
  readonly modeId: ModeId;
  readonly variantId: string;
  readonly stageId: string;
  readonly seed?: number;
  /** Voyage: where the run starts and how hard it is. */
  readonly voyage?: { readonly areaId: string; readonly difficulty: VoyageDifficulty };
}

type FrameListener = (now: number, dt: number) => void;

/**
 * Orchestrates every subsystem and owns the single requestAnimationFrame loop.
 * React reads state from stores and calls the command methods below.
 */
export class GameShell {
  readonly input = new InputManager();
  /** Optional mouse play (setting): the piece follows the pointer, clicks drop, rotate and hold. */
  readonly mouse = new MouseControl({
    playing: () => this.session?.status === 'running' && !this.xr?.presenting,
    columnAt: (x, y) => this.renderSystem?.boardColumnAt(x, y) ?? null,
    piece: () => {
      const e = this.session?.engine;
      return e?.active ? { piece: e.active, serial: e.stats.pieces, width: e.board.width, grid: e.grid } : null;
    },
    pending: () => this.session?.runner.hasPendingInputs ?? false,
    send: (action, time) => {
      this.session?.handleAction(action, true, time);
      this.session?.handleAction(action, false, time);
    },
  });
  /** Play with the fingers, on the free screen and with the buttons of the pad (TouchPad). */
  readonly touch = new TouchControl({
    playing: () => this.session?.status === 'running' && !this.xr?.presenting,
    well: () => {
      const rect = hudStore.getState().boardRect;
      const engine = this.session?.engine;
      if (!rect || !engine) return null;
      // One that goes round is measured with its corners.
      const turning = (engine.mods?.live.turnMs ?? 0) > 0;
      return { column: turning ? rect.unit : rect.w / columnsOf(engine.grid.kind, engine.board.width), middle: rect.x + rect.w / 2, up: engine.mods?.turned ?? false };
    },
    piece: () => this.session?.engine.stats.pieces ?? 0,
    halfTurns: () => this.session?.engine.rules.rotation180 ?? false,
    press: (action, down, time, finger) => this.input.handleTouch(action, down, time, finger),
  });
  /** WebXR immersive mode (created once the renderer exists). */
  xr: XRManager | null = null;
  /** True while another loop (the XR session) drives frames instead of requestAnimationFrame. */
  private externalFrames = false;
  /** The world of the game about to start is being built (the loading screen is up). */
  private building = false;
  private readonly hapticListeners = new Set<(kind: 'drop' | 'clear' | 'quad' | 'lock') => void>();
  private readonly listenerPose = { position: new Vector3(), forward: new Vector3() };
  backend!: SaveBackend;
  settingsRepo!: SettingsRepository;
  progressRepo!: ProgressRepository;
  highScores!: HighScoreRepository;
  replays!: ReplayRepository;
  statsRepo!: StatsRepository;

  view: GameView | null = null;
  renderSystem: RenderSystem | null = null;
  stageManager: StageManager | null = null;
  readonly audio = new AudioSystem();
  /** Music features: real analysis while music plays, metronome stand-in otherwise. */
  get features(): AudioFeatureSource {
    return this.audio.features;
  }
  private readonly pendingBeats: BeatEvent[] = [];
  private lastRender = 0;
  session: GameSession | null = null;
  replaySession: ReplaySession | null = null;
  private lastOptions: StartOptions | null = null;
  private replayReturn: string | null = null;
  /** The player's own music files. */
  readonly userMusic = new UserMusicLibrary(() => this.backend ?? null);
  /** Track playing instead of the world's music (Music Room, free-play choice); null = world music. */
  currentTrackId: string | null = null;
  /** World music in free play: each world's tracks take turns, game by game (in memory only). */
  readonly worldRotation = new TrackRotation();
  /** The world track chosen for the game in progress; menus and previews use each world's default track. */
  private gameWorldTrack: { stageId: string; trackId: string } | null = null;
  /** Voyage run in progress (null in other modes). */
  voyage: VoyageRun | null = null;
  private readonly voyagePreloaded = new Set<string>();
  private voyageTimer: ReturnType<typeof setTimeout> | null = null;
  private finishing = false;
  /** The game is over: the results wait (frame time, ms) while its end plays; 0 = not waiting. */
  private resultsAt = 0;
  private lostBy: GameOverReason | null = null;
  /** What is counted in the game that is being played. */
  private tally = new GameTally();
  private modsReadAt = 0;
  private modsReadTick = -1;
  /** How much the mode of this game has had to show so far (`panelOf`). */
  private panel: 0 | 1 | 2 = 0;
  /** The last second that was counted aloud. */
  private lastSecond = 0;
  private gains = 0;
  private rafId = 0;
  private lastFrame = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly frameListeners = new Set<FrameListener>();
  private readonly pendingEvents: GameEvent[] = [];
  private readonly eventListeners = new Set<(events: readonly GameEvent[]) => void>();

  async init(canvas: HTMLCanvasElement): Promise<void> {
    this.backend = await openSaveBackend();
    this.settingsRepo = new SettingsRepository(this.backend);
    this.progressRepo = new ProgressRepository(this.backend);
    this.highScores = new HighScoreRepository(this.backend);
    this.replays = new ReplayRepository(this.backend);
    this.statsRepo = new StatsRepository(this.backend);
    appStore.setState({ storageKind: this.backend.kind });
    if (this.backend.kind !== 'indexeddb') toast('Saving to temporary storage — progress may not persist in this browser mode.', 'warning', 6000);
    void requestPersistentStorage();

    const { settings, recovered } = await this.settingsRepo.load();
    replaceSettings(settings, true);
    if (recovered) toast('Saved settings were unreadable and have been reset. A backup was kept.', 'warning', 6000);
    await this.loadProgress();

    this.setupPersistence();
    this.setupInput();
    this.audio.applySettings(getSettings());
    onWorldSound((s) => this.audio.playWorldSound(s.id, s.x, s.y, s.z, s.gain));
    onWorldDrone((d) => this.audio.setWorldDrone(d));
    onWorldRoar((r) => this.audio.setWorldRoar(r));
    onWeather((w) => this.audio.setWeather(w));
    onStormSound((s) => this.audio.playStormSound(s));
    settingsStore.subscribe((state, prev) => {
      if (state.settings.audio !== prev.settings.audio || state.settings.weather !== prev.settings.weather || state.settings.reactivity !== prev.settings.reactivity) this.audio.applySettings(state.settings);
      // Classic block style swaps every world's blocks for glass: the impact sounds follow.
      if (state.settings.graphics.blockStyle !== prev.settings.graphics.blockStyle) {
        const info = this.audio.stageId ? getStage(this.audio.stageId) : undefined;
        if (info) void this.loadStageAudio(info);
      }
    });
    registerBuiltinComponents();
    registerBuiltinEffects();
    registerBuiltinTransitions();
    this.view = await this.createView(canvas);
    this.setupStages();
    appStore.subscribe((s, prev) => {
      if (s.picture !== prev.picture || s.screen !== prev.screen) this.syncPicture();
    });
    if (this.renderSystem) {
      this.xr = new XRManager(this.xrHost());
      void this.xr.detect();
      navigator.xr?.addEventListener('devicechange', () => void this.xr?.detect());
    }
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    this.handleResize();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** URL overrides: ?view=debug2d (Canvas2D dev view), ?backend=webgl2|webgpu. */
  private static urlParam(name: string): string | null {
    return new URLSearchParams(location.search).get(name);
  }

  protected async createView(canvas: HTMLCanvasElement): Promise<GameView> {
    if (GameShell.urlParam('view') === 'debug2d') return this.createDebugView(canvas);
    const pref = (GameShell.urlParam('backend') as 'webgpu' | 'webgl2' | null) ?? getSettings().graphics.backend;
    try {
      const system = await RenderSystem.create(canvas, pref);
      this.renderSystem = system;
      system.applySettings(getSettings());
      settingsStore.subscribe((state, prev) => {
        const a = state.settings;
        const b = prev.settings;
        if (a.graphics !== b.graphics || a.gameplay !== b.gameplay || a.accessibility !== b.accessibility || a.camera !== b.camera || a.reactivity !== b.reactivity) {
          system.applySettings(a);
        } else if (a.weather !== b.weather) system.applyWeather(a);
      });
      system.onLost = (reason) => void this.recoverRenderer(canvas, reason);
      await system.setBlockDesign(GameShell.urlParam('block') ?? 'framed');
      appStore.setState({ renderer: { backend: system.kind, adapter: system.adapterLabel, fallback: system.adapter.isFallbackAdapter } });
      return system;
    } catch (err) {
      console.error('[shell] 3D renderer failed to start; using the debug view', err);
      toast('3D rendering is unavailable in this browser. Showing the simple playfield view.', 'warning', 8000);
      return this.createDebugView(canvas);
    }
  }

  private setupStages(): void {
    const system = this.renderSystem;
    if (!system) return;
    const manager = new StageManager(system);
    this.stageManager = manager;
    manager.onActivate = (info) => {
      hudStore.setState({ stageName: info.manifest?.name ?? '' });
      // While browsing worlds, the music follows only if music previews are on (but a world
      // that activates before any music has loaded, e.g. a slow first load, still brings its own).
      const browsing = ['stages', 'setup'].includes(appStore.getState().screen);
      if (!browsing || getSettings().audio.musicPreview || this.audio.stageId === null) void this.loadStageAudio(info);
    };
    // Rebuild environments when their quality inputs change (what RenderSystem.quality gives them).
    let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
    subscribeSettings(
      (s) => `${s.graphics.environmentDetail}|${s.graphics.particleDensity}|${s.graphics.reflections}|${s.graphics.objects}|${reducedMotion(s)}`,
      () => {
        if (rebuildTimer) clearTimeout(rebuildTimer);
        rebuildTimer = setTimeout(() => {
          // After a lost graphics device a new manager has taken over.
          if (this.stageManager === manager) void manager.rebuild();
        }, 400);
      },
    );
    // The menus open over the chosen world's picture: it covers the world before anything is built.
    if (!getSettings().interface.liveWorldPreviews) appStore.setState({ picture: this.menuStageId() });
    this.syncPicture();
    // The world itself, for as soon as it may come up.
    void manager.show(this.menuStageId(), { transition: 0 });
  }

  /**
   * A still picture covers the world in the menus. Nothing is drawn under it and no world is
   * built, so the menus stay smooth. The headset shows the world whatever the page shows.
   */
  private get covered(): boolean {
    return appStore.getState().picture !== null && !this.externalFrames;
  }

  /** Worlds wait while a picture covers them, except behind the loading screen, which is there for that. */
  private syncPicture(): void {
    const hold = this.covered && appStore.getState().screen !== 'loading';
    this.stageManager?.hold(hold);
    // The menu's music comes in with its world. When that has to wait, it comes by itself.
    if (hold && this.audio.stageId === null) {
      const info = getStage(this.menuStageId());
      if (info) void this.loadStageAudio(info);
    }
  }

  /** Builds the stage's audio description (composition module, ambience, SFX palette). */
  /** Increments on every stage-audio request, so a slow load can't replace a newer world's music. */
  private stageAudioRequest = 0;

  /** A world's default track id (the one menus, previews and Voyage play). */
  private static defaultTrackId(m: StageManifest): string | undefined {
    return (m.music.tracks.find((t) => t.id === m.music.defaultTrack) ?? m.music.tracks[0])?.id;
  }

  /**
   * Loads a world's music and sound palette: `trackId`, else the track chosen for the game in
   * progress in that world, else its default track.
   */
  private async loadStageAudio(info: StageInfo, trackId?: string): Promise<void> {
    const m = info.manifest;
    if (!m) return;
    if (this.browseTimer) clearTimeout(this.browseTimer);
    const request = ++this.stageAudioRequest;
    const wanted = trackId ?? (this.gameWorldTrack?.stageId === m.id ? this.gameWorldTrack.trackId : GameShell.defaultTrackId(m));
    const trackSpec = m.music.tracks.find((t) => t.id === wanted) ?? m.music.tracks.find((t) => t.id === m.music.defaultTrack) ?? m.music.tracks[0];
    let composition: Composition | null = null;
    if (trackSpec?.kind === 'composition') {
      try {
        composition = (await loadMusicModule(info, trackSpec.src)) as Composition;
      } catch (err) {
        console.warn('[audio] could not load stage music', err);
      }
    }
    const file = trackSpec?.kind === 'file' ? this.fileTrack(info, trackSpec.src, trackSpec.meta, trackSpec.title) : null;
    const stageAudio: StageAudio = {
      id: m.id,
      trackId: trackSpec?.id,
      bpm: composition?.bpm ?? file?.meta.bpm ?? m.music.bpm,
      beatsPerBar: composition?.beatsPerBar ?? file?.meta.beatsPerBar ?? m.music.beatsPerBar,
      composition,
      file,
      ambience: m.ambience?.preset ?? null,
      ambienceLevel: m.ambience?.level ?? 1,
      sfxPreset: m.sfx.preset,
      sfxOverrides: Object.fromEntries(Object.entries(m.sfx.overrides).flatMap(([id, file]) => {
        const url = resolveAsset(info.dir, file);
        return url ? [[id, url] as const] : [];
      })),
      ...this.stageMaterial(m),
    };
    if (request !== this.stageAudioRequest) return;
    await this.audio.setStage(stageAudio);
  }

  private browseTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * The world the player looks at in a menu comes up behind it: the world itself with live worlds
   * on, else only its music, as its picture is there already. Unless it has to be `now` this waits
   * until they stay with one, so that running through the worlds does not start them all.
   */
  browse(stageId: string, now = false): void {
    if (getSettings().interface.liveWorldPreviews) {
      this.stageManager?.preview(stageId, now ? 0 : undefined);
      return;
    }
    if (this.browseTimer) clearTimeout(this.browseTimer);
    const info = getStage(stageId);
    if (!info || !getSettings().audio.musicPreview) return;
    // Its music plays: only what was asked for since must not take over.
    if (this.audio.stageId === stageId) this.stageAudioRequest++;
    else this.browseTimer = setTimeout(() => void this.loadStageAudio(info), now ? 0 : 350);
  }

  /** Loads a world's music and sound palette for the sound test (visuals stay as they are). */
  async auditionStage(id: string): Promise<void> {
    const info = getStage(id);
    if (info) await this.loadStageAudio(info);
  }

  /** The block impact sound for a stage; classic block style plays the classic glass blocks. */
  private stageMaterial(m: StageManifest): { material: StageAudio['material']; materialKey: string } {
    if (getSettings().graphics.blockStyle === 'classic') return { material: resolveMaterialAudio('glass'), materialKey: 'glass' };
    const ref = m.sfx.material as string | MaterialAudioInput | undefined;
    return { material: resolveMaterialAudio(ref), materialKey: typeof ref === 'string' ? ref : ref ? `${m.id}:custom` : 'glass' };
  }

  /** A stage's audio-file track with its beat metadata (track.json). */
  private fileTrack(info: StageInfo, src: string, metaPath: string | undefined, title: string): { url: string; meta: FileTrackMeta; stems: { url: string; layer: number; gain: number }[] } | null {
    const url = resolveAsset(info.dir, src);
    const raw = metaPath ? (readTrackMeta(info, metaPath) as Partial<FileTrackMeta> | undefined) : undefined;
    if (!url) return null;
    // Stems resolve relative to the stage folder; missing files are skipped (logged) rather than fatal.
    const stems = (raw?.stems ?? []).flatMap((s) => {
      const stemUrl = resolveAsset(info.dir, s.src);
      if (!stemUrl) console.warn(`[audio] stem ${s.src} not found in ${info.id}`);
      return stemUrl ? [{ url: stemUrl, layer: s.layer, gain: s.gain ?? 1 }] : [];
    });
    return { url, meta: { title, bpm: raw?.bpm ?? info.manifest?.music.bpm ?? 120, beatsPerBar: raw?.beatsPerBar ?? 4, offset: raw?.offset ?? 0, loop: raw?.loop, sections: raw?.sections, stems: raw?.stems }, stems };
  }

  /** Every playable track: every world's music, then the player's own files. */
  async catalog(): Promise<CatalogTrack[]> {
    const out: CatalogTrack[] = [];
    for (const st of availableStages()) {
      const m = st.manifest;
      if (!m) continue;
      for (const t of m.music.tracks) out.push({ id: `stage:${m.id}:${t.id}`, title: t.title, subtitle: m.name, bpm: t.bpm ?? m.music.bpm, source: 'world' });
    }
    for (const u of await this.userMusic.list()) out.push({ id: `user:${u.id}`, title: u.name, subtitle: 'Your music', bpm: Math.round(u.analysis.bpm), source: 'user' });
    return out;
  }

  /** Resolves a catalog id to audio the music director can play. */
  async trackAudio(id: string): Promise<StageAudio | null> {
    if (id.startsWith('user:')) {
      const uid = id.slice(5);
      const track = (await this.userMusic.list()).find((t) => t.id === uid);
      const url = track ? await this.userMusic.url(uid) : null;
      if (!track || !url) return null;
      const a = track.analysis;
      return { id, bpm: a.bpm, beatsPerBar: 4, composition: null, file: { url, meta: { title: track.name, bpm: a.bpm, beatsPerBar: 4, offset: a.offset, sections: a.sections } }, ambience: null, ambienceLevel: 0, sfxPreset: this.audio.stage?.sfxPreset ?? 'glass' };
    }
    const [, stageId, trackId] = id.split(':');
    const info = getStage(stageId ?? '');
    const m = info?.manifest;
    const spec = m?.music.tracks.find((t) => t.id === trackId);
    if (!info || !m || !spec) return null;
    if (spec.kind === 'file') {
      const file = this.fileTrack(info, spec.src, spec.meta, spec.title);
      return file ? { id, bpm: file.meta.bpm, beatsPerBar: file.meta.beatsPerBar ?? 4, composition: null, file, ambience: null, ambienceLevel: 0, sfxPreset: m.sfx.preset } : null;
    }
    const composition = (await loadMusicModule(info, spec.src)) as Composition;
    return { id, bpm: composition.bpm, beatsPerBar: composition.beatsPerBar, composition, file: null, ambience: null, ambienceLevel: 0, sfxPreset: m.sfx.preset };
  }

  /** Plays a catalog track instead of the world's music; null returns to the world's music. */
  async playTrack(id: string | null): Promise<boolean> {
    if (id === this.currentTrackId) return true;
    const audio = id ? await this.trackAudio(id) : null;
    if (id && !audio) return false;
    this.currentTrackId = id;
    await this.audio.setOverride(audio);
    return true;
  }

  /** A short note naming the music at the start of a game, so the player always knows what plays. */
  private announceTrack(stageId: string): void {
    const m = getStage(stageId)?.manifest;
    const ownId = this.gameWorldTrack?.stageId === stageId ? this.gameWorldTrack.trackId : m ? GameShell.defaultTrackId(m) : undefined;
    const own = m?.music.tracks.find((t) => t.id === ownId);
    const override = this.currentTrackId;
    void (override ? this.catalog().then((c) => c.find((t) => t.id === override)?.title) : Promise.resolve(own?.title)).then((title) => {
      if (title) toast(`Now playing: ${title}`, 'info', 3500);
    });
  }

  /** Free play: the world's music, a shuffled track or the chosen track (Music Room, or the player's level). */
  private async applyFreePlayMusic(choice = getSettings().setup.music): Promise<void> {
    if (choice === 'stage') {
      await this.playTrack(null);
      return;
    }
    if (choice === 'shuffle') {
      const tracks = await this.catalog();
      const pick = tracks[Math.floor(Math.random() * tracks.length)];
      await this.playTrack(pick?.id ?? null);
      return;
    }
    if (!(await this.playTrack(choice))) await this.playTrack(null);
  }

  /** Starts audio from a user gesture (boot screen, first input). */
  unlockAudio(): void {
    if (this.audio.unlocked) return;
    void this.audio.unlock().then((ok) => appStore.setState({ audioUnlocked: ok }));
  }

  /** Turns the sound off at a press, and on again. The music goes on unheard, so it is still in time when it comes back. */
  toggleMute(): void {
    const { enabled, muted } = getSettings().audio;
    if (enabled && !muted) {
      updateSection('audio', { muted: true });
      return;
    }
    updateSection('audio', { enabled: true, muted: false });
    // With sound turned off in the settings there may never have been any.
    this.unlockAudio();
  }

  /** Gamepad rumble scaled by the controller settings; a phone hums for a moment instead. */
  rumble(strong: number, weak: number, ms: number): void {
    if (this.input.lastDevice === 'touch') {
      if (getSettings().touch.vibration) navigator.vibrate?.(Math.round(Math.max(10, ms * 0.22)));
      return;
    }
    const c = getSettings().controller;
    if (!c.rumble || this.input.lastDevice !== 'gamepad') return;
    this.input.gamepad.rumble(strong * c.rumbleStrength, weak * c.rumbleStrength, ms);
  }

  private hapticsFor(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'hardDrop') this.rumble(0.25, 0.45, 70);
      else if (e.type === 'lineClear') {
        const k = Math.min(1, e.lines / 4 + (e.spin !== 'none' ? 0.3 : 0) + (e.perfectClear ? 0.5 : 0));
        this.rumble(0.3 + k * 0.6, 0.4 + k * 0.4, 90 + k * 260);
      } else if (e.type === 'gameOver') this.rumble(0.8, 0.6, 600);
      else if (e.type === 'levelUp') this.rumble(0.2, 0.5, 160);
      else if (e.type === 'explosion' && e.order === 0) this.rumble(0.75, 0.6, 220);
      else if (e.type === 'rowShift') this.rumble(0.7, 0.3, 380);
      else if (e.type === 'garbage' && !e.blocked) this.rumble(0.45, 0.2, 110);
      else if (e.type === 'ability' && e.state === 'used') this.rumble(0.2, 0.5, 120);
    }
  }

  /** The stage shown behind menus: the last selection, else the first available. */
  menuStageId(): string {
    const s = getSettings();
    const chosen = getStage(s.setup.stageId);
    if (chosen?.available && chosen.manifest) return chosen.id;
    return availableStages()[0]?.id ?? s.setup.stageId;
  }

  /** Ensures a stage is on screen before play, showing the loading screen while it builds. */
  private async ensureStage(stageId: string, mode?: ModeDefinition): Promise<void> {
    const manager = this.stageManager;
    if (!manager || manager.isShown(stageId)) return;
    const info = getStage(stageId);
    if (!info?.available) return;
    const report = (progress: number): void => appStore.setState({ loading: { stageId, label: info.manifest?.name ?? stageId, progress, mode } });
    report(0);
    navigate('loading', true);
    this.building = true;
    // Under a picture nobody sees the world before it go.
    const ok = await manager.show(stageId, { transition: this.covered ? 0 : 1.2, onProgress: report });
    this.building = false;
    if (!ok) toast(`${info.manifest?.name ?? stageId} could not be loaded; playing in the neutral space instead.`, 'warning', 6000);
  }

  private createDebugView(canvas: HTMLCanvasElement): GameView {
    const view = new DebugView(canvas, paletteFor(getSettings().accessibility.highContrast));
    const apply = (): void => {
      const s = getSettings();
      view.palette = paletteFor(s.accessibility.highContrast);
      view.showGhost = s.gameplay.ghost;
      view.ghostOpacity = s.gameplay.ghostOpacity;
      view.showGrid = s.gameplay.grid;
      view.nextCount = s.gameplay.nextCount;
      view.showNext = s.gameplay.showNext;
      view.showHold = s.gameplay.showHold;
    };
    apply();
    settingsStore.subscribe(apply);
    appStore.setState({ renderer: { backend: 'canvas2d', adapter: 'Canvas 2D (debug view)', fallback: false } });
    return view;
  }

  /** GPU device lost (driver reset, sleep): pause and rebuild the renderer on a fresh canvas. */
  private async recoverRenderer(canvas: HTMLCanvasElement, reason: string): Promise<void> {
    this.pause();
    toast(`The graphics device was reset (${reason}). Restoring…`, 'warning', 6000);
    const old = this.view;
    this.view = null;
    this.renderSystem = null;
    try {
      old?.dispose();
    } catch {
      /* already lost */
    }
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    this.view = await this.createView(fresh);
    this.handleResize();
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.detach();
    this.view?.dispose();
  }

  // ------------------------------------------------------------------ persistence

  private setupPersistence(): void {
    settingsStore.subscribe(() => {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.flushSettings(), 400);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.flushSettings();
    });
  }

  flushSettings(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    void this.settingsRepo.save(getSettings()).catch((err: unknown) => console.error('[storage] settings save failed', err));
  }

  async saveProgress(progress: Progress): Promise<void> {
    progressStore.setState({ progress });
    await this.progressRepo.save(progress);
  }

  /** Reads what the player has done so far. What was played before there were levels and achievements counts as well. */
  async loadProgress(): Promise<void> {
    const [stored, lifetime] = [await this.progressRepo.load(), await this.statsRepo.load()];
    progressStore.setState({ progress: stored, lifetime });
    if (stored.seeded) return;
    try {
      const progress = structuredClone(stored);
      catchUp(progress, lifetime, await this.highScores.all(), new Date());
      await this.saveProgress(progress);
    } catch (err) {
      console.error('[storage] earlier games could not be counted', err);
    }
  }

  /** Begins again at level one: only settings, modes of the player's own and high scores stay. */
  async eraseProgress(): Promise<void> {
    progressStore.setState({ lifetime: await this.statsRepo.reset() });
    await this.saveProgress(emptyProgress());
  }

  // ------------------------------------------------------------------ input

  private setupInput(): void {
    const im = this.input;
    im.attach();
    this.mouse.attach();
    this.mouse.enabled = getSettings().gameplay.mouseControl;
    subscribeSettings(
      (s) => s.gameplay.mouseControl,
      (on) => (this.mouse.enabled = on),
    );
    const applyBindings = (): void => {
      const s = getSettings();
      im.setBindings(s.keyboard, s.gamepad, s.controller.swapConfirmBack);
      im.setXRBindings(s.xr);
      const c = s.controller;
      im.setHighRatePolling(c.highRatePolling);
      im.setTuning({
        deadzoneInner: c.deadzoneInner,
        deadzoneOuter: c.deadzoneOuter,
        stickThreshold: c.stickThreshold,
        triggerThreshold: c.triggerThreshold,
        activePadId: c.activePadId,
        ignoredPadIds: c.ignoredPadIds,
        profiles: c.profiles,
      });
    };
    applyBindings();
    subscribeSettings((s) => s.keyboard, applyBindings);
    subscribeSettings((s) => s.gamepad, applyBindings);
    subscribeSettings((s) => s.controller, applyBindings);
    subscribeSettings((s) => s.xr, applyBindings);
    subscribeSettings(
      (s) => s.gameplay,
      () => this.session?.setHandling(handlingFromSettings(getSettings())),
    );
    im.setContext('menu');
    this.touch.attach();
    const applyTouch = (): void => {
      const t = getSettings().touch;
      Object.assign(this.touch, { gestures: t.controls !== 'buttons', sensitivity: t.sensitivity, tapSides: t.tapSides });
      this.arrange();
    };
    applyTouch();
    subscribeSettings((s) => s.touch, applyTouch);
    subscribeSettings((s) => s.interface.hudScale, () => this.arrange());
    if (matchMedia('(pointer: coarse) and (hover: none)').matches) this.setDevice('touch');
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'mouse') this.setDevice('touch');
        else if (appStore.getState().device === 'touch') this.setDevice('keyboard');
      },
      { capture: true },
    );
    im.onAnyInput((e) => {
      const state = appStore.getState();
      if (e.device === 'gamepad') {
        const info = im.gamepad.connectedPads().find((p) => p.index === e.pad);
        const override = info ? getSettings().controller.profiles[info.id]?.family : undefined;
        const family = override && override !== 'auto' ? override : (info?.family ?? 'generic');
        if (state.device !== 'gamepad' || state.padFamily !== family) appStore.setState({ device: 'gamepad', padFamily: family });
        this.arrange();
      } else if (e.device === 'keyboard') this.setDevice('keyboard');
    });
    im.onGameplay((e) => this.handleGameplayAction(e));
    im.onFocusLost(() => {
      if (this.session && (this.session.status === 'running' || this.session.status === 'countdown')) this.pause();
    });
    im.onConnection((pad, connected) => {
      appStore.setState({ pads: im.gamepad.connectedPads() });
      toast(`${pad.name} ${connected ? 'connected' : 'disconnected'}`, connected ? 'success' : 'warning');
      if (!connected && this.session?.status === 'running') this.pause();
    });
  }

  /** What the player uses now: the hints name its keys, and buttons for the thumbs are only there for fingers. */
  private setDevice(device: 'keyboard' | 'touch'): void {
    if (appStore.getState().device === device) return;
    appStore.setState({ device });
    this.arrange();
  }

  private handleGameplayAction(e: ActionEvent<InputAction>): void {
    if (e.action === 'mute') {
      // Wherever its button is: in a game, paused or not, and in a replay.
      if (e.down && ['game', 'replay'].includes(appStore.getState().screen)) this.toggleMute();
      return;
    }
    if (e.down) this.mouse.yieldToOtherDevice();
    if (e.action === 'pause') {
      if (e.down) this.togglePause();
      return;
    }
    if (e.action === 'confirm' || e.action === 'back') return;
    if (e.action === 'practiceUndo' || e.action === 'practiceReset') {
      if (e.down && this.session?.mode.id === 'practice') {
        if (e.action === 'practiceUndo') this.practiceUndo();
        else this.practiceReset();
      }
      return;
    }
    this.session?.handleAction(e.action as GameAction, e.down, e.time);
  }

  /** Gameplay actions currently held (DAS pre-charge on start/resume). */
  private heldGameActions(): GameAction[] {
    return GAME_ACTIONS.filter((a) => this.input.isActionHeld(a));
  }

  // ------------------------------------------------------------------ session lifecycle

  startGame(options: StartOptions): void {
    void this.startGameAsync(options);
  }

  private async startGameAsync(input: StartOptions): Promise<void> {
    this.stopReplay();
    this.lastOptions = input;
    this.clearVoyage();
    let options = input;
    let voyageRules: SessionConfig['rules'] = {};
    if (input.modeId === 'voyage') {
      const { campaign } = getCampaign('voyage');
      const area = input.voyage?.areaId ?? campaign?.areas[0]?.id ?? '';
      const difficulty = input.voyage?.difficulty ?? 'standard';
      if (campaign) {
        const plan = planVoyage(campaign, area, difficulty);
        const first = plan.legs[0] as VoyageLeg;
        this.voyage = new VoyageRun(plan);
        options = { ...input, stageId: first.stage, variantId: `${difficulty}@${plan.startAreaId}`, voyage: { areaId: plan.startAreaId, difficulty } };
        voyageRules = { goal: { kind: 'lines', lines: plan.totalLines }, startLevel: first.level };
      }
    }
    // The player's level (level creator) brings its own music and blocks to free play.
    const level = options.modeId !== 'voyage' ? activeLevel(getSettings()) : null;
    const musicChoice = (level && level.stageId === options.stageId ? levelMusic(level) : null) ?? getSettings().setup.music;
    const mode = modeOf(options.modeId, options.variantId);
    this.renderSystem?.setGameLook(blocksFor(mode, level && level.stageId === options.stageId ? levelBlocks(level) : null), mode.look.pieceColors);
    await this.ensureStage(options.stageId, options.modeId === 'voyage' ? undefined : mode);
    await this.renderSystem?.prepareShape(mode.baseRules.grid ?? 'square');
    const stageInfo = getStage(options.stageId);
    const manifest = stageInfo?.manifest;
    // Free play with world music: the world's tracks take turns, one game each (the first game
    // plays its default track). Menus, world previews and Voyage keep each world's default track.
    const turn = options.modeId !== 'voyage' && musicChoice === 'stage' && manifest ? this.worldRotation.next(manifest.id, manifest.music.tracks.map((t) => t.id), manifest.music.defaultTrack) : undefined;
    this.gameWorldTrack = turn && manifest ? { stageId: manifest.id, trackId: turn } : null;
    const wanted = turn ?? (manifest ? GameShell.defaultTrackId(manifest) : undefined);
    // The world may have been previewed without its music (music previews off), or be playing another of its tracks.
    if (stageInfo?.available && (this.audio.stageId !== options.stageId || this.audio.stage?.trackId !== wanted)) await this.loadStageAudio(stageInfo, wanted);
    if (options.modeId === 'voyage') await this.playTrack(null);
    else await this.applyFreePlayMusic(musicChoice);
    this.announceTrack(options.stageId);
    const s = getSettings();
    const config: SessionConfig = {
      ...options,
      handling: handlingFromSettings(s),
      rules: { ...rulesFromSettings(s, mode, options.variantId), ...voyageRules },
    };
    const session = new GameSession(config);
    session.heldAtStart = () => this.heldGameActions();
    this.session = session;
    this.tally = new GameTally();
    this.finishing = false;
    this.resultsAt = 0;
    this.lostBy = null;
    this.modsReadTick = -1;
    this.panel = 0;
    this.syncMods(session.engine, performance.now());
    this.arrange();
    const linesGoal = session.engine.rules.goal.kind === 'lines' ? session.engine.rules.goal.lines : null;
    const timeLimit = session.engine.rules.goal.kind === 'time' ? session.engine.rules.goal.ms : null;
    hudStore.setState({
      visible: true,
      modeId: mode.id,
      byTime: mode.metric === 'time',
      score: 0,
      level: session.engine.level,
      lines: 0,
      linesGoal,
      timeLimitMs: timeLimit,
      combo: -1,
      backToBack: -1,
      hold: null,
      holdUsed: false,
      next: session.engine.preview(6),
      pieces: 0,
      piecesGoal: session.engine.rules.goal.kind === 'pieces' ? session.engine.rules.goal.pieces : null,
      halfTurns: session.engine.rules.rotation180,
      inputs: 0,
      callouts: [],
      intro: 'ready',
      countdown: null,
      danger: false,
      timeGain: null,
      ending: null,
      best: null,
      voyage: this.voyage ? { leg: 1, legs: this.voyage.plan.legs.length, stage: getStage(this.voyage.current.stage)?.manifest?.name ?? this.voyage.current.stage } : null,
    });
    if (this.voyage) hudStore.setState({ linesGoal: this.voyage.current.endLines });
    void this.highScores.top(highScoreKey(mode.id, options.variantId), rankingOf(mode), 1).then((top) => {
      const best = top[0];
      hudStore.setState({ best: best ? (mode.metric === 'time' ? best.timeMs : best.score) : null });
    });
    appStore.setState({ paused: false, pauseView: 'menu', results: null, loading: null });
    navigate('game');
    this.input.setContext('gameplay');
    session.begin(performance.now());
  }

  /** The world a mode is played in now: the player's pick for it, its home, or the one chosen for play in general. */
  worldFor(mode: ModeDefinition): string {
    return worldFor(getSettings().setup, mode, (id) => {
      const world = getStage(id);
      return Boolean(world?.available && world.manifest && suits(mode, world.manifest));
    });
  }

  /** Begins a game with what is set for a mode. */
  playMode(modeId: ModeId): void {
    const settings = getSettings();
    this.startGame({ modeId, variantId: variantNow(settings, modeId), stageId: this.worldFor(modeNow(settings, modeId)) });
  }

  /** Deletes a mode of the player's own with its scores and their replays. */
  async deleteOwnMode(id: string): Promise<void> {
    dropOwn(id);
    try {
      const gone = await this.highScores.remove((key) => key.startsWith('custom:') && ownIdOf(key.slice('custom:'.length)) === id);
      for (const run of gone) if (run.replayId) await this.replays.remove(run.replayId);
      const progress = structuredClone(progressStore.getState().progress);
      delete progress.modes[countsKey('custom', id)];
      await this.saveProgress(progress);
    } catch (err) {
      console.error('[shell] failed to delete the scores of a mode', err);
    }
  }

  togglePause(): void {
    if (!this.session) return;
    if (appStore.getState().paused) this.resume();
    else this.pause();
  }

  pause(): void {
    const s = this.session;
    if (!s || s.status === 'finished' || appStore.getState().paused) return;
    s.pause(performance.now());
    this.audio.pause();
    appStore.setState({ paused: true, pauseView: 'menu' });
    this.input.setContext('menu');
  }

  resume(): void {
    const s = this.session;
    if (!s || !appStore.getState().paused) return;
    appStore.setState({ paused: false });
    this.input.setContext('gameplay');
    this.audio.resume();
    s.resume(performance.now(), getSettings().gameplay.resumeCountdown);
  }

  restart(): void {
    if (!this.lastOptions) return;
    void this.finishSession('quit', false);
    this.startGame(this.lastOptions);
  }

  private clearVoyage(): void {
    if (this.voyageTimer) clearTimeout(this.voyageTimer);
    this.voyageTimer = null;
    this.voyage = null;
    this.voyagePreloaded.clear();
  }

  /** Voyage: enter new legs as their line goals are reached; preload the next world halfway. */
  private updateVoyage(engine: Engine): void {
    const run = this.voyage;
    if (!run) return;
    const name = (id: string): string => getStage(id)?.manifest?.name ?? id;
    const { completed, entered } = run.advance(engine.lines);
    if (entered) {
      for (const leg of completed) pushCallout({ title: `${name(leg.stage)} cleared`, detail: '', intensity: 0.7, tone: 'level' }, 1800);
      // The speed band only ever rises within a run.
      if (entered.level > engine.level) engine.setLevel(entered.level);
      this.voyageTransition(entered.stage);
      hudStore.setState({ linesGoal: entered.endLines, voyage: { leg: run.index + 1, legs: run.plan.legs.length, stage: name(entered.stage) } });
    }
    const next = run.plan.legs[run.index + 1];
    if (next && run.progress(engine.lines) >= 0.5 && !this.voyagePreloaded.has(next.stage)) {
      this.voyagePreloaded.add(next.stage);
      this.stageManager?.preload(next.stage);
    }
  }

  /** Mid-game world change, started on the next musical bar (its music crossfades on a bar too). */
  private voyageTransition(stageId: string): void {
    const f = this.features.features;
    const barS = f.bpm > 0 ? (60 / f.bpm) * (this.audio.director.current?.beatsPerBar ?? 4) : 0;
    const wait = barS > 0 ? Math.max(0, (1 - f.barPhase) * barS) : 0;
    if (this.voyageTimer) clearTimeout(this.voyageTimer);
    this.voyageTimer = setTimeout(() => {
      this.voyageTimer = null;
      if (this.session && this.voyage) void this.stageManager?.show(stageId, { transition: 2.4 });
    }, wait * 1000);
  }

  /** Leaves the game for the main menu, or for the modes with the main menu behind them. */
  quitToMenu(to: 'main' | 'modes' = 'main'): void {
    if (this.session && this.session.status !== 'finished') void this.finishSession('quit', false);
    this.endSessionView();
    appStore.setState({ screen: to, history: to === 'main' ? [] : ['main'] });
  }

  practiceUndo(): void {
    if (this.session?.undo()) toast('Undid the last placement');
  }

  practiceReset(): void {
    if (this.session?.resetBoard()) toast('Board reset');
  }

  private endSessionView(): void {
    if (this.audio.director.paused) this.audio.resume();
    this.clearVoyage();
    // Menus play the world's own music again, on its default track.
    this.gameWorldTrack = null;
    void this.playTrack(null);
    const info = this.audio.stageId ? getStage(this.audio.stageId) : undefined;
    if (info?.manifest && this.audio.stage?.trackId !== GameShell.defaultTrackId(info.manifest)) void this.loadStageAudio(info);
    this.session = null;
    this.stopReplay();
    this.audio.leaveGame();
    modHudStore.setState({ status: null });
    hudStore.setState({ visible: false, callouts: [], ending: null });
    appStore.setState({ paused: false });
    this.input.setContext('menu');
  }

  /**
   * Voyage progress for a finished run: the legs and areas it completed are recorded, and the best
   * score per start area and difficulty is kept. Nothing is locked behind them (every world and
   * area is always open). Returns whether an area was completed for the first time.
   */
  private recordVoyage(run: VoyageRun, progress: Progress, engine: Engine, outcome: 'complete' | 'gameOver' | 'quit', key: string): boolean {
    if (outcome === 'complete') run.advance(engine.lines);
    const areasBefore = progress.voyage.completedAreas.length;
    for (const leg of run.completed) {
      if (!progress.voyage.completedLegs.includes(leg.stage)) progress.voyage.completedLegs.push(leg.stage);
      const rec = progress.stages[leg.stage] ?? { unlocked: true, completed: false, plays: 0, bestScore: 0, bestLines: 0, lastPlayed: null };
      progress.stages[leg.stage] = { ...rec, unlocked: true, completed: true };
    }
    for (const area of run.completedAreas()) if (!progress.voyage.completedAreas.includes(area)) progress.voyage.completedAreas.push(area);
    progress.voyage.bestScores[key] = Math.max(progress.voyage.bestScores[key] ?? 0, engine.score);
    return progress.voyage.completedAreas.length > areasBefore;
  }

  private async finishSession(outcome: 'complete' | 'gameOver' | 'quit', showResults: boolean): Promise<void> {
    const session = this.session;
    if (!session || this.finishing) return;
    this.finishing = true;
    const engine = session.engine;
    const mode = session.mode;
    const replay = session.runner.started ? session.runner.exportReplay() : null;
    const tally = this.tally.total(engine, outcome === 'complete');
    const timeMs = engine.tick;
    // A race that was not finished has no time; where lasting long is the point, every end counts.
    const ranked = outcome !== 'quit' && mode.metric !== 'none' && (rankingOf(mode) !== 'fastest' || outcome === 'complete');
    let rank: number | null = null;
    let replayId: string | null = null;
    let firstAreaCleared = false;
    let gains: Gains | null = null;
    const voyageRun = mode.id === 'voyage' ? this.voyage : null;
    const key = highScoreKey(mode.id, session.config.variantId);
    try {
      if (replay && engine.stats.pieces > 0 && mode.id !== 'practice') {
        replayId = `r-${Date.now().toString(36)}-${session.seed.toString(36)}`;
        await this.replays.save(replayId, replay, false);
      }
      const previousBest = (await this.highScores.top(key, rankingOf(mode), 1))[0] ?? null;
      if (ranked) {
        const entry: HighScoreEntry = {
          id: `h-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
          key,
          score: engine.score,
          timeMs,
          lines: engine.lines,
          level: engine.level,
          stageId: session.config.stageId,
          date: new Date().toISOString(),
          seed: session.seed,
          stats: { ...engine.stats },
          replayId,
        };
        const added = await this.highScores.add(entry, rankingOf(mode));
        rank = added.rank;
        if (rank !== null && replayId) await this.replays.pin(replayId);
        for (const { replayId: old } of added.gone) if (old) await this.replays.pin(old, false);
      }
      const best = (await this.highScores.top(key, rankingOf(mode), 1))[0] ?? null;
      const isPersonalBest = rank === 1 && (previousBest === null || previousBest.id !== best?.id);
      if (engine.stats.pieces > 0) {
        const lifetime = await this.statsRepo.add(engine.stats, timeMs);
        const progress = structuredClone(progressStore.getState().progress);
        // The areas first: they are achievements as well.
        if (voyageRun) firstAreaCleared = this.recordVoyage(voyageRun, progress, engine, outcome, key);
        const { variantId, stageId } = session.config;
        gains = recordGame(progress, { mode, variantId, key: countsKey(mode.id, variantId), stageId, outcome, tally, beaten: isPersonalBest && previousBest !== null, at: new Date() });
        progressStore.setState({ lifetime });
        await this.saveProgress(progress);
        if (!showResults) tellGains(gains);
      }
      if (showResults) {
        const results: GameResults = {
          modeId: mode.id,
          variantId: session.config.variantId,
          stageId: session.config.stageId,
          outcome,
          verdict: verdictOf(mode, session.config.variantId, engine.rules, outcome === 'complete' ? null : (this.lostBy ?? 'blockOut')),
          score: engine.score,
          timeMs,
          lines: engine.lines,
          level: engine.level,
          stats: { ...engine.stats },
          rank,
          best,
          isPersonalBest,
          replayId,
          gains,
          voyage: voyageRun
            ? {
                legsCleared: voyageRun.completed.length,
                legs: voyageRun.plan.legs.length,
                lastStage: getStage(voyageRun.current.stage)?.manifest?.name ?? voyageRun.current.stage,
                lastStageId: voyageRun.current.stage,
                areaName: getCampaign('voyage').campaign?.areas.find((a) => a.id === voyageRun.plan.startAreaId)?.name ?? voyageRun.plan.startAreaId,
              }
            : null,
        };
        appStore.setState({ results });
        // A Voyage area cleared for the first time gets its chime.
        if (firstAreaCleared) window.setTimeout(() => this.audio.play('unlock'), 900);
      }
    } catch (err) {
      console.error('[shell] failed to save results', err);
      toast('Could not save this result.', 'warning');
    }
  }

  // ------------------------------------------------------------------ replays

  async watchReplay(replayId: string, stageId: string): Promise<void> {
    const replay = await this.replays.load(replayId);
    if (!replay) {
      toast('That replay is no longer stored.', 'warning');
      return;
    }
    this.session = null;
    const from = appStore.getState().screen;
    this.replayReturn = from;
    const played = new ReplaySession(replay, stageId);
    const { mode } = played;
    this.renderSystem?.setGameLook(blocksFor(mode, null), mode.look.pieceColors);
    // A replay is seen in the world that is there. One without blocks of this shape gives way to the one it was played in.
    if (!suits(mode, getStage(this.stageManager?.activeId ?? '')?.manifest)) await this.ensureStage(stageId, mode);
    await this.renderSystem?.prepareShape(mode.baseRules.grid ?? 'square');
    const { screen } = appStore.getState();
    if (screen === 'loading') {
      // The way back leads to where the replay was opened, not to the loading screen.
      navigate(from, true);
      appStore.setState({ loading: null });
    } else if (screen !== from) return; // Getting ready took a moment: whoever has gone elsewhere meanwhile stays there.
    this.replaySession = played;
    this.modsReadTick = -1;
    this.panel = 0;
    this.syncMods(this.replaySession.engine, performance.now());
    this.arrange();
    hudStore.setState({ visible: true, modeId: mode.id, byTime: mode.metric === 'time', intro: null, countdown: null, callouts: [], best: null, linesGoal: null, timeLimitMs: null, timeGain: null, ending: null });
    navigate('replay');
    this.input.setContext('menu');
  }

  /** Leaves the replay viewer for the screen it was opened from (Results or High scores). */
  closeReplay(): void {
    const ret = this.replayReturn;
    this.stopReplay();
    const state = appStore.getState();
    if (ret === 'results' && state.results) {
      const history = [...state.history];
      if (history[history.length - 1] === 'results') history.pop();
      appStore.setState({ screen: 'results', history });
    } else goBack();
  }

  stopReplay(): void {
    if (!this.replaySession) return;
    this.replaySession = null;
    this.audio.leaveGame();
    modHudStore.setState({ status: null });
    hudStore.setState({ visible: false });
  }

  // ------------------------------------------------------------------ frame loop

  onFrame(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  onGameEvents(listener: (events: readonly GameEvent[]) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  get elapsedMs(): number {
    return this.session?.elapsedMs ?? this.replaySession?.engine.tick ?? 0;
  }

  /** What the clock beside the well shows, ms: the time that is left where it runs out, the time gone by elsewhere. */
  get clockMs(): number {
    const engine = this.session?.engine ?? this.replaySession?.engine;
    return (engine ? timeLeft(engine) : null) ?? this.elapsedMs;
  }

  /** Uses the power-up in this slot (0 to 2): the HUD's buttons. */
  useAbility(slot: number): void {
    const action = (['ability1', 'ability2', 'ability3'] as const)[slot];
    const now = performance.now();
    if (!action) return;
    this.session?.handleAction(action, true, now);
    this.session?.handleAction(action, false, now);
  }

  /** Forces the world progression (0..1) for previews: a world's full evolution at once. */
  previewProgress: number | null = null;

  private goalProgress(engine: Engine | null): number {
    if (this.previewProgress !== null) return this.previewProgress;
    if (!engine) return 0;
    const goal = engine.rules.goal;
    if (goal.kind === 'lines') return Math.min(1, engine.lines / goal.lines);
    if (goal.kind === 'time') return Math.min(1, engine.tick / goal.ms);
    // No goal (Zen, endless Marathon): worlds evolve over the first 60 lines.
    return Math.min(1, engine.lines / 60);
  }

  /** Frame limiter: simulation and input run every rAF; only rendering is capped. */
  private shouldRender(now: number): boolean {
    // Nothing is drawn under a still picture, but for the first frames of a world that has just been
    // built: it warms up behind the loading screen, and the game starts without a hitch.
    if (this.covered && (this.building || appStore.getState().screen !== 'loading')) return false;
    const cap = getSettings().graphics.fpsCap;
    // The headset sets the pace in VR; the desktop frame cap must never drop headset frames.
    if (cap === 'display' || this.externalFrames) return true;
    const refresh = this.renderSystem?.perf.refreshHz ?? 60;
    const target = cap === 'half' ? refresh / 2 : cap === 'third' ? refresh / 3 : Number(cap);
    if (!(target > 0) || target >= refresh - 0.5) return true;
    return now - this.lastRender >= 1000 / target - 1.5;
  }

  /** Mouse-wheel camera zoom during play (Camera → zoom sensitivity). */
  private readonly handleWheel = (e: WheelEvent): void => {
    if (!this.session || appStore.getState().paused) return;
    const cam = getSettings().camera;
    const zoom = Math.min(1.25, Math.max(0.8, cam.zoom - e.deltaY * 0.0004 * cam.zoomSensitivity));
    if (Math.abs(zoom - cam.zoom) > 1e-4) updateSection('camera', { zoom: Math.round(zoom * 100) / 100 });
  };

  private readonly handleResize = (): void => {
    this.arrange();
    this.view?.setLayout?.(hudStore.getState().layout);
    this.view?.resize();
    this.syncRect();
  };

  /** Sets the well, the pieces outside it and the display into this screen, for this game and this way of playing. */
  private arrange(): void {
    const { touch, interface: ui } = getSettings();
    const engine = this.session?.engine ?? this.replaySession?.engine ?? null;
    const style = getComputedStyle(document.documentElement);
    const safe = (side: string): number => parseFloat(style.getPropertyValue(`--safe-${side}`)) || 0;
    const layout = screenLayout({
      width: window.innerWidth,
      height: window.innerHeight,
      safe: { top: safe('top'), right: safe('right'), bottom: safe('bottom'), left: safe('left') },
      hud: ui.hudScale,
      buttons: appStore.getState().device === 'touch' && this.session && touch.controls !== 'gestures' ? touch.buttonSize : null,
      power: Boolean(engine?.mods?.status().energy),
      panel: this.panel,
      replay: this.replaySession !== null,
    });
    if (JSON.stringify(layout) === JSON.stringify(hudStore.getState().layout)) return;
    this.view?.setLayout?.(layout);
    hudStore.setState({ layout });
  }

  /** Where the well is on the screen; the display is only drawn again when that changed. */
  private syncRect(): void {
    const boardRect = this.view?.boardRect() ?? null;
    if (boardRect !== hudStore.getState().boardRect) hudStore.setState({ boardRect });
  }

  private readonly listenerDir = new Vector3();

  /** XR takes over the frame loop while presenting (window rAF may be paused by the headset). */
  beginExternalFrames(): void {
    this.externalFrames = true;
    cancelAnimationFrame(this.rafId);
    this.syncPicture();
  }

  endExternalFrames(): void {
    if (!this.externalFrames) return;
    this.externalFrames = false;
    this.lastFrame = 0;
    this.rafId = requestAnimationFrame(this.frame);
    this.syncPicture();
  }

  externalFrame(now: number): void {
    this.frame(now);
  }

  /** The narrow surface the XR manager drives. */
  private xrHost(): XRHost {
    return {
      renderSystem: () => this.renderSystem,
      input: this.input,
      beginExternalFrames: () => this.beginExternalFrames(),
      endExternalFrames: () => this.endExternalFrames(),
      externalFrame: (now) => this.externalFrame(now),
      appState: () => ({ screen: appStore.getState().screen, paused: appStore.getState().paused, running: this.session?.status === 'running' }),
      hud: () => {
        const h = hudStore.getState();
        const last = h.callouts[h.callouts.length - 1];
        const { status } = modHudStore.getState();
        const contrast = getSettings().accessibility.highContrast;
        const engine = this.session?.engine;
        return {
          score: h.score,
          level: h.level,
          lines: h.lines,
          timeMs: this.clockMs,
          timeLeft: engine ? timeLeft(engine) !== null : false,
          callout: (status && modeWarning(status)) || (last ? last.title : ''),
          combo: h.combo,
          mode: status ? modeWords(status, (p) => colorNameOf(p, contrast)) : [],
        };
      },
      results: () => {
        const r = appStore.getState().results;
        return r ? { score: r.score, lines: r.lines, title: r.outcome === 'complete' ? 'Complete' : 'Game over' } : null;
      },
      startMode: (mode) => {
        if (mode === 'voyage') {
          const area = getCampaign('voyage').campaign?.areas[0];
          if (area) this.startGame({ modeId: 'voyage', variantId: `standard@${area.id}`, stageId: area.legs[0]?.stage ?? '', voyage: { areaId: area.id, difficulty: 'standard' } });
        } else this.playMode(mode);
      },
      modes: () => MODES_IN_VR,
      pause: () => this.pause(),
      resume: () => this.resume(),
      restart: () => this.restart(),
      quitToMenu: () => this.quitToMenu(),
      stages: () => availableStages().filter((st) => st.manifest).map((st) => ({ id: st.id, name: st.manifest?.name ?? st.id })),
      currentStage: () => getSettings().setup.stageId,
      chooseStage: (id) => {
        updateSection('setup', { stageId: id });
        void this.stageManager?.show(id, { transition: 1.2 });
      },
      onHaptic: (l) => {
        this.hapticListeners.add(l);
        return () => this.hapticListeners.delete(l);
      },
    };
  }

  private readonly frame = (now: number): void => {
    if (!this.externalFrames) this.rafId = requestAnimationFrame(this.frame);
    const t = performance.now();
    const dt = Math.min(0.1, Math.max(0, (t - (this.lastFrame || t)) / 1000));
    this.lastFrame = t;
    this.input.poll(t);
    this.mouse.sync(t);
    this.touch.sync(t);
    const beats = this.features.update(t, dt);
    if (beats.length > 0) {
      this.pendingBeats.push(...beats);
      // Only real music produces visual beat cues (not the silent metronome stand-in).
      if (this.audio.hub.playing && hasCueListeners()) for (const b of beats) emitCue({ kind: 'beat', downbeat: b.downbeat });
    }
    // No world is there to hear the beats that pass under a picture.
    if (this.covered) this.pendingBeats.length = 0;
    let events: GameEvent[] = [];
    const session = this.session;
    if (session) events = session.update(t);
    else if (this.replaySession) events = this.replaySession.update(t);
    const engine = session?.engine ?? this.replaySession?.engine ?? null;
    if (events.length > 0) {
      for (const c of describeEvents(events, engine?.mods?.has('comboWell'))) pushCallout(c);
      this.tellModes(events);
      if (session) this.tally.count(events);
      this.eventListeners.forEach((l) => l(events));
      this.hapticsFor(events);
    }
    if (session && this.voyage && session.status === 'running') this.updateVoyage(session.engine);
    if (engine) this.audio.onGameEvents(events, engine, dt);
    if (engine) {
      this.syncHud(t);
      this.syncMods(engine, t);
      this.countDown(engine);
    }
    this.renderSystem?.tickPerf(t);
    const cam = this.renderSystem?.cameraRig.camera;
    const lp = this.listenerPose;
    if (this.xr?.listenerPose(lp)) this.audio.setListener(lp.position.x, lp.position.y, lp.position.z, lp.forward.x, lp.forward.y, lp.forward.z);
    else if (cam) {
      cam.getWorldDirection(this.listenerDir);
      this.audio.setListener(cam.position.x, cam.position.y, cam.position.z, this.listenerDir.x, this.listenerDir.y, this.listenerDir.z);
    }
    if (events.length > 0 && this.hapticListeners.size > 0) {
      for (const e of events) {
        const kind = e.type === 'hardDrop' ? 'drop' : e.type === 'lock' ? 'lock' : e.type === 'lineClear' ? (e.lines >= 4 ? 'quad' : 'clear') : null;
        if (kind) this.hapticListeners.forEach((l) => l(kind));
      }
    }
    if (this.shouldRender(t)) {
      this.view?.render({
        now: t,
        dt: Math.min(0.1, (t - (this.lastRender || t)) / 1000),
        engine,
        events: this.pendingEvents.length > 0 ? [...this.pendingEvents, ...events] : events,
        paused: appStore.getState().paused,
        audio: this.features.features,
        beats: this.pendingBeats.length > 0 ? this.pendingBeats.splice(0) : [],
        progress: this.goalProgress(engine),
        musicActive: this.audio.hub.playing,
      });
      this.pendingEvents.length = 0;
      this.lastRender = t;
      this.syncRect();
    } else if (events.length > 0) {
      // Keep events for the next rendered frame so effects are never lost.
      this.pendingEvents.push(...events);
    }
    this.frameListeners.forEach((l) => l(now, dt));
    if (session && session.status === 'finished' && !this.finishing) {
      const outcome = session.engine.phase === 'complete' ? 'complete' : 'gameOver';
      // First the stack collapses, or rises as light; the results follow once that is over.
      if (this.resultsAt === 0) {
        this.resultsAt = t + (outcome === 'gameOver' ? GAME_OVER_COLLAPSE_MS : WIN_MS);
        hudStore.setState({ ending: describeEnding(session.engine, session.mode, this.lostBy, hudStore.getState().best, formatTime) });
      }
      if (t >= this.resultsAt) {
        this.resultsAt = 0;
        void this.finishSession(outcome, true).then(() => {
          this.input.setContext('menu');
          navigate('results', true);
        });
      }
    }
  };

  /** What the HUD keeps on show of single moments: time that was won, and why a game was lost. */
  private tellModes(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'gameOver') this.lostBy = e.reason;
      else if (e.type === 'clock') hudStore.setState({ timeGain: { id: ++this.gains, ms: e.addedMs } });
    }
  }

  /** What the modifiers are up to, for the panel beside the well. */
  private syncMods(engine: Engine, now: number): void {
    if (!engine.mods) {
      if (modHudStore.getState().status) modHudStore.setState({ status: null });
      return;
    }
    if (engine.tick === this.modsReadTick || (now - this.modsReadAt < MODS_EVERY_MS && engine.tick > this.modsReadTick && this.modsReadTick >= 0)) return;
    this.modsReadAt = now;
    this.modsReadTick = engine.tick;
    const status = engine.mods.status();
    modHudStore.setState({ status });
    // A panel that has come stays, so that the well does not go up and down.
    const panel = panelOf(status);
    if (panel > this.panel) {
      this.panel = panel;
      this.arrange();
    }
  }

  /** The last ten seconds are counted aloud. */
  private countDown(engine: Engine): void {
    const left = engine.isOver ? null : timeLeft(engine);
    const second = left === null || left > 10_000 || left <= 0 ? 0 : Math.ceil(left / 1000);
    if (second > 0 && second !== this.lastSecond) this.audio.play('tick', { gain: second <= 3 ? 1 : 0.6, semitones: second <= 3 ? 5 : 0 });
    this.lastSecond = second;
  }

  private syncHud(now: number): void {
    const e = (this.session?.engine ?? this.replaySession?.engine)!;
    const h = hudStore.getState();
    const next = e.preview(6);
    const intro = this.session?.introPhase(now) ?? null;
    const countdown = this.session?.countdownValue(now) ?? null;
    const shown = getSettings().gameplay.showNext ? nextShown(e, getSettings().gameplay.nextCount) : 0;
    const danger = !e.isOver && e.roomAbove <= 3;
    if (intro !== h.intro && intro !== null) this.audio.play(intro === 'go' ? 'go' : 'countdown');
    if (countdown !== h.countdown && countdown !== null) this.audio.play('countdown');
    if (
      h.score !== e.score ||
      h.level !== e.level ||
      h.lines !== e.lines ||
      h.combo !== e.combo ||
      h.backToBack !== (e.backToBackActive ? e.backToBackCount : -1) ||
      h.hold !== e.hold ||
      h.holdUsed !== e.holdUsed ||
      h.pieces !== e.stats.pieces ||
      h.next.join('') !== next.join('') ||
      h.intro !== intro ||
      h.countdown !== countdown ||
      h.nextShown !== shown ||
      h.danger !== danger
    ) {
      hudStore.setState({
        score: e.score,
        level: e.level,
        lines: e.lines,
        combo: e.combo,
        backToBack: e.backToBackActive ? e.backToBackCount : -1,
        hold: e.hold,
        holdUsed: e.holdUsed,
        pieces: e.stats.pieces,
        inputs: e.stats.inputs,
        next,
        nextShown: shown,
        intro,
        countdown,
        danger,
      });
    }
  }

  /**
   * The AI performs one placement through the normal input path (tests, perf runs, attract demo).
   * Returns false once the session can no longer accept placements.
   */
  aiStep(): boolean {
    const s = this.session;
    if (!s || s.status === 'finished') return false;
    if (s.status !== 'running' || !s.engine.active) return true;
    const placement = choosePlacement(s.engine);
    if (!placement) return false;
    const t = performance.now();
    const actions: GameAction[] = placement.useHold ? ['hold', ...placement.actions] : [...placement.actions];
    actions.forEach((a, i) => {
      s.handleAction(a, true, t + i * 0.01);
      s.handleAction(a, false, t + i * 0.01 + 0.005);
    });
    return true;
  }

  // ------------------------------------------------------------------ navigation helpers for UI

  back(): void {
    goBack();
  }
}

export const shell = new GameShell();
