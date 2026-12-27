import type { BufferGeometry, Object3D } from 'three/webgpu';
import {
  BoxGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import type { Engine } from '../../game/core/engine';
import type { ActivePiece, CellPos, GameEvent } from '../../game/core/types';
import { REVERSED_WINDOW, nextShown } from '../../game/mods/modifiers/pieces';
import { noFlags, type LiveFlags } from '../../game/mods/modifier';
import { PIECE_TYPES, pieceTypeFromCell, type PieceType } from '../../game/pieces/pieces';
import { shapeCells, type PieceSize } from '../../game/pieces/shapes';
import { GARBAGE_COLOR, type PiecePalette } from '../../config/palette';
import { blastDelay, winDelay } from '../../config/timing';
import { BLOCK_STRIDE, createBlockMaterial, packState, type BlockMaterialHandle } from '../materials/blockMaterial';
import { clearLandings, flipWell, frameUniforms } from '../shaders/uniforms';
import { createDarknessMaterial, createDimMaterial, createFrameLineMaterial, createFrameMaterial, createGhostDepthMaterial, createGhostMaterial, createPlateMaterial, createTargetMaterial, createWarningMaterial } from '../materials/boardMaterials';
import type { BlockMaterialPreset } from '../materials/blockPresets';
import { createRoundedBlock } from './blockGeometry';
import { CellTimes } from './cellTimes';
import { Glide } from './glide';
import { MAX_COLS, MAX_ROWS, ROWS_ABOVE, WellMotion, boardFrame, cellToWorld, getWell, holdPlace, nextPlace, setWell, wellHalf, type BoardFrame, type PodPlace, type WellHalf } from './well';

export { cellToWorld } from './well';

/** Two giant pieces in the air: the most blocks that ever fall at once. */
const MAX_FALLING = 32;
const MAX_TARGETS = 16;
const NO_FLAGS: LiveFlags = noFlags();

export interface BoardViewOptions {
  readonly palette: PiecePalette;
  readonly preset: BlockMaterialPreset;
}

/** Ghost cells are scaled so the 0.94-wide block geometry closes the gaps between cells. */
const GHOST_SCALE = 1.06;
/** Thickness of the well's line of light, in cells. */
const WELL_LINE = 0.075;
/**
 * How much light the falling piece and the previews hold (0 = glass at rest, 1 = full). The falling
 * piece carries some, enough to stand out from the stack, and the rest arrives when it lands: the
 * landing is the bright moment, not the fall.
 */
export const FALLING_LIGHT = 0.4;
export const PREVIEW_LIGHT = 0.26;

/**
 * Seconds cleared rows stand (as white blocks) before they break up: as long as the mode's
 * line-clear delay leaves room for, so the board has settled about when the next piece is in play.
 * Modes without a delay keep it to a few frames.
 */
export function clearHold(lineClearDelayMs: number): number {
  return Math.min(0.2, Math.max(0.05, (lineClearDelayMs * 0.6) / 1000));
}

/** Seconds after a clear at which the stack above starts to fall: a beat after the rows break up, so their dust is seen. */
export function clearSettle(lineClearDelayMs: number): number {
  return clearHold(lineClearDelayMs) + Math.min(0.06, (lineClearDelayMs * 0.2) / 1000);
}

/** A blasted block turns white for this long before it breaks up. */
export const BLAST_HOLD = 0.09;

class InstanceSet {
  readonly data: Float32Array;
  readonly buffer: InstancedInterleavedBuffer;
  readonly mesh: InstancedMesh;
  handle: BlockMaterialHandle;

  /**
   * `lit`: light the whole set holds whatever its blocks' lock times say (the falling piece and
   * the previews hold some, the settled stack none of its own). `inWell`: the set stands in the
   * well, so it takes the light of landings (the previews beside the well do not).
   */
  constructor(geometry: BufferGeometry, capacity: number, preset: BlockMaterialPreset, private readonly lit = 0, private readonly inWell = true) {
    this.data = new Float32Array(capacity * BLOCK_STRIDE);
    this.buffer = new InstancedInterleavedBuffer(this.data, BLOCK_STRIDE, 1);
    this.handle = createBlockMaterial(this.buffer, preset);
    this.handle.lit.value = lit;
    this.handle.spill.value = inWell ? 1 : 0;
    this.mesh = new InstancedMesh(geometry, this.handle.material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  private prepared: BlockMaterialHandle | null = null;

  /** Builds and compiles the material for `preset` ahead of `setPreset`, so the switch doesn't stall. */
  async prepare(preset: BlockMaterialPreset, precompile: (root: Object3D) => Promise<void>): Promise<void> {
    if (preset.surface === this.handle.surface || this.prepared?.surface === preset.surface) return;
    this.prepared?.material.dispose();
    const next = createBlockMaterial(this.buffer, preset);
    this.prepared = next;
    const probe = this.mesh.clone();
    probe.material = next.material;
    probe.count = 1;
    this.mesh.parent?.add(probe);
    try {
      await precompile(probe);
    } finally {
      probe.removeFromParent();
    }
  }

  write(i: number, rgb: Color, glyph: number, state: number, dropRows: number, dropTime: number, lockTime: number, light = 1): void {
    const o = i * BLOCK_STRIDE;
    const d = this.data;
    d[o] = rgb.r * light;
    d[o + 1] = rgb.g * light;
    d[o + 2] = rgb.b * light;
    d[o + 3] = glyph;
    d[o + 4] = state;
    d[o + 5] = dropRows;
    d[o + 6] = dropTime;
    d[o + 7] = lockTime;
  }

  /** Applies a preset; a different surface kind compiles a new material (keeping glow and glyph state). */
  setPreset(preset: BlockMaterialPreset): void {
    if (preset.surface === this.handle.surface) {
      this.handle.apply(preset);
      return;
    }
    const old = this.handle;
    const ready = this.prepared?.surface === preset.surface ? this.prepared : null;
    this.prepared = null;
    if (ready) ready.apply(preset);
    const next = ready ?? createBlockMaterial(this.buffer, preset);
    next.glowScale.value = old.glowScale.value;
    next.glyphs.value = old.glyphs.value;
    next.intensity.value = old.intensity.value;
    next.dropDuration.value = old.dropDuration.value;
    next.lit.value = this.lit;
    next.spill.value = this.inWell ? 1 : 0;
    next.half.value.copy(old.half.value);
    next.soft.value = old.soft.value;
    next.fadeAfter.value = old.fadeAfter.value;
    next.revealAt.value = old.revealAt.value;
    next.hover.value = old.hover.value;
    this.handle = next;
    this.mesh.material = next.material;
    old.material.dispose();
  }

  commit(count: number): void {
    this.mesh.count = count;
    this.buffer.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.handle.material.dispose();
    this.mesh.dispose();
  }
}

/** Light of a state the whole well is in, over its accent (linear RGB). */
const MOODS = {
  frozen: [0.35, 0.8, 1.3],
  shield: [0.12, 1, 0.62],
  fast: [1.3, 0.42, 0.1],
  gold: [1.25, 0.8, 0.16],
  slow: [0.5, 0.36, 1.35],
  rising: [0.3, 1.05, 1],
} as const;

/** Seconds a piece beside the well takes to turn over into another one, and how much later the next one starts. */
const CARD_TURN = 0.26;
const CARD_STEP = 0.055;

interface Target extends CellPos {
  born: number;
  /** When it was hit or taken away; 0 while it waits. */
  gone: number;
}

/**
 * The playfield in 3D: settled blocks, falling pieces, outline, hold/next pods, frame and plates.
 * Reads engine state each frame; only rewrites GPU buffers when versions change. Everything that
 * stands in the well is in `well`, whose unit is a cell: modes turn it, flip it and give it other
 * sizes (`well.ts`). The held and the next pieces beside it always stand upright.
 */
export class BoardView {
  readonly group = new Group();
  /** The well and everything in it; bursts and trails of the board belong in here as well. */
  readonly well = new Group();
  readonly podsGroup = new Group();
  private geometry: BufferGeometry;
  private readonly settled: InstanceSet;
  private readonly active: InstanceSet;
  private readonly pods: InstanceSet;
  private readonly ghostMesh: InstancedMesh;
  /** The ghost keeps a plain sharp box whatever the block style, so it never looks like a real block. */
  private readonly ghostGeometry = new BoxGeometry(1, 1, 1);
  private readonly ghostDepthMesh: InstancedMesh;
  private readonly ghostDepth = createGhostDepthMaterial();
  /** Per cell of the ghost: its neighbours (outline on the outer silhouette only) and how strong it shows. */
  private readonly ghostMask = new InstancedBufferAttribute(new Float32Array(MAX_FALLING * 4), 4);
  private readonly ghost = createGhostMaterial(this.ghostMask);
  private readonly plate = createPlateMaterial();
  private readonly frame = createFrameMaterial();
  /** The well as a line of light (blocks that hold light), sharing the rails' accent and glow. */
  private readonly frameLine = createFrameLineMaterial(this.frame.accent, this.frame.glow);
  private readonly dim = createDimMaterial();
  private readonly frameMeshes: Mesh[] = [];
  private readonly lineMeshes: Mesh[] = [];
  private readonly plateMesh: Mesh;
  private readonly dimMesh: Mesh;
  /** Night in the well, places to clear, and rows that wait below: only seen in modes that have them. */
  private readonly darkness = createDarknessMaterial();
  private readonly darkMesh: Mesh;
  private readonly targetState = new InstancedBufferAttribute(new Float32Array(MAX_TARGETS * 4), 4);
  private readonly targetMesh: InstancedMesh;
  private readonly targets: Target[] = [];
  private readonly warning = createWarningMaterial();
  private readonly warningMesh: Mesh;

  private palette: PiecePalette;
  private readonly colors = new Map<number, Color>();
  private glyphsOn = false;
  showGhost = true;
  showHold = true;
  showNext = true;
  nextCount = 5;
  /** The held piece stands on the right and the next ones on the left, like the texts of a mirrored HUD. */
  podsSwapped = false;
  /** They stand in a row above the well instead: for a screen that is higher than wide. */
  podsAbove = false;
  lockIndicator = true;
  /** The board may tremble (an earthquake); off, it stands still and only the rows move. */
  shakes = true;
  private calm = false;

  private readonly cells = new CellTimes();
  private readonly motion = new WellMotion();
  private boardVersion = -1;
  private pieceVersion = -1;
  /** Level-up bundle: the frame tint shifts with the level and surges on each level up. */
  private readonly baseAccent = new Color(0.45, 0.55, 1);
  private readonly levelTint = new Color();
  private level = 0;
  private levelSurge = 0;
  private lastSync = 0;
  private podsKey = '';
  /** How far a floating piece sways up and down, and where it is on its way to the next row. */
  private sway = 0;
  private readonly glide = new Glide();
  /** Half the size of the well as the pieces outside it see it: it follows when the well begins to turn. */
  private podHalf = { x: 5, y: 10, cell: 1 };
  private engineRef: Engine | null = null;
  /** Frame time the game-over collapse began; -1000 while the stack stands. */
  private collapseAt = -1000;
  /** When the game was won, and how many rows have turned to light since; the stack does not fall then. */
  private wonAt = -1000;
  private litRows = 0;
  private collapseSpin = 1;
  /** The state the well is in, and how far its colour has come. */
  private mood: readonly [number, number, number] = MOODS.shield;
  private moodMix = 0;
  /** An earthquake: from when to when the well trembles. */
  private tremor = { from: -1000, to: -1000 };
  /** The falling piece of a soft world on its springs: where it seems to be, and how fast it moves. */
  private readonly spring = { x: 0, y: 0, vx: 0, vy: 0 };
  private springFor = -1;
  private blastEnds = 0;
  /** When the queue was shuffled or turned round: its pieces turn over like cards. */
  private cardsAt = -1000;

  private readonly m = new Matrix4();
  private readonly v = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3(1, 1, 1);
  private readonly tmpColor = new Color();

  constructor(options: BoardViewOptions) {
    this.palette = options.palette;
    this.geometry = createRoundedBlock();
    this.settled = new InstanceSet(this.geometry, MAX_COLS * MAX_ROWS, options.preset);
    this.active = new InstanceSet(this.geometry, MAX_FALLING, options.preset, FALLING_LIGHT);
    this.pods = new InstanceSet(this.geometry, 4 * 7, options.preset, PREVIEW_LIGHT, false);
    this.pods.mesh.castShadow = false;
    this.ghostMesh = new InstancedMesh(this.ghostGeometry, this.ghost.material, MAX_FALLING);
    this.ghostMesh.count = 0;
    this.ghostMesh.frustumCulled = false;
    this.ghostMesh.renderOrder = 1001;
    // Depth pre-pass sharing the ghost's instance matrices, drawn just before the ghost.
    this.ghostDepthMesh = new InstancedMesh(this.ghostGeometry, this.ghostDepth, MAX_FALLING);
    this.ghostDepthMesh.instanceMatrix = this.ghostMesh.instanceMatrix;
    this.ghostDepthMesh.count = 0;
    this.ghostDepthMesh.frustumCulled = false;
    this.ghostDepthMesh.renderOrder = 1000;

    // The parts of the well are one unit big and stretched to its size in `layOut`.
    const box = new BoxGeometry(1, 1, 1);
    this.plateMesh = new Mesh(new PlaneGeometry(1, 1), this.plate.material);
    this.plateMesh.position.z = -0.52;
    this.plateMesh.receiveShadow = true;
    this.dimMesh = new Mesh(new PlaneGeometry(34, 30), this.dim.material);
    this.dimMesh.position.z = -1.6;
    this.dimMesh.renderOrder = -1;
    for (let i = 0; i < 3; i++) {
      const rail = new Mesh(box, this.frame.material);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.frameMeshes.push(rail);
      const line = new Mesh(box, this.frameLine);
      line.visible = false;
      this.lineMeshes.push(line);
    }

    this.darkMesh = new Mesh(new PlaneGeometry(1, 1), this.darkness.material);
    this.darkMesh.position.z = 0.62;
    this.darkMesh.renderOrder = 1002;
    this.darkMesh.visible = false;
    this.targetMesh = new InstancedMesh(new PlaneGeometry(1.9, 1.9), createTargetMaterial(this.targetState), MAX_TARGETS);
    this.targetMesh.count = 0;
    this.targetMesh.frustumCulled = false;
    this.targetMesh.renderOrder = 1003;
    this.warningMesh = new Mesh(box, this.warning.material);
    this.warningMesh.visible = false;

    this.well.add(this.plateMesh, ...this.frameMeshes, ...this.lineMeshes, this.settled.mesh, this.active.mesh, this.ghostDepthMesh, this.ghostMesh, this.darkMesh, this.targetMesh, this.warningMesh);
    this.group.add(this.dimMesh, this.well, this.podsGroup);
    this.podsGroup.add(this.pods.mesh);
    this.applyPaletteColors();
    this.layOut();
  }

  // ------------------------------------------------------------------ configuration

  /** Stretches the parts of the well to the size it has now. */
  private layOut(): void {
    const { cols, rows } = getWell();
    const place = (mesh: Mesh | undefined, w: number, h: number, d: number, x: number, y: number, z: number): void => {
      mesh?.scale.set(w, h, d);
      mesh?.position.set(x, y, z);
    };
    const [left, right, floor] = this.frameMeshes;
    place(left, 0.2, rows + 0.5, 1.15, -cols / 2 - 0.12, -0.05, 0);
    place(right, 0.2, rows + 0.5, 1.15, cols / 2 + 0.12, -0.05, 0);
    place(floor, cols + 0.44, 0.34, 1.25, 0, -rows / 2 - 0.19, 0);
    // The same well as one thin line: two sides and the floor, just outside the cells.
    const side = cols / 2 + 0.05 + WELL_LINE / 2;
    const [lineLeft, lineRight, lineFloor] = this.lineMeshes;
    place(lineLeft, WELL_LINE, rows + 0.05 + WELL_LINE, WELL_LINE, -side, -0.025, 0.2);
    place(lineRight, WELL_LINE, rows + 0.05 + WELL_LINE, WELL_LINE, side, -0.025, 0.2);
    place(lineFloor, side * 2 + WELL_LINE, WELL_LINE, WELL_LINE, 0, -rows / 2 - 0.05 - WELL_LINE / 2, 0.2);
    this.plateMesh.scale.set(cols, rows, 1);
    this.plate.u.cells.value.set(cols, rows);
    this.darkMesh.geometry.dispose();
    // It stands in front of the blocks and so looks a little larger: this size hides them and leaves the outline to be seen.
    this.darkMesh.geometry = new PlaneGeometry(cols - 0.1, rows + ROWS_ABOVE - 0.1).translate(0, ROWS_ABOVE / 2 + 0.05, 0);
    this.darkness.u.top.value = rows / 2;
    for (const set of [this.settled, this.active, this.pods]) set.handle.half.value.set(cols / 2, rows / 2);
  }

  setPalette(palette: PiecePalette): void {
    this.palette = palette;
    this.applyPaletteColors();
    this.invalidate();
  }

  setGlyphs(on: boolean): void {
    this.glyphsOn = on;
    for (const set of [this.settled, this.active, this.pods]) set.handle.glyphs.value = on ? 1 : 0;
    this.invalidate();
  }

  setPreset(preset: BlockMaterialPreset): void {
    for (const set of [this.settled, this.active, this.pods]) set.setPreset(preset);
    // Blocks that are light themselves stand in a well drawn in light; the others keep the rails.
    const light = preset.well === 'light';
    for (const m of this.frameMeshes) m.visible = !light;
    for (const m of this.lineMeshes) m.visible = light;
  }

  /** How the well is drawn right now (tests and the review tools). */
  get wellStyle(): 'light' | 'rails' {
    return this.lineMeshes[0]?.visible ? 'light' : 'rails';
  }

  /** Compiles the block materials for an upcoming preset in the background. */
  async preparePreset(preset: BlockMaterialPreset, precompile: (root: Object3D) => Promise<void>): Promise<void> {
    for (const set of [this.settled, this.active, this.pods]) await set.prepare(preset, precompile);
  }

  /** Reduced motion keeps the game-over collapse calmer (less tumbling), and lets the well turn over at once. */
  setReducedMotion(reduced: boolean): void {
    this.collapseSpin = reduced ? 0.3 : 1;
    this.calm = reduced;
    frameUniforms.blockMotion.value = reduced ? 0.3 : 1;
  }

  setGhostOpacity(opacity: number): void {
    this.ghost.opacity.value = opacity;
  }

  /** Block glow setting: self-illumination of settled, active and preview blocks. */
  setBlockGlow(v: number): void {
    for (const set of [this.settled, this.active, this.pods]) set.handle.glowScale.value = v;
  }

  setGrid(on: boolean): void {
    this.plate.u.grid.value = on ? 1 : 0;
  }

  /** Background dimming also sets how much of the world shows through the plate: 0 → 45 %, default 0.25 → 60 %, 0.9 → 95 % opaque. */
  setBackgroundDim(strength: number): void {
    this.dim.strength.value = strength;
    this.plate.u.opacity.value = Math.min(0.95, 0.45 + strength * 0.6);
  }

  setAccent(rgb: readonly [number, number, number], plateTint: readonly [number, number, number]): void {
    this.baseAccent.setRGB(rgb[0], rgb[1], rgb[2]);
    this.plate.u.tint.value.set(plateTint[0], plateTint[1], plateTint[2]);
    this.applyLevelTint();
  }

  /** The stage accent, hue-shifted a step per level (a full turn every 20 levels), under the colour of the well's state. */
  private applyLevelTint(): void {
    const steps = Math.max(0, this.level - 1);
    this.levelTint.copy(this.baseAccent).offsetHSL((steps * 0.05) % 1, 0, 0);
    const c = this.levelTint;
    const k = this.moodMix * 0.9;
    const mix = (a: number, i: 0 | 1 | 2): number => a + (this.mood[i] - a) * k;
    this.frame.accent.value.set(mix(c.r, 0), mix(c.g, 1), mix(c.b, 2));
    this.plate.u.accent.value.set(mix(c.r, 0), mix(c.g, 1), mix(c.b, 2));
  }

  /** Replaces the block geometry (Blender block library); keeps the procedural one as fallback. */
  setBlockGeometry(geometry: BufferGeometry): void {
    const old = this.geometry;
    this.geometry = geometry;
    for (const mesh of [this.settled.mesh, this.active.mesh, this.pods.mesh]) mesh.geometry = geometry;
    old.dispose();
  }

  setCollapseDuration(seconds: number): void {
    this.settled.handle.dropDuration.value = seconds;
  }

  invalidate(): void {
    this.boardVersion = -1;
    this.pieceVersion = -1;
    this.podsKey = '';
  }

  private applyPaletteColors(): void {
    this.colors.clear();
    PIECE_TYPES.forEach((t, i) => this.colors.set(i + 1, new Color(this.palette[t]).convertSRGBToLinear()));
    this.colors.set(8, new Color(GARBAGE_COLOR).convertSRGBToLinear());
    const g = this.colors.get(1);
    if (g) this.ghost.color.value.set(g.r, g.g, g.b);
  }

  private colorOf(cell: number): Color {
    return this.colors.get(cell) ?? (this.colors.get(8) as Color);
  }

  // ------------------------------------------------------------------ per frame

  /** Feeds engine events (lock/clear timing) and refreshes instances when state changed. */
  sync(engine: Engine | null, events: readonly GameEvent[], nowSec: number): void {
    if (engine !== this.engineRef) this.take(engine);
    this.group.visible = engine !== null;
    if (!engine) return;
    const dt = Math.min(0.1, Math.max(0, nowSec - (this.lastSync || nowSec)));
    this.lastSync = nowSec;
    if (engine.level !== this.level) {
      const up = this.level > 0 && engine.level > this.level;
      this.level = engine.level;
      this.applyLevelTint();
      if (up) this.levelSurge = 1;
    }
    this.levelSurge *= Math.exp(-dt / 0.45);
    this.frame.glow.value = 1 + this.levelSurge * 1.8;
    this.blastEnds = 0;
    for (const e of events) if (e.type === 'explosion') this.blastEnds = Math.max(this.blastEnds, blastDelay(e.order) + BLAST_HOLD);
    for (const e of events) this.handleEvent(engine, e, nowSec);
    // Game over: the settled stack collapses (block material); the piece that failed is hidden. A
    // game that was won ends the other way round: row by row, from the bottom up, it turns to light.
    if (engine.phase === 'gameOver' && this.collapseAt < 0) this.collapseAt = frameUniforms.time.value;
    if (engine.phase === 'complete') this.syncWin(engine.board.stackHeight(), nowSec);
    this.settled.handle.collapseAt.value = this.collapseAt;
    this.settled.handle.collapseSpin.value = this.collapseSpin;
    this.active.mesh.visible = !engine.isOver;
    if (engine.isOver) {
      this.ghostMesh.count = 0;
      this.ghostDepthMesh.count = 0;
    }
    const live = this.syncMode(engine, nowSec, dt);
    if (engine.board.version !== this.boardVersion) {
      this.boardVersion = engine.board.version;
      this.rebuildSettled(engine);
    }
    if (engine.pieceVersion !== this.pieceVersion) {
      this.pieceVersion = engine.pieceVersion;
      this.rebuildActive(engine, live);
    }
    this.syncPods(engine, live, nowSec, dt);
    const flicker = this.flicker(engine.active, nowSec);
    this.active.handle.intensity.value = (this.lockIndicator ? 1 - engine.lockProgress * 0.45 : 1) * flicker;
  }

  /** The rows whose light has gone up are no longer there as blocks. */
  private syncWin(height: number, now: number): void {
    if (this.wonAt < 0) this.wonAt = now;
    let lit = this.litRows;
    // The white light of a row (FeedbackDirector) covers its blocks before they go.
    while (lit < height && now >= this.wonAt + winDelay(lit, height) + 0.03) lit++;
    if (lit === this.litRows) return;
    this.litRows = lit;
    this.boardVersion = -1;
  }

  /** Another game: a fresh board of its size, one colour, no tone yet. */
  private take(engine: Engine | null): void {
    this.engineRef = engine;
    frameUniforms.stackTone.value.set(0, -1000, 0, 0);
    clearLandings();
    this.collapseAt = -1000;
    this.wonAt = -1000;
    this.litRows = 0;
    const { cols, rows } = getWell();
    if (engine && (engine.board.width !== cols || engine.board.visibleRows !== rows)) {
      setWell({ cols: engine.board.width, rows: engine.board.visibleRows });
      this.layOut();
    }
    const mods = engine?.mods;
    this.motion.reset(mods?.turned ?? false, mods?.mirrored ?? false, (mods?.live.turnMs ?? 0) > 0);
    this.cells.reset(getWell().cols);
    this.targets.length = 0;
    this.targetMesh.count = 0;
    this.tremor = { from: -1000, to: -1000 };
    this.moodMix = 0;
    this.darkness.u.amount.value = 0;
    this.darkness.u.reveal.value = 0;
    this.plate.u.frost.value = 0;
    this.warning.strength.value = 0;
    this.settled.handle.revealAt.value = -1000;
    this.cardsAt = -1000;
    this.podHalf = { ...this.bounds() };
    this.springFor = -1;
    this.applyLevelTint();
    this.invalidate();
  }

  private handleEvent(engine: Engine, e: GameEvent, now: number): void {
    this.cells.handle(engine, e, now, { settle: clearSettle(engine.rules.lineClearDelayMs), fall: this.settled.handle.dropDuration.value, blast: this.blastEnds });
    switch (e.type) {
      case 'spawn':
        this.active.handle.spawnTime.value = now;
        break;
      case 'lineClear':
        // Where blocks cannot be seen, a clear lights the whole stack up for a moment.
        this.settled.handle.revealAt.value = now;
        break;
      case 'orientation':
        if (e.kind === 'turn') this.motion.turn(e.turned, now, this.calm);
        else if (e.kind === 'mirror') this.motion.mirror(e.mirrored, now, this.calm);
        else this.motion.snap(e.turned);
        this.invalidate();
        break;
      case 'modWarn':
        if (e.id === 'quake') this.tremor = { from: now, to: now + e.ms / 1000 + 0.35 };
        break;
      case 'boardReset':
        clearLandings();
        break;
      case 'ability':
        if (e.id === 'shuffle' && e.state === 'used') this.cardsAt = now;
        break;
      case 'queueTurn':
        this.cardsAt = now;
        break;
      default:
        break;
    }
  }

  /** Everything a mode switches on: read from the engine every frame, eased where it would jump. */
  private syncMode(engine: Engine, now: number, dt: number): LiveFlags {
    const { mods } = engine;
    const live = mods?.live ?? NO_FLAGS;
    const ease = (value: number, to: number, seconds: number): number => (Math.abs(to - value) < 0.002 ? to : value + (to - value) * (1 - Math.exp(-dt / seconds)));

    // How the well stands.
    const turning = live.turnMs > 0;
    if (this.motion.update(now, dt, mods?.turned ?? false, turning, mods?.angle ?? 0)) {
      flipWell('mirrored', now + 0.004);
      this.invalidate();
    }
    this.well.rotation.set(0, this.motion.y, this.motion.z);
    this.well.scale.setScalar(this.motion.size);
    const quake = this.shakes && !this.calm && now < this.tremor.to ? Math.min(1, (now - this.tremor.from) / Math.max(0.1, this.tremor.to - this.tremor.from)) : 0;
    this.well.position.set(Math.sin(now * 61) * 0.055 * quake, Math.sin(now * 47 + 1) * 0.035 * quake, 0);

    // What the blocks are like.
    for (const set of [this.settled, this.active]) set.handle.soft.value = live.jelly ? 1 : 0;
    this.settled.handle.fadeAfter.value = live.fadeMs / 1000;
    const { value: motion } = frameUniforms.blockMotion;
    this.sway = ease(this.sway, live.hover ? 0.075 * motion : 0, 0.3);
    this.active.handle.hover.value = Math.sin(now * 2.1) * this.sway + this.glide.update(engine, live.hover, dt) * motion;
    this.syncSpring(engine, live, dt);

    // The colour of the well's state.
    const mood = live.frozen ? MOODS.frozen : live.shield ? MOODS.shield : live.fall >= 300 ? MOODS.fast : live.score >= 200 ? MOODS.gold : live.rising ? MOODS.rising : mods?.abilities?.isActing('slow') ? MOODS.slow : null;
    if (mood) this.mood = mood;
    const mix = ease(this.moodMix, mood ? 1 : 0, 0.16);
    if (mix !== this.moodMix || mood) {
      this.moodMix = mix;
      this.applyLevelTint();
    }
    this.plate.u.frost.value = ease(this.plate.u.frost.value, live.frozen ? 1 : 0, 0.22);

    this.syncDarkness(engine, live, now, ease);
    this.syncTargets(mods?.glow ?? [], now);

    const { cols, rows } = getWell();
    const waiting = Math.min(rows, mods?.pendingRows ?? 0);
    this.warning.strength.value = ease(this.warning.strength.value, waiting > 0 ? 1 : 0, 0.12);
    this.warningMesh.visible = this.warning.strength.value > 0.01;
    if (waiting > 0) {
      const height = ease(this.warningMesh.scale.y, waiting, 0.09);
      this.warningMesh.scale.set(0.16, height, 0.16);
      this.warningMesh.position.set(-cols / 2 - 0.42, -rows / 2 + height / 2, 0.2);
    }
    return live;
  }

  /** A light goes along with the falling piece; everything further away is dark, but for a moment after a clear. */
  private syncDarkness(engine: Engine, live: LiveFlags, now: number, ease: (value: number, to: number, seconds: number) => number): void {
    const { u } = this.darkness;
    u.amount.value = ease(u.amount.value, live.darkRadius > 0 && !engine.isOver ? 0.985 : 0, 0.35);
    this.darkMesh.visible = u.amount.value > 0;
    if (!this.darkMesh.visible) return;
    if (live.darkRadius > 0) u.radius.value = live.darkRadius;
    const since = now - this.settled.handle.revealAt.value;
    u.reveal.value = since < 0 || since > 1.3 ? 0 : Math.min(1, since / 0.12) * Math.min(1, (1.3 - since) / 0.7) * 0.9;
    const middle = (p: ActivePiece | null): { x: number; y: number } | null => {
      if (!p) return null;
      const cells = engine.cellsOf(p);
      const c = cellToWorld(cells.reduce((sum, o) => sum + o.x, 0) / cells.length, cells.reduce((sum, o) => sum + o.y, 0) / cells.length, this.v);
      return { x: c.x, y: c.y };
    };
    const a = middle(engine.active);
    // The light does not jump with the piece: it follows it closely.
    if (a) u.piece.value.set(ease(u.piece.value.x, a.x, 0.05), ease(u.piece.value.y, a.y, 0.05));
    const b = middle(engine.companion);
    u.other.value.set(b?.x ?? 0, b?.y ?? 999);
  }

  /** Places to clear: they stay for a moment after they were hit. */
  private syncTargets(glow: readonly { readonly x: number; readonly y: number; readonly hit: boolean }[], now: number): void {
    if (glow.length === 0 && this.targets.length === 0) return;
    for (const g of glow) {
      const known = this.targets.find((t) => t.x === g.x && t.y === g.y && t.gone === 0);
      if (known) known.gone = g.hit ? now : 0;
      else if (!g.hit) this.targets.push({ x: g.x, y: g.y, born: now, gone: 0 });
    }
    for (const t of this.targets) if (t.gone === 0 && !glow.some((g) => g.x === t.x && g.y === t.y)) t.gone = now;
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i] as Target;
      if (t.gone > 0 && now - t.gone > 0.35) this.targets.splice(i, 1);
    }
    const n = Math.min(MAX_TARGETS, this.targets.length);
    for (let i = 0; i < n; i++) {
      const t = this.targets[i] as Target;
      cellToWorld(t.x, t.y, this.v).setZ(0.56);
      this.targetMesh.setMatrixAt(i, this.m.compose(this.v, this.q.identity(), this.s.set(1, 1, 1)));
      this.targetState.setXY(i, t.born, t.gone > 0 ? t.gone : -1);
    }
    this.targetMesh.count = n;
    this.targetMesh.instanceMatrix.needsUpdate = true;
    this.targetState.needsUpdate = true;
  }

  /** A soft piece hangs on springs: it lags behind a move, swings past and comes to rest. */
  private syncSpring(engine: Engine, live: LiveFlags, dt: number): void {
    const { lean } = this.active.handle;
    const p = engine.active;
    if (!live.jelly || !p) {
      if (lean.value.z !== 0 || lean.value.w !== 0) lean.value.set(0, 0, 0, 0);
      this.springFor = -1;
      return;
    }
    const cells = engine.cellsOf(p);
    const at = cellToWorld(cells.reduce((sum, c) => sum + c.x, 0) / cells.length, cells.reduce((sum, c) => sum + c.y, 0) / cells.length, this.v);
    const { spring } = this;
    if (this.springFor !== engine.stats.pieces) {
      this.springFor = engine.stats.pieces;
      Object.assign(spring, { x: at.x, y: at.y, vx: 0, vy: 0 });
    }
    // Small steps: a stiff spring must not run away in a slow frame.
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      spring.vx += ((at.x - spring.x) * 420 - spring.vx * 17) * h;
      spring.vy += ((at.y - spring.y) * 420 - spring.vy * 17) * h;
      spring.x += spring.vx * h;
      spring.y += spring.vy * h;
    }
    const most = 0.55 * frameUniforms.blockMotion.value;
    const clip = (v: number): number => Math.max(-most, Math.min(most, v));
    lean.value.set(at.x, at.y, clip(spring.x - at.x), clip(spring.y - at.y));
  }

  /** A piece that is about to change shows it: its light trembles. */
  private flicker(p: ActivePiece | null, now: number): number {
    if (p?.mutateIn === undefined || p.mutateIn > 600) return 1;
    return 1 + Math.sin(now * 38) * 0.55 * frameUniforms.flashLimit.value;
  }

  private aoMask(engine: Engine, x: number, y: number): number {
    const b = engine.board;
    const { cols, mirrored } = getWell();
    let mask = 0;
    if (x > 0 && b.get(x - 1, y) !== 0) mask |= mirrored ? 2 : 1;
    if (x < cols - 1 && b.get(x + 1, y) !== 0) mask |= mirrored ? 1 : 2;
    if (y > 0 && b.get(x, y - 1) !== 0) mask |= 4;
    if (b.get(x, y + 1) !== 0) mask |= 8;
    return mask;
  }

  private rebuildSettled(engine: Engine): void {
    const { board } = engine;
    const { cells } = this;
    const { cols, mirrored } = getWell();
    let n = 0;
    const rows = Math.min(board.height, board.visibleRows + ROWS_ABOVE, MAX_ROWS);
    for (let y = this.litRows; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cell = board.get(x, y);
        if (cell === 0) continue;
        const i = cells.index(x, y);
        const glyph = this.glyphsOn ? cell : 0;
        const shift = (cells.shift[i] as number) * (mirrored ? -1 : 1);
        this.settled.write(n, this.colorOf(cell), glyph, packState(this.aoMask(engine, x, y), board.markAt(x, y), shift, cells.free[i] === 1), cells.rows[i] as number, cells.start[i] as number, cells.locked[i] as number);
        this.m.compose(cellToWorld(x, y, this.v), this.q.identity(), this.s.set(1, 1, 1));
        this.settled.mesh.setMatrixAt(n, this.m);
        n++;
      }
    }
    this.settled.commit(n);
  }

  private rebuildActive(engine: Engine, live: LiveFlags): void {
    const falling = [engine.active, engine.companion].filter((p): p is ActivePiece => p !== null);
    let n = 0;
    let ghosts = 0;
    for (const p of falling) {
      const steered = p === engine.active;
      const id = PIECE_TYPES.indexOf(p.type) + 1;
      const color = this.colorOf(id);
      const glyph = this.glyphsOn ? id : 0;
      const cells = engine.cellsOf(p);
      const marked = engine.mods?.markedCell(p);
      for (const c of cells) {
        const mark = marked && marked.x === c.x && marked.y === c.y ? (p.mark?.id ?? 0) : 0;
        // The piece that waits for its turn holds less light than the one in hand.
        this.active.write(n, color, glyph, packState(0, mark), 0, -1000, -1000, steered ? 1 : 0.5);
        this.active.mesh.setMatrixAt(n, this.m.compose(cellToWorld(c.x, c.y, this.v), this.q.identity(), this.s.set(1, 1, 1)));
        n++;
      }
      if (steered) this.ghost.color.value.set(color.r, color.g, color.b);
      const rest = engine.mods ? engine.restingCells(p) : cells.map((c) => ({ x: c.x, y: c.y + engine.ghostY() - p.y }));
      const moves = rest.some((c, i) => c.y !== cells[i]?.y || c.x !== cells[i]?.x);
      if (this.showGhost && !live.noGhost && moves) ghosts = this.outline(rest, ghosts, steered ? 1 : 0.4);
    }
    this.active.commit(n);
    this.ghostMask.needsUpdate = true;
    this.ghostMesh.count = ghosts;
    // The ghost is a line now, with nothing to hide behind it: the depth pre-pass stays empty.
    this.ghostDepthMesh.count = 0;
    this.ghostMesh.instanceMatrix.needsUpdate = true;
  }

  /** Writes the outline of a piece at rest; returns how many cells there are now. */
  private outline(cells: readonly CellPos[], start: number, strength: number): number {
    const { mirrored } = getWell();
    const has = (x: number, y: number): number => (cells.some((o) => o.x === x && o.y === y) ? 1 : 0);
    let n = start;
    for (const c of cells) {
      // Enlarged in x/y so neighbouring ghost cells meet into one shape.
      this.ghostMesh.setMatrixAt(n, this.m.compose(cellToWorld(c.x, c.y, this.v), this.q.identity(), this.s.set(GHOST_SCALE, GHOST_SCALE, 0.96)));
      const left = has(c.x - 1, c.y);
      const right = has(c.x + 1, c.y);
      this.ghostMask.setXY(n, (mirrored ? right : left) + (mirrored ? left : right) * 2 + has(c.x, c.y - 1) * 4 + has(c.x, c.y + 1) * 8, strength);
      n++;
    }
    return n;
  }

  // ------------------------------------------------------------------ beside the well

  private syncPods(engine: Engine, live: LiveFlags, now: number, dt: number): void {
    const to = wellHalf(getWell(), live.turnMs > 0);
    const at = this.podHalf;
    const moved = Math.abs(to.x - at.x) > 0.002 || Math.abs(to.y - at.y) > 0.002;
    const k = moved ? 1 - Math.exp(-dt / 0.18) : 1;
    at.x += (to.x - at.x) * k;
    at.y += (to.y - at.y) * k;
    at.cell = to.cell;
    const reversible = engine.mods?.has('reverseQueue') ?? false;
    const count = nextShown(engine, this.nextCount);
    const next = this.showNext && count > 0 ? engine.preview(count) : [];
    const key = `${engine.hold ?? '-'}${engine.holdUsed || live.noHold ? 1 : 0}|${next.join('')}|${this.showHold}${this.podsSwapped}${reversible}${engine.mods?.queueReversed ?? ''}${live.size}${count}${this.podsAbove}`;
    const turning = now - this.cardsAt < CARD_TURN + CARD_STEP * 6 + 0.1;
    if (key === this.podsKey && !moved && !turning) return;
    this.podsKey = key;
    this.rebuildPods(engine, next, live, reversible, this.calm ? CARD_TURN * 9 : now - this.cardsAt);
  }

  private placeMini(type: PieceType, size: PieceSize, cx: number, cy: number, scale: number, start: number, dim: boolean, open = 1): number {
    // A giant piece looks like an ordinary one, only bigger; tiny ones have fewer blocks.
    const cells = shapeCells(type, 0, size === 'tiny' ? 'tiny' : 'normal');
    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const base = this.colorOf(PIECE_TYPES.indexOf(type) + 1);
    const color = dim ? this.tmpColor.copy(base).multiplyScalar(0.3) : base;
    const glyph = this.glyphsOn ? PIECE_TYPES.indexOf(type) + 1 : 0;
    cells.forEach((c, i) => {
      this.pods.write(start + i, color, glyph, packState(0), 0, -1000, -1000);
      this.v.set(cx + (c.x - midX) * scale * open, cy + (c.y - midY) * scale, 0);
      this.m.compose(this.v, this.q.identity(), this.s.set(scale * open, scale, scale));
      this.pods.mesh.setMatrixAt(start + i, this.m);
    });
    return start + cells.length;
  }

  private rebuildPods(engine: Engine, next: readonly PieceType[], live: LiveFlags, reversible: boolean, sinceTurn: number): void {
    let n = 0;
    const side = this.podsSwapped ? -1 : 1;
    const big = live.size === 'giant' ? 1.3 : 1;
    const put = (type: PieceType, at: PodPlace, size: number, dim: boolean, open?: number): number => this.placeMini(type, live.size, at.x * side, at.y, at.scale * size, n, dim, open);
    if (this.showHold && engine.hold) n = put(engine.hold, holdPlace(this.podHalf, this.podsAbove, next.length), big, engine.holdUsed || live.noHold);
    // A queue that runs backwards is dealt from below: its pieces stay where they are, and the end they leave from changes.
    const last = REVERSED_WINDOW - 1;
    const emphasis = reversible ? 1.25 : 1.08;
    next.forEach((t, i) => {
      const slot = engine.mods?.queueReversed ? last - i : i;
      const size = (i === 0 ? emphasis : 0.94) * (i === 0 ? big : 1);
      // Turned over from the top down, each seen from its edge first.
      const open = Math.sin(Math.min(1, Math.max(0.03, (sinceTurn - slot * CARD_STEP) / CARD_TURN)) * (Math.PI / 2));
      n = put(t, nextPlace(this.podHalf, this.podsAbove, next.length, slot), size, false, open);
    });
    this.pods.commit(n);
  }

  /** Bounds of the well and the pieces outside it, for the camera. */
  framing(): BoardFrame {
    const engine = this.engineRef;
    return boardFrame(this.bounds(), this.podsAbove, engine && this.showNext ? nextShown(engine, this.nextCount) : 1, engine?.mods?.turned);
  }

  /** Corners of the well in the board's space, as wide as it gets while it goes round. */
  bounds(): WellHalf {
    return wellHalf(getWell(), (this.engineRef?.mods?.live.turnMs ?? 0) > 0);
  }

  /** The column (from 0, the wall of the engine's first column) under a point of the well's own space. */
  columnAt(x: number): number {
    const { cols, mirrored } = getWell();
    const column = x + cols / 2;
    return mirrored ? cols - column : column;
  }

  dispose(): void {
    this.settled.dispose();
    this.active.dispose();
    this.pods.dispose();
    this.ghost.material.dispose();
    this.ghostDepth.dispose();
    this.ghostGeometry.dispose();
    this.plate.material.dispose();
    this.frame.material.dispose();
    this.frameLine.dispose();
    this.dim.material.dispose();
    this.darkness.material.dispose();
    this.warning.material.dispose();
    (this.targetMesh.material as { dispose(): void }).dispose();
    for (const m of [this.plateMesh, this.dimMesh, this.darkMesh, this.targetMesh, this.warningMesh]) m.geometry.dispose();
    for (const m of [...this.frameMeshes, ...this.lineMeshes]) m.geometry.dispose();
    this.geometry.dispose();
  }
}

export { pieceTypeFromCell };
