import { ACESFilmicToneMapping, AgXToneMapping, type BufferGeometry, Group, Matrix4, NeutralToneMapping, PMREMGenerator, Scene, type Object3D, SRGBColorSpace, Vector3, WebGPURenderer } from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Settings } from '../../settings/schema';
import { reducedMotion } from '../../settings/store';
import { DEFAULT_PALETTE, paletteFor, type PiecePalette } from '../../config/palette';
import { BoardView } from '../board/BoardView';
import type { GridKind } from '../../game/grid/lattice';
import { createShapeBlock } from '../board/prism';
import { getWell } from '../board/well';
import { CameraRig } from '../camera/CameraRig';
import { DefaultBackdrop } from '../environments/DefaultBackdrop';
import { LightRig } from '../lighting/LightRig';
import { resolveBlockPreset, type BlockMaterialPreset } from '../materials/blockPresets';
import { getBlockDesign } from '../materials/blockDesigns';
import { PostPipeline } from '../postprocessing/PostPipeline';
import { frameUniforms } from '../shaders/uniforms';
import type { BoardRect, GameView, ViewFrame, ViewLayout } from '../view';
import { PerfMonitor } from './PerfMonitor';
import { BurstSystem } from '../particles/BurstSystem';
import { FeedbackDirector } from '../fx/FeedbackDirector';
import { EnvironmentHost } from '../environments/EnvironmentHost';
import { WorldSignals } from '../environments/worldSignals';
import { resolveBackground } from '../environments/living/intensity';
import { createAudioFeatures, type AudioFeatures } from '../../audio/analysis/features';
import type { GameSignals, QualityInfo } from '../../sdk/types';
import { loadBlockGeometry } from '../board/blockLibrary';
import { createRoundedBlock, proceduralBlock } from '../board/blockGeometry';
import { perfStore } from './perfStore';
import { unveil } from './unveil';

const perfStoreSnapshot = () => perfStore.getState();

export type BackendPreference = 'auto' | 'webgpu' | 'webgl2';

export interface AdapterInfo {
  readonly backend: 'webgpu' | 'webgl2';
  readonly vendor: string;
  readonly architecture: string;
  readonly description: string;
  readonly isFallbackAdapter: boolean;
}

export type ToneMap = 'agx' | 'aces' | 'neutral';

/** Hooks other render subsystems (effects, environments) attach to the frame. */
export interface RenderHook {
  update(frame: ViewFrame): void;
}

async function queryAdapter(): Promise<{ vendor: string; architecture: string; description: string; fallback: boolean } | null> {
  try {
    if (!navigator.gpu) return null;
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;
    const info = adapter.info as GPUAdapterInfo & { isFallbackAdapter?: boolean };
    return { vendor: info.vendor, architecture: info.architecture, description: info.description, fallback: info.isFallbackAdapter ?? false };
  } catch {
    return null;
  }
}

function webglRendererName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'WebGL 2';
  } catch {
    return 'WebGL 2';
  }
}

/**
 * Owns the three.js renderer, scene graph and per-frame rendering. Gameplay state is read
 * through ViewFrame; nothing here mutates the engine.
 */
export class RenderSystem implements GameView {
  readonly kind: 'webgpu' | 'webgl2';
  readonly renderer: WebGPURenderer;
  readonly scene = new Scene();
  readonly worldRoot = new Group();
  readonly boardRoot = new Group();
  readonly fxRoot = new Group();
  readonly cameraRig: CameraRig;
  readonly lights = new LightRig();
  readonly board: BoardView;
  readonly post: PostPipeline;
  readonly perf: PerfMonitor;
  readonly backdrop = new DefaultBackdrop();
  /** World-space bursts (environment emitters, creature dust). */
  readonly bursts = new BurstSystem(32768);
  /** Board-space bursts (clears, landings, entrances): they travel with the playfield in VR. */
  readonly boardBursts = new BurstSystem(16384, { inWell: true });
  /**
   * When set (VR), replaces the desktop camera and post-processing: called once per frame after
   * the scene has been updated, to draw it some other way.
   */
  presenter: (() => void) | null = null;
  readonly feedback: FeedbackDirector;
  readonly environments: EnvironmentHost;
  readonly adapter: AdapterInfo;
  private readonly idleAudio: AudioFeatures = createAudioFeatures();
  readonly signals: { danger: number; combo: number; backToBack: number; level: number; clearPulse: number; progress: number; heat: number; clearWave: number; stackHeight: number; pieceX: number } = {
    danger: 0,
    combo: -1,
    backToBack: -1,
    level: 1,
    clearPulse: 0,
    progress: 0,
    heat: 0,
    clearWave: 0,
    stackHeight: 0,
    pieceX: 0,
  };
  /** Heat, the long clear wave and the world clear fronts (fed from presented clears). */
  readonly worldSignals = new WorldSignals();
  private lastEngine: object | null = null;
  private readonly boardOrigin = new Vector3();
  private readonly hooks = new Set<RenderHook>();
  private renderScale = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private dpr = 1;
  private rect: BoardRect | null = null;
  private layout: ViewLayout = { tall: false, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
  /** The screen or its layout changed: the camera is where it belongs in the next picture, without a way there. */
  private reframe = false;
  private readonly v = new Vector3();
  private readonly rayB = new Vector3();
  private readonly boardInverse = new Matrix4();
  private settings: Settings | null = null;
  /** Set when the GPU device was lost; the shell rebuilds the renderer. */
  onLost: ((reason: string) => void) | null = null;

  private constructor(private readonly canvas: HTMLCanvasElement, renderer: WebGPURenderer, adapter: AdapterInfo) {
    this.renderer = renderer;
    this.adapter = adapter;
    this.kind = adapter.backend;
    this.board = new BoardView({ palette: paletteFor(false), preset: resolveBlockPreset('prism') });
    this.cameraRig = new CameraRig(this.board.framing());
    this.boardRoot.add(this.board.group);
    // Named so environment reflections can leave the playfield out.
    this.boardRoot.name = 'board';
    this.fxRoot.name = 'fx';
    this.scene.add(this.backdrop.group, this.worldRoot, this.lights.group, this.boardRoot, this.fxRoot);
    this.post = new PostPipeline(renderer, this.scene, this.cameraRig.camera);
    this.feedback = new FeedbackDirector(this.boardBursts, this.cameraRig, createRoundedBlock());
    this.fxRoot.add(this.bursts.object);
    // They belong to the blocks: a well that turns over takes its dust along.
    this.board.well.add(this.boardBursts.object, this.feedback.ghosts, this.feedback.beams.mesh);
    this.environments = new EnvironmentHost(this);
    this.feedback.onStageEvent = (e) => {
      if (e.kind === 'clear') this.worldSignals.onClear(e, frameUniforms.time.value);
      this.environments.onGameEvent(e);
    };
    this.perf = new PerfMonitor(renderer, adapter.backend === 'webgpu');
    renderer.onDeviceLost = (info) => {
      console.warn('[render] GPU device lost', info);
      this.onLost?.(info.message || info.reason || 'device lost');
    };
  }

  static async create(canvas: HTMLCanvasElement, preference: BackendPreference): Promise<RenderSystem> {
    const forceWebGL = preference === 'webgl2';
    const gpu = forceWebGL ? null : await queryAdapter();
    const renderer = new WebGPURenderer({
      canvas,
      antialias: false,
      alpha: false,
      forceWebGL,
      powerPreference: 'high-performance',
      trackTimestamp: !forceWebGL && gpu !== null,
    });
    await renderer.init();
    const isWebGPU = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
    const adapter: AdapterInfo = isWebGPU
      ? { backend: 'webgpu', vendor: gpu?.vendor ?? '', architecture: gpu?.architecture ?? '', description: gpu?.description ?? '', isFallbackAdapter: gpu?.fallback ?? false }
      : { backend: 'webgl2', vendor: '', architecture: '', description: webglRendererName(), isFallbackAdapter: false };
    if (!isWebGPU && !forceWebGL) console.info('[render] WebGPU unavailable — using the WebGL 2 backend');
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    // Counters accumulate across the pipeline's passes; reset once per frame in render().
    renderer.info.autoReset = false;
    const system = new RenderSystem(canvas, renderer, adapter);
    system.setupEnvironmentLighting();
    return system;
  }

  get adapterLabel(): string {
    const a = this.adapter;
    if (a.backend === 'webgl2') return a.description;
    const parts = [a.vendor, a.architecture, a.description].filter((p) => p && p.length > 0);
    return parts.length > 0 ? parts.join(' ') : 'WebGPU adapter';
  }

  private setupEnvironmentLighting(): void {
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = 0.3;
    room.dispose();
    pmrem.dispose();
  }

  /** Quality information environment components scale with. */
  quality(): QualityInfo {
    const s = this.settings;
    return {
      detail: s?.graphics.environmentDetail ?? 'high',
      particles: s?.graphics.particleDensity ?? 1,
      reflections: s?.graphics.reflections ?? 'low',
      reducedMotion: s ? reducedMotion(s) : false,
      objects: s?.graphics.objects ?? 'solid',
    };
  }

  private blockDesign = 'procedural';
  /** What the blocks of the last game were: squares, hexagons or triangles. */
  private grid: GridKind = 'square';
  /** The cube of the current design, and the blocks of other shapes made so far. */
  private cube: BufferGeometry | null = null;
  private readonly prisms = new Map<string, BufferGeometry>();

  /** The active stage's block theme (preset, colours, geometry); combined with settings in applyBlockStyle. */
  private stageBlocks: { preset: BlockMaterialPreset; palette: PiecePalette | null; geometry: string } = { preset: resolveBlockPreset('prism'), palette: null, geometry: 'framed' };

  setStageBlocks(preset: BlockMaterialPreset, palette: PiecePalette | null, geometry: string): void {
    this.stageBlocks = { preset, palette, geometry };
    this.applyBlockStyle();
  }

  /** What the current game asks of its blocks: a design (a BLOCK_DESIGNS id), and a colour of its own for every piece. */
  private gameLook: { readonly design: string | null; readonly pieceColors: boolean } = { design: null, pieceColors: false };

  setGameLook(design: string | null = null, pieceColors = false): void {
    if (design === this.gameLook.design && pieceColors === this.gameLook.pieceColors) return;
    this.gameLook = { design, pieceColors };
    this.applyBlockStyle();
  }

  /**
   * Classic glass blocks, a chosen design (a player level's or a mode's, else the Block design
   * setting), or the world's own theme. Chosen designs keep the world's colours unless they bring
   * their own; a mode that is played by colours keeps the pieces' own, and high contrast always wins.
   */
  private applyBlockStyle(): void {
    const s = this.settings;
    const classic = s?.graphics.blockStyle === 'classic';
    const design = classic ? null : getBlockDesign(this.gameLook.design ?? s?.graphics.blockDesign ?? '');
    // A design that brings its own colours (Azure's family of blues) uses them; otherwise the world's.
    const palette = s?.accessibility.highContrast ? paletteFor(true) : this.gameLook.pieceColors ? DEFAULT_PALETTE : (design?.palette ?? (classic || !this.stageBlocks.palette ? DEFAULT_PALETTE : this.stageBlocks.palette));
    this.board.setPalette(palette);
    this.feedback.piecePalette = palette;
    const surface = classic ? resolveBlockPreset('prism') : design ? resolveBlockPreset(design.material) : this.stageBlocks.preset;
    // Where colours count, they do not wander as the run goes on.
    const preset = this.gameLook.pieceColors ? { ...surface, hueDrift: 0 } : surface;
    this.board.setPreset(preset);
    // Blocks that hold light tell a landing themselves; the others keep their sparks.
    this.feedback.landingLight = preset.landing ?? 0;
    void this.setBlockDesign(classic ? 'framed' : design ? design.geometry : this.stageBlocks.geometry);
  }

  /** Switches the block geometry to a Blender-authored design (falls back to procedural). */
  async setBlockDesign(id: string): Promise<void> {
    if (id === this.blockDesign) return;
    this.blockDesign = id;
    if (this.grid !== 'square') this.showBlocks();
    const geometry = proceduralBlock(id) ?? (await loadBlockGeometry(id));
    if (this.blockDesign !== id) {
      geometry?.dispose();
      return;
    }
    const old = this.cube;
    this.cube = geometry ?? createRoundedBlock();
    this.showBlocks();
    old?.dispose();
  }

  /** Puts the blocks of the current design on the board, in the shape the game is played with. */
  private showBlocks(): void {
    const { grid, blockDesign: design } = this;
    let g = grid === 'square' ? this.cube : this.prisms.get(`${grid}:${design}`);
    if (!g) {
      g = grid === 'square' ? createRoundedBlock() : createShapeBlock(grid, design);
      if (grid === 'square') this.cube = g;
      else this.prisms.set(`${grid}:${design}`, g);
    }
    this.board.setBlockGeometry(g);
    this.feedback.setGeometry(g);
  }

  /** Compiles what blocks of a shape need, so that the first game with them does not begin with a stall. */
  async prepareShape(grid: GridKind): Promise<void> {
    try {
      await this.board.prepareShape(grid, (root) => this.precompile(root));
    } catch (err) {
      console.warn('[render] blocks will compile on first use', err);
    }
  }

  addHook(hook: RenderHook): () => void {
    this.hooks.add(hook);
    return () => this.hooks.delete(hook);
  }

  setToneMapping(mode: ToneMap, exposure: number): void {
    this.renderer.toneMapping = mode === 'aces' ? ACESFilmicToneMapping : mode === 'neutral' ? NeutralToneMapping : AgXToneMapping;
    this.renderer.toneMappingExposure = exposure;
  }

  applySettings(s: Settings): void {
    this.settings = s;
    const g = s.graphics;
    this.renderScale = g.renderScale;
    this.post.configure({
      enabled: g.postProcessing,
      antialias: g.antialias,
      renderScale: g.renderScale,
      upscaler: g.upscaler,
      bloom: g.bloom * (s.accessibility.flashReduction ? 0.6 : 1),
      ambientOcclusion: g.ambientOcclusion,
      depthOfField: g.depthOfField,
      // Reduced motion turns motion blur off entirely.
      motionBlur: reducedMotion(s) ? 0 : g.motionBlur,
      screenEffects: s.accessibility.screenEffects,
    });
    this.lights.setShadowQuality(g.shadows);
    this.board.setReducedMotion(reducedMotion(s));
    this.applyBlockStyle();
    this.feedback.settings = { intensity: s.gameplay.effectsIntensity, reducedMotion: reducedMotion(s), screenEffects: s.accessibility.screenEffects * (s.graphics.screenSpaceEffects ? 1 : 0.4) };
    this.bursts.density = Math.max(0.05, g.particleDensity);
    this.boardBursts.density = this.bursts.density;
    this.environments.reactivity = { ...s.reactivity };
    // Background intensity: the world around the board only (never the board, its lights or the grade).
    const comfort = { reducedMotion: reducedMotion(s), flashReduction: s.accessibility.flashReduction };
    this.environments.setBackground(resolveBackground(s.background, comfort), comfort);
    this.board.setGlyphs(s.accessibility.pieceGlyphs);
    this.board.showGhost = s.gameplay.ghost;
    this.board.setGhostOpacity(s.gameplay.ghostOpacity);
    this.board.setBlockGlow(s.graphics.blockGlow);
    this.board.setGrid(s.gameplay.grid);
    this.board.showHold = s.gameplay.showHold;
    this.board.showNext = s.gameplay.showNext;
    this.board.nextCount = s.gameplay.nextCount;
    this.board.podsSwapped = s.interface.mirrored;
    this.board.lockIndicator = s.gameplay.lockIndicator;
    this.board.shakes = s.camera.eventShake;
    this.board.setBackgroundDim(s.accessibility.backgroundDim);
    this.board.invalidate();
    this.cameraRig.settings = { ...s.camera, reducedMotion: reducedMotion(s) };
    frameUniforms.effectsIntensity.value = s.gameplay.effectsIntensity;
    frameUniforms.flashLimit.value = s.accessibility.flashReduction ? 0.45 : 1;
    frameUniforms.worldEvents.value = s.accessibility.worldEvents === 'off' ? 0 : s.accessibility.worldEvents === 'calm' ? 0.5 : 1;
    this.applyWeather(s);
    frameUniforms.reactivity.value = s.reactivity.enabled ? s.reactivity.strength : 0;
    // The world clear wave: light (glints, glow) and motion (sway, stir) scaled for accessibility.
    const effects = Math.min(1.5, Math.max(0, s.gameplay.effectsIntensity));
    const events = s.accessibility.worldEvents;
    frameUniforms.waveLight.value = effects * s.accessibility.screenEffects * (s.accessibility.flashReduction ? 0.5 : 1) * (events === 'off' ? 0.4 : events === 'calm' ? 0.7 : 1);
    frameUniforms.waveMotion.value = effects * (reducedMotion(s) ? 0.25 : 1) * (events === 'off' ? 0 : events === 'calm' ? 0.5 : 1);
  }

  /** The weather settings the shaders and weather worlds read (Storm intensity). */
  applyWeather(s: Settings): void {
    frameUniforms.weatherIntensity.value = { subtle: 0.55, normal: 1, heavy: 1.35, extreme: 1.7 }[s.weather.intensity];
  }

  resize(): void {
    this.cssWidth = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    this.cssHeight = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    const maxDim = 8192;
    const scale = Math.min(this.dpr, maxDim / this.cssWidth, maxDim / this.cssHeight);
    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(this.cssWidth, this.cssHeight, false);
    this.cameraRig.setAspect(this.cssWidth / this.cssHeight);
    this.applyInsets();
    this.updateBoardRect();
  }

  setLayout(layout: ViewLayout): void {
    this.layout = layout;
    this.applyInsets();
  }

  private applyInsets(): void {
    const { top, right, bottom, left } = this.layout.insets;
    this.cameraRig.insets = { top: top / this.cssHeight, right: right / this.cssWidth, bottom: bottom / this.cssHeight, left: left / this.cssWidth };
    this.reframe = true;
  }

  private updateBoardRect(): void {
    const cam = this.cameraRig.camera;
    cam.updateMatrixWorld();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const half = this.board.bounds();
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      this.v.set(sx * half.x, sy * half.y, 0.5).applyMatrix4(this.boardRoot.matrixWorld).project(cam);
      const px = ((this.v.x + 1) / 2) * this.cssWidth;
      const py = ((1 - this.v.y) / 2) * this.cssHeight;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
    const unit = (maxY - minY) / (half.y * 2);
    const next: BoardRect = { x: minX, y: minY, w: maxX - minX, h: maxY - minY, unit, row: this.board.framing().row * unit };
    // The same one as long as nothing moved: the display beside the well is only drawn again when it has to.
    const was = this.rect;
    if (!was || (['x', 'y', 'w', 'h', 'row'] as const).some((k) => Math.abs(next[k] - was[k]) > 0.05)) this.rect = next;
  }

  boardRect(): BoardRect | null {
    return this.rect;
  }

  /** Fractional board column under a viewport point (0 = the wall beside the engine's first column), or null. */
  boardColumnAt(clientX: number, clientY: number): number | null {
    const r = this.canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    const nx = ((clientX - r.left) / r.width) * 2 - 1;
    const ny = 1 - ((clientY - r.top) / r.height) * 2;
    // Two points on the pixel's ray, in the well's space; intersect with its plane z = 0.
    const cam = this.cameraRig.camera;
    this.boardInverse.copy(this.board.well.matrixWorld).invert();
    const a = this.v.set(nx, ny, 0.5).unproject(cam).applyMatrix4(this.boardInverse);
    const b = this.rayB.set(nx, ny, 0.9).unproject(cam).applyMatrix4(this.boardInverse);
    const dz = b.z - a.z;
    if (Math.abs(dz) < 1e-9) return null;
    return this.board.columnAt(a.x + (b.x - a.x) * (-a.z / dz));
  }

  render(frame: ViewFrame): void {
    this.drawn = true;
    const t0 = performance.now();
    const time = frame.now / 1000;
    frameUniforms.time.value = time;
    const engine = frame.engine;
    const audio = frame.audio ?? this.idleAudio;
    const sig = this.signals;
    const dangerTarget = engine ? Math.min(1, Math.max(0, (8 - engine.roomAbove) / 6)) : 0;
    sig.danger += (dangerTarget - sig.danger) * Math.min(1, frame.dt * 4);
    sig.combo = engine?.combo ?? -1;
    sig.backToBack = engine && engine.backToBackActive ? engine.backToBackCount : -1;
    sig.level = engine?.level ?? 1;
    sig.progress = frame.progress ?? 0;
    frameUniforms.danger.value = sig.danger;
    frameUniforms.clearPulse.value = Math.max(0, frameUniforms.clearPulse.value - frame.dt * 2.2);
    sig.clearPulse = frameUniforms.clearPulse.value;
    frameUniforms.comboLevel.value = Math.min(1, Math.max(0, sig.combo) / 8);
    // A new game (or replay) starts cool.
    if (engine && engine !== this.lastEngine) this.worldSignals.reset();
    this.lastEngine = engine;
    const stackTarget = engine ? Math.min(1, engine.board.stackHeight() / Math.max(1, engine.board.visibleRows)) : 0;
    sig.stackHeight += (stackTarget - sig.stackHeight) * (1 - Math.exp(-frame.dt / 0.3));
    const cells = engine?.active ? engine.activeCells() : null;
    if (cells && cells.length > 0) {
      let cx = 0;
      for (const c of cells) cx += c.x;
      const { cols } = getWell();
      const side = Math.max(-1, Math.min(1, (cx / cells.length + 0.5) / (cols / 2) - 1));
      // Where it is on the screen: the worlds lean towards it.
      sig.pieceX += ((engine?.mods?.swapped ? -side : side) - sig.pieceX) * (1 - Math.exp(-frame.dt / 0.12));
    }
    frameUniforms.stackHeight.value = sig.stackHeight;
    frameUniforms.pieceX.value = sig.pieceX;
    // Music features → shared shader uniforms (zero when audio reactivity is off).
    const react = this.settings?.reactivity.enabled ?? true;
    frameUniforms.bass.value = react ? audio.bass : 0;
    frameUniforms.mid.value = react ? audio.mid : 0;
    frameUniforms.treble.value = react ? audio.treble : 0;
    frameUniforms.energy.value = react ? audio.overallEnergy : 0;
    frameUniforms.flux.value = react ? audio.spectralFlux : 0;
    frameUniforms.beatPulse.value = react ? audio.beatPulse : 0;
    frameUniforms.barPulse.value = react ? audio.barPulse : 0;
    frameUniforms.beatPhase.value = audio.beatPhase;
    frameUniforms.sectionIntensity.value = audio.sectionIntensity;
    // Screen-space world effects (heat refraction, world shake) are off in VR for comfort.
    frameUniforms.screenEffects.value = this.presenter ? 0 : (this.settings?.accessibility.screenEffects ?? 1);

    if (engine && engine.grid.kind !== this.grid) {
      this.grid = engine.grid.kind;
      this.showBlocks();
    }
    this.feedback.handle(frame.events, engine, time);
    this.board.podsAbove = this.layout.tall && !this.presenter;
    this.board.sync(engine, frame.events, time);
    // Heat, the long clear wave and the clear fronts (after this frame's clears were handled).
    const ws = this.worldSignals;
    ws.update(frame.dt, time);
    sig.heat = ws.heat;
    sig.clearWave = ws.clearWave;
    frameUniforms.heat.value = ws.heat;
    frameUniforms.clearWave.value = ws.clearWave;
    const slots = [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3];
    ws.fronts.forEach((f, i) => slots[i]?.value.set(f.start, f.strength, f.reach, f.width));
    this.boardRoot.getWorldPosition(this.boardOrigin);
    frameUniforms.waveOrigin.value.copy(this.boardOrigin);
    // A world shows in full light unless a game is being played in it (then the run brings the light up).
    this.environments.playing = engine !== null && engine !== undefined;
    this.environments.runLines = engine?.lines ?? 0;
    this.environments.runSeconds = (engine?.tick ?? 0) / 1000;
    this.environments.update(frame.dt, time, audio, frame.beats ?? [], sig as GameSignals, frame.musicActive ?? frame.audio !== undefined);
    // Environment emitters write world bursts during their update; upload the new spawns once.
    this.bursts.flush();
    for (const hook of this.hooks) hook.update(frame);
    this.lights.setLevel(sig.level);
    this.lights.update(frame.dt, frameUniforms.beatPulse.value, frameUniforms.clearPulse.value, frameUniforms.reactivity.value);
    if (this.presenter) {
      // VR: the headset owns the camera and there is no post-processing pass.
      const tp = performance.now();
      this.presenter();
      this.perf.addCpu('scene update', tp - t0);
      this.perf.addCpu('render encode', performance.now() - tp);
      return;
    }
    this.cameraRig.setFrame(this.board.framing(), this.reframe ? Infinity : frame.dt);
    this.reframe = false;
    this.cameraRig.update(frame.dt, time, frameUniforms.beatPulse.value);
    this.post.setFocusDistance(this.cameraRig.camera.position.length());
    const t1 = performance.now();
    this.post.updateFrame();
    this.renderer.info.reset();
    this.post.render();
    const t2 = performance.now();
    this.perf.addCpu('scene update', t1 - t0);
    this.perf.addCpu('render encode', t2 - t1);
    this.perf.afterRender();
    this.updateBoardRect();
  }

  private dynamicTimer = 0;
  private dynamicScale = 1;
  /** Something was drawn since the last look: in the menus a still picture may cover the world (GameShell). */
  private drawn = false;

  /** Adjusts render scale toward the target frame rate (GPU time when available, else frame time). */
  private updateDynamicResolution(now: number): void {
    const g = this.settings?.graphics;
    if (!g || !g.dynamicResolution) {
      if (this.post.effectiveScale !== this.renderScale) this.post.setDynamicScale(null);
      this.dynamicScale = this.renderScale;
      return;
    }
    if (now - this.dynamicTimer < 1000 || !this.drawn) return;
    this.dynamicTimer = now;
    this.drawn = false;
    const budget = 1000 / Math.min(g.dynamicTargetFps, this.perf.refreshHz);
    const snapshot = perfStoreSnapshot();
    const cost = snapshot.gpuMs ?? snapshot.frameMs;
    const max = this.renderScale;
    if (cost > budget * 0.92) this.dynamicScale = Math.max(0.5, this.dynamicScale - 0.08);
    else if (cost < budget * 0.7) this.dynamicScale = Math.min(max, this.dynamicScale + 0.05);
    this.post.setDynamicScale(Math.abs(this.dynamicScale - max) < 0.01 ? null : this.dynamicScale);
  }

  /** Called by the shell every rAF (even when the frame limiter skips rendering). */
  tickPerf(now: number): void {
    this.perf.frame(now);
    this.updateDynamicResolution(now);
    this.perf.publish(now, {
      renderWidth: Math.round(this.cssWidth * this.renderer.getPixelRatio() * this.post.effectiveScale),
      renderHeight: Math.round(this.cssHeight * this.renderer.getPixelRatio() * this.post.effectiveScale),
      displayWidth: Math.round(window.screen.width * (window.devicePixelRatio || 1)),
      displayHeight: Math.round(window.screen.height * (window.devicePixelRatio || 1)),
      dpr: this.dpr,
      renderScale: this.post.effectiveScale,
      backend: this.kind === 'webgpu' ? 'WebGPU' : 'WebGL 2',
      adapter: this.adapterLabel,
    });
  }

  /**
   * Renders one frame through the post pipeline to compile every material with the same MRT
   * layout used in play (compileAsync would compile against a non-MRT target).
   */
  warmUpFrame(): void {
    this.post.render();
  }

  /** Compiles every material under `root` without blocking frames, whatever hides or culls it. */
  async precompile(root: Object3D): Promise<void> {
    const restore = unveil(root);
    // The objects are gathered synchronously inside the call, so the flags can go back at once.
    const done = this.post.precompile(root);
    restore();
    await done;
  }

  get currentSettings(): Settings | null {
    return this.settings;
  }

  dispose(): void {
    this.environments.dispose();
    this.feedback.dispose();
    this.bursts.dispose();
    this.boardBursts.dispose();
    this.post.dispose();
    this.board.dispose();
    this.cube?.dispose();
    for (const g of this.prisms.values()) g.dispose();
    this.backdrop.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
