/**
 * One world on its own: the real renderer, board and environment without menus, audio or a dev
 * server. `scripts/view-world.ts` bundles this file with a single world's files, opens it in
 * Chrome and drives it through `window.viewer`. It is never part of the game's own build.
 *
 * Time only passes when the script asks for it (`advance`), so what it shows is repeatable.
 */
import { Box3, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three/webgpu';
import { MetronomeFeatureSource } from '../audio/analysis/features';
import { choosePlacement } from '../game/ai/bot';
import { Engine } from '../game/core/engine';
import type { GameAction, GameEvent } from '../game/core/types';
import { fitsGround, pointsRight, type GridKind } from '../game/grid/lattice';
import { buildModeRules, getMode, type ModeId } from '../game/modes/modes';
import { makeRules } from '../game/rules/rules';
import { registerBuiltinComponents } from '../rendering/environments/builtins';
import { registerBuiltinEffects } from '../rendering/fx/lineClearEffects';
import { registerBuiltinTransitions } from '../rendering/fx/transitions';
import { perfStore } from '../rendering/renderer/perfStore';
import { RenderSystem } from '../rendering/renderer/RenderSystem';
import { daylightTarget } from '../rendering/environments/daylight';
import { PIECE_TYPES, pieceCellId, type PieceType, type Rotation } from '../game/pieces/pieces';
import { defaultSettings, type Settings } from '../settings/schema';
import type { CallAction } from '../sdk/types';
import { getStage } from '../stages/registry';
import { StageManager } from '../stages/StageManager';
import type { CloseUp, Viewer, ViewerState } from './viewerApi';

let close: CloseUp | null = null;
/** Heading of the object the camera follows, from its own travel (smoothed). */
const follow = { x: Number.NaN, z: 0, fx: 0, fz: 1, centre: null as Vector3 | null };

/** The box around a body's meshes as they are posed now (their dots and trails do not count). */
function bodyBox(object: Object3D): Box3 {
  const box = new Box3();
  const v = new Vector3();
  object.updateWorldMatrix(true, false);
  // Not `updateWorldMatrix(…, true)`: only this one refreshes a skinned mesh's own bind matrix.
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (o instanceof SkinnedMesh) o.skeleton.update();
    const n = o.geometry.getAttribute('position')?.count ?? 0;
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 1500))) box.expandByPoint(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld));
  });
  return box;
}

/** After the game's own camera has moved, the review camera takes its place. */
function parkCamera(): void {
  const { camera } = render.cameraRig;
  const from = new Vector3();
  const to = new Vector3();
  if (!close) return;
  if (close.layer) {
    const object = render.environments.current?.layers().find((l) => l.id === close?.layer)?.object;
    if (!object) return;
    const one = object.children.length > 0 ? (object.children[Math.min(close.child ?? 0, object.children.length - 1)] as Object3D) : object;
    one.updateWorldMatrix(true, false);
    const q = one.getWorldPosition(new Vector3());
    if (Number.isNaN(follow.x)) {
      Object.assign(follow, { x: q.x, z: q.z });
      // Measured on its skinned vertices; kept from there, so that the camera does not bob with it.
      follow.centre = close.centre ? one.worldToLocal(bodyBox(one).getCenter(new Vector3())) : null;
    }
    const dx = q.x - follow.x;
    const dz = q.z - follow.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4 && d < 5) {
      follow.fx += (dx / d - follow.fx) * 0.2;
      follow.fz += (dz / d - follow.fz) * 0.2;
      const l = Math.hypot(follow.fx, follow.fz) || 1;
      follow.fx /= l;
      follow.fz /= l;
    }
    follow.x = q.x;
    follow.z = q.z;
    if (follow.centre) one.localToWorld(q.copy(follow.centre));
    const place = (o: readonly [number, number, number], out: Vector3): Vector3 => out.set(q.x - follow.fz * o[0] + follow.fx * o[2], q.y + o[1], q.z + follow.fx * o[0] + follow.fz * o[2]);
    place(close.offset ?? [8, 2, 0], from);
    place(close.look ?? [0, 1.5, 0], to);
  } else {
    from.set(...(close.position ?? [0, 1.5, 31]));
    to.set(...(close.target ?? [0, 0, 0]));
  }
  camera.position.copy(from);
  camera.fov = close.fov;
  camera.near = 0.1;
  camera.far = 6000;
  camera.lookAt(to);
  camera.updateProjectionMatrix();
}

registerBuiltinComponents();
registerBuiltinEffects();
registerBuiltinTransitions();

let render: RenderSystem;
let settings: Settings;
let engine: Engine;
let clock = 60_000;
let state: ViewerState = { progress: null, board: true, stack: 0 };
let queued: GameEvent[] = [];
let lastFrameMs = 0;
const music = new MetronomeFeatureSource(100);

/** Nothing falls by itself and nothing locks: a shot says what happens. */
const STILL = { gravity: { kind: 'fixed', gravity: 0 }, lockResetMode: 'infinite' } as const;

/** Whether a cell is in the column on the right. */
const isLast = (x: number): boolean => x === engine.board.width - 1;

/** A ragged pile `rows` high with a column left open on the right, the same for every world; the first `under` rows have a hole as well, the next `full` none. */
function pile(rows: number, full: number, under = 0): void {
  const { board } = engine;
  board.clear();
  let seed = 4242;
  const rnd = (): number => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  for (let y = 0; y < rows; y++) {
    let x = 0;
    while (x < board.width) {
      const run = 2 + Math.floor(rnd() * 3);
      const colour = 1 + Math.floor(rnd() * 7);
      for (let i = 0; i < run && x < board.width; i++, x++) {
        const gap = y < under + full ? isLast(x) || (y < under && x === 2) : isLast(x) || rnd() < 0.18 + (y / Math.max(1, rows)) * 0.3;
        if (!gap) board.set(x, y, colour);
      }
    }
  }
}

type Cells = readonly (readonly [x: number, y: number])[];
interface Sample {
  /** Whole pieces, the top row first. */
  readonly rows: readonly string[];
  /** A piece that lands now, where it comes to rest, and one that hangs over the gap it fits into. */
  readonly lands: readonly [type: PieceType, cells: Cells];
  readonly hangs: readonly [type: PieceType, cells: Cells];
}
/** The pile of the block pictures. */
const SAMPLES: Readonly<Record<GridKind, Sample>> = {
  square: {
    rows: ['J.ZZ......', 'JJJZZSS..L', 'IIIISS.LLL'],
    lands: ['O', [[3, 3], [4, 3], [3, 4], [4, 4]]],
    hangs: ['T', [[0, 4], [1, 4], [2, 4], [1, 3]]],
  },
  hexagon: {
    rows: ['...ZZ..TZZ.', 'LIIZJJTTTZ.', 'LLLIIJJSSS.'],
    lands: ['O', [[5, 2], [6, 2], [5, 3], [6, 3]]],
    hangs: ['T', [[0, 3], [1, 3], [2, 3], [1, 4]]],
  },
  triangle: {
    rows: ['.I......', '.IZ.....', '.IZ.T.T.', 'OIZJTOT.', 'OIZOTOT.', 'ZSIOZZZ.'],
    lands: ['S', [[5, 3], [5, 4], [5, 5], [5, 6]]],
    hangs: ['O', [[3, 5], [3, 6]]],
  },
};

/** Whether a piece can be at a place: one of triangles stands only where one points to the left. */
const isPlace = (x: number, y: number): boolean => engine.grid.kind !== 'triangle' || !pointsRight(x, y, engine.board.fold);

/** Where the piece of a shot hangs: an even column, so a place in every even row. */
const inMiddle = (): number => (engine.grid.kind === 'square' ? 3 : 4);

/** The position of a piece in which it takes these cells. */
function posed(type: PieceType, cells: Cells): { type: PieceType; rotation: Rotation; x: number; y: number } {
  const { grid, board } = engine;
  const wanted = cells.map(String).sort().join(' ');
  for (let rotation = 0; rotation < grid.turns; rotation++) {
    // The point a piece turns about may lie outside the well.
    for (let x = -4; x <= board.width + 4; x++) {
      for (let y = -6; y < board.visibleRows; y++) {
        if (!isPlace(x, y)) continue;
        const taken = grid.cells(type, rotation as Rotation, undefined, x).map((c) => String([x + c.x, y + c.y]));
        if (taken.sort().join(' ') === wanted) return { type, rotation: rotation as Rotation, x, y };
      }
    }
  }
  throw new Error(`no ${type} lies in ${wanted}`);
}

/** Triangles can come down on a point, with a hole under them: this one does not. */
function stands(active: { type: PieceType; rotation: Rotation; x: number; y: number }): boolean {
  const { grid, board } = engine;
  if (grid.kind !== 'triangle') return true;
  engine.restore({ ...engine.snapshot(), cells: board.cells.slice(), active });
  return fitsGround(engine.restingCells(), (x, y) => engine.board.get(x, y) !== 0);
}

/** The longest piece, upright over the open column on the right. */
function upright(): { type: PieceType; rotation: Rotation; x: number; y: number } {
  const { grid, board } = engine;
  const high = board.visibleRows - 5 * grid.fall;
  if (grid.kind === 'square') return { type: 'I', rotation: 1, x: board.width - 3, y: high };
  const length = (type: PieceType): number => grid.cells(type, 0, undefined, 0).length;
  for (const type of [...PIECE_TYPES].sort((a, b) => length(b) - length(a))) {
    for (let rotation = 0; rotation < grid.turns; rotation++) {
      for (let x = board.width - 2; x <= board.width; x++) {
        const piece = { type, rotation: rotation as Rotation, x, y: isPlace(x, high) ? high : high - 1 };
        if (grid.cells(type, piece.rotation, undefined, x).every((c) => isLast(x + c.x)) && stands(piece)) return piece;
      }
    }
  }
  throw new Error('no piece stands upright');
}

/** The player of a mode: the bot, one piece every `pace` seconds. */
const bot = { on: false, pace: 0.6, wait: 0 };
/** What happened in the last frame. */
let happened: readonly GameEvent[] = [];

function tap(action: GameAction): void {
  engine.press(action);
  engine.release(action);
}

function botTurn(dt: number): void {
  if (!bot.on || !engine.active || engine.isOver) return;
  bot.wait -= dt;
  if (bot.wait > 0) return;
  bot.wait = bot.pace;
  const choice = choosePlacement(engine);
  if (choice?.useHold) tap('hold');
  for (const action of choice?.actions ?? []) tap(action);
}

/**
 * The board alone, and the same chance in every run: two versions of the code can be compared pixel
 * by pixel (`view-world.ts --bare`). Layers are switched off instead of `visible`, which some worlds
 * set themselves in every frame.
 */
let bare = false;
let chance = 0;
function strip(): void {
  chance = 20_261_227;
  const keep = new Set<Object3D>([render.boardRoot, render.lights.group, render.fxRoot]);
  const visit = (o: Object3D): void => {
    if (keep.has(o)) return;
    if ('isMesh' in o || 'isPoints' in o || 'isLine' in o || 'isSprite' in o) o.layers.disableAll();
    o.children.forEach(visit);
  };
  visit(render.scene);
}

function frame(dt: number): void {
  clock += dt * 1000;
  botTurn(dt);
  if (state.progress !== null && !engine.isOver) engine.advanceTo(engine.tick + Math.round(dt * 1000));
  const events = [...queued, ...engine.drainEvents()];
  happened = events;
  queued = [];
  const beats = music.update(clock, dt);
  if (state.section) {
    music.features.section = state.section;
    music.features.sectionKind = state.section;
  }
  const playing = state.progress !== null;
  render.render({ now: clock, dt, engine: playing ? engine : null, events: playing ? events : [], paused: false, audio: music.features, beats, progress: state.progress ?? 0, musicActive: true });
}

const viewer: Viewer = {
  async open(id, o) {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    render = await RenderSystem.create(canvas, o.webgl2 ? 'webgl2' : 'webgpu');
    const s = defaultSettings();
    if (o.detail) s.graphics.environmentDetail = o.detail;
    if (o.reducedMotion) s.accessibility.reducedMotion = 'on';
    if (o.dots) s.graphics.objects = 'dots';
    s.graphics.dynamicResolution = false;
    settings = s;
    render.applySettings(s);
    bare = o.bare === true;
    if (bare) Math.random = () => (chance = (Math.imul(chance, 1_664_525) + 1_013_904_223) >>> 0) / 4_294_967_296;
    render.resize();
    const rig = render.cameraRig;
    const own = rig.update.bind(rig);
    rig.update = (dt, time, beat) => {
      own(dt, time, beat);
      parkCamera();
    };
    engine = new Engine({ rules: makeRules(STILL), seed: 7 });
    const warnings: string[] = [];
    const info = getStage(id);
    if (!info?.manifest) throw new Error(`world "${id}": ${info?.errors.join('; ') ?? 'not found'}`);
    warnings.push(...info.errors);
    const stages = new StageManager(render);
    music.setBpm(info.manifest.music.bpm, clock);
    music.beatsPerBar = info.manifest.music.beatsPerBar;
    if (!(await stages.show(id, { transition: 0 }))) throw new Error(stages.lastError ?? `world "${id}" did not load`);
    const env = render.environments.current;
    warnings.push(...(env?.warnings ?? []));
    return { backend: render.kind, warnings, layers: env?.componentCount ?? 0, buildMs: Math.round(perfStore.getState().stageLoadMs ?? 0) };
  },
  mode(id, variantId, seed, pace, progress) {
    const mode = getMode(id as ModeId);
    engine = new Engine({ rules: buildModeRules(mode.id, variantId ?? mode.defaultVariant), seed });
    engine.start();
    Object.assign(bot, { on: pace > 0, pace, wait: 0.3 });
    state = { progress, board: true, stack: 0 };
    render.boardRoot.visible = true;
    render.setGameLook(mode.look.blocks, mode.look.pieceColors);
    (render.environments as unknown as { daylight: number }).daylight = daylightTarget(progress, true);
  },
  well(id) {
    const mode = getMode(id as ModeId);
    engine = new Engine({ rules: { ...buildModeRules(mode.id, mode.defaultVariant), ...STILL }, seed: 7 });
    bot.on = false;
  },
  async until(type, id, seconds) {
    for (let i = 0; i < seconds * 60 && !engine.isOver; i++) {
      frame(1 / 60);
      if (i % 20 === 19) await new Promise((r) => requestAnimationFrame(r));
      if (happened.some((e) => e.type === type && (id === undefined || ('id' in e && e.id === id) || ('kind' in e && e.kind === id)))) return true;
    }
    return happened.some((e) => e.type === type);
  },
  blocks(design) {
    settings = { ...settings, graphics: { ...settings.graphics, blockDesign: design }, gameplay: { ...settings.gameplay, ghost: false } };
    render.applySettings(settings);
  },
  async sample() {
    const { board } = engine;
    const { rows, lands, hangs } = SAMPLES[engine.grid.kind];
    const put = ([type, cells]: readonly [PieceType, Cells], up: number): void => {
      const at = posed(type, cells);
      engine.restore({ ...engine.snapshot(), cells: board.cells.slice(), active: { ...at, y: at.y + up } });
    };
    state = { progress: 1, board: true, stack: 0, section: 'verse' };
    render.boardRoot.visible = true;
    board.clear();
    rows.forEach((row, i) => [...row].forEach((c, x) => c !== '.' && board.set(x, rows.length - 1 - i, pieceCellId(c as PieceType))));
    put(lands, 5 * engine.grid.fall);
    await viewer.advance(6, 30);
    tap('hardDrop');
    put(hangs, 0);
    await viewer.advance(0.3, 60);
  },
  press(action) {
    tap(action as GameAction);
  },
  where(layer, child) {
    const object = render.environments.current?.layers().find((l) => l.id === layer)?.object?.children[child];
    if (!object) return null;
    const box = bodyBox(object);
    const round = (v: Vector3): number[] => v.toArray().map((x) => Math.round(x * 100) / 100);
    return { at: round(object.getWorldPosition(new Vector3())), min: round(box.min), max: round(box.max) };
  },
  camera(next) {
    close = next;
    follow.x = Number.NaN;
  },
  set(next) {
    state = next;
    render.boardRoot.visible = next.board;
    render.fxRoot.visible = true;
    const { fall } = engine.grid;
    pile(next.stack * fall, 0);
    const snap = engine.snapshot();
    // Above the pile, in low wells too.
    const y = Math.max(engine.board.visibleRows - 6 * fall, (next.stack + 2) * fall);
    engine.restore({ ...snap, cells: engine.board.cells.slice(), active: { type: 'T', rotation: 0, x: inMiddle(), y }, hold: 'J' });
    // The light follows the run over seconds; a still picture starts where it would have settled.
    (render.environments as unknown as { daylight: number }).daylight = daylightTarget(next.progress ?? 1, next.progress !== null);
  },
  async advance(seconds, hz = 30, every = false) {
    const steps = Math.max(1, Math.round(seconds * hz));
    if (bare) strip();
    const nextFrame = (): Promise<unknown> => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < steps; i++) {
      // three.js draws the scene once per browser frame: the steps in between only move the world,
      // and the last one always gets a frame of its own, so that the picture is of this moment.
      if (every || i === steps - 1) await nextFrame();
      const t = performance.now();
      frame(1 / hz);
      lastFrameMs = performance.now() - t;
      if (i % 4 === 3 || i === steps - 1) await nextFrame();
    }
  },
  call(id, action, params) {
    const layer = render.environments.current?.layers().find((l) => l.id === id);
    if (!layer) throw new Error(`no layer "${id}"`);
    layer.call({ action: action as CallAction, params, trigger: 'review', strength: 1, time: clock / 1000 });
  },
  gap() {
    const { grid, board } = engine;
    const x = inMiddle();
    const cells = grid.cells('T', 0, undefined, x).map((c) => ({ x: x + c.x, y: 2 * grid.fall + c.y }));
    for (const c of cells) for (let y = 0; y < Math.max(7, state.stack) * grid.fall; y++) if (board.get(c.x, y) === 0) board.set(c.x, y, 3);
    for (const c of cells) board.set(c.x, c.y, 0);
    engine.restore({ ...engine.snapshot(), cells: board.cells.slice(), active: { type: 'T', rotation: 0, x, y: board.visibleRows - (grid.fall === 2 ? 10 : 5) } });
    engine.setHandling({ ...engine.handling, dropThrough: true });
  },
  drop(clear, under = 0) {
    const { fall } = engine.grid;
    if (clear > 0) pile(Math.max(8, state.stack) * fall, clear, under);
    const snap = engine.snapshot();
    engine.restore({ ...snap, cells: engine.board.cells.slice(), active: clear > 0 ? upright() : { type: 'T', rotation: 0, x: inMiddle(), y: engine.board.visibleRows - (fall === 2 ? 10 : 5) } });
    frame(1 / 60);
    engine.press('hardDrop');
    engine.release('hardDrop');
    queued.push(...engine.drainEvents());
  },
  stats() {
    const { render: drawn, memory } = render.renderer.info;
    return { drawCalls: drawn.drawCalls, triangles: drawn.triangles, geometries: memory.geometries, textures: memory.textures, frameMs: Math.round(lastFrameMs * 10) / 10 };
  },
};

(window as unknown as { viewer: Viewer }).viewer = viewer;
