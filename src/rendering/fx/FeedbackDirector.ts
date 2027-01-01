import { AdditiveBlending, Color, InstancedInterleavedBuffer, InstancedMesh, MeshBasicNodeMaterial, type BufferGeometry } from 'three/webgpu';
import { clamp, exp, float, instancedBufferAttribute, max, mix, mrt, positionGeometry, step, vec3, vec4 } from 'three/tsl';
import type { Engine } from '../../game/core/engine';
import type { GameEvent, GoneCell } from '../../game/core/types';
import { ABILITIES } from '../../game/mods/abilities';
import { PIECE_TYPES, pieceTypeFromCell } from '../../game/pieces/pieces';
import { registries } from '../../sdk/registry';
import type { ClearInfo, EffectContext, StageGameEvent, StagePalette } from '../../sdk/types';
import type { PiecePalette } from '../../config/palette';
import type { BurstSystem } from '../particles/BurstSystem';
import type { CameraRig } from '../camera/CameraRig';
import { blastDelay, freeFallSeconds, winDelay } from '../../config/timing';
import { BLAST_HOLD, clearHold } from '../board/BoardView';
import { CELL_HEIGHT } from '../../game/grid/lattice';
import { cellToWorld, getWell, isTurned, middleOfCells, wellBox } from '../board/well';
import { emitBlast, emitLanding, flipWell, frameUniforms, placeInWell } from '../shaders/uniforms';
import { DropBeams } from './DropBeams';

/** As many blocks as a full well has: all of them may go at once. */
const GHOST_CAP = 400;
/** Seconds a cleared block takes to break up once it stops standing. */
const GHOST_FADE = 0.1;

/** How far one clear moves the stack's tone on (radians of the colour field's phase). */
export function toneStep(lines: number): number {
  return 1.1 + Math.max(1, Math.min(4, lines)) * 0.4;
}

/**
 * How strong the light of a landing is (0..1): a piece that settled on its own glows a little, a
 * hard drop more the further it fell.
 */
export function landingStrength(rows: number): number {
  return rows <= 0 ? 0.4 : Math.min(1, 0.5 + 0.5 * Math.min(1, rows / 12));
}

/** Centre column of a set of cells, 0 (left wall) .. 10 (right wall); the middle without cells. */
export function columnOf(cells: readonly { readonly x: number }[]): number {
  if (cells.length === 0) return 5;
  let sum = 0;
  for (const c of cells) sum += c.x;
  return sum / cells.length + 0.5;
}

/** The same in the well of the game: in a well that is not made of squares, by where the cells stand in it. */
function columnInWell(cells: readonly { readonly x: number; readonly y: number }[]): number {
  return getWell().grid === 'square' || cells.length === 0 ? columnOf(cells) : (middleOfCells(cells).x / wellBox().width + 0.5) * 10;
}
export const GHOST_STRIDE = 12; // [x y z t0] [r g b hold] [wait white turned -]

type Rgb = readonly [number, number, number];

/** Fire: what an explosion throws. */
const EMBER: Rgb = [2.6, 0.95, 0.2];
/** The light of a shield, and of a stack that was cleaned. */
const AQUA: Rgb = [0.3, 1.9, 1.2];
/** What infected blocks are full of. */
const ACID: Rgb = [0.7, 1.9, 0.35];

export interface FeedbackSettings {
  intensity: number;
  reducedMotion: boolean;
  screenEffects: number;
}

/**
 * Turns gameplay events into visual feedback: particles, clear ghosts, camera emphasis,
 * global pulses and stage events. Purely presentational — never touches the engine.
 */
export class FeedbackDirector {
  readonly ghosts: InstancedMesh;
  /** The faint trail a hard drop leaves above the piece. */
  readonly beams = new DropBeams();
  /**
   * How strongly the blocks in play hold the light of a landing (the block preset's `landing`).
   * Above 0 a landing is told by the blocks themselves: light swells in the piece and spills into
   * the blocks around it, and nothing sparks. At 0 (surfaces that hold no light) a landing throws
   * its sparks as it always did.
   */
  landingLight = 0;
  /** Rows the piece fell in the hard drop that is about to lock (0 = it settled on its own). */
  private dropped = 0;
  private readonly ghostData = new Float32Array(GHOST_CAP * GHOST_STRIDE);
  private readonly ghostBuffer: InstancedInterleavedBuffer;
  private ghostCursor = 0;
  /** Until when any of them is seen. */
  private ghostsUntil = -1;
  /** Things that happen a moment later, when what is falling has landed. */
  private readonly later: { at: number; act: (now: number) => void }[] = [];
  palette: StagePalette = { accent: '#6e8bff', secondary: '#b57cff', highlight: '#eef0ff', fog: '#05040f' };
  piecePalette: PiecePalette | null = null;
  lineClearEffect = { effect: 'prismBurst', params: {} as Record<string, unknown> };
  settings: FeedbackSettings = { intensity: 1, reducedMotion: false, screenEffects: 1 };
  onStageEvent: ((e: StageGameEvent) => void) | null = null;
  private dangerActive = false;
  private readonly tmp = new Color();

  constructor(
    private readonly bursts: BurstSystem,
    private readonly camera: CameraRig,
    geometry: BufferGeometry,
  ) {
    for (let i = 0; i < GHOST_CAP; i++) this.ghostData[i * GHOST_STRIDE + 3] = -1e6;
    this.ghostBuffer = new InstancedInterleavedBuffer(this.ghostData, GHOST_STRIDE, 1);
    const a0 = instancedBufferAttribute<'vec4'>(this.ghostBuffer, 'vec4', GHOST_STRIDE, 0);
    const a1 = instancedBufferAttribute<'vec4'>(this.ghostBuffer, 'vec4', GHOST_STRIDE, 4);
    const a2 = instancedBufferAttribute<'vec4'>(this.ghostBuffer, 'vec4', GHOST_STRIDE, 8);
    // A cleared block turns to solid white light and stands for `hold` seconds, then breaks up:
    // it takes its own colour back, shrinks a little and goes out while its dust takes over.
    // For its first frames it is a thin horizontal streak that swells into the block. A block that
    // has to wait for its turn (the next bomb in line) stands there in its own colour until then.
    const age = frameUniforms.time.sub(a0.w);
    const hold = a1.w;
    const k = clamp(age.sub(hold).div(GHOST_FADE), 0, 1);
    const waits = step(age, 0);
    const alive = step(a2.x.negate(), age).mul(step(age, hold.add(GHOST_FADE)));
    const onset = exp(max(age, 0).mul(-42)).mul(waits.oneMinus()).mul(a2.y);
    const shrink = float(1).sub(k.mul(0.2));
    // A triangle that points to the left is the other one turned half round.
    const turned = a2.z.mul(-2).add(1);
    const scale = vec3(float(1).add(onset.mul(0.6)), float(1).sub(onset.mul(0.5)), 1).mul(shrink).mul(alive).mul(vec3(turned, turned, 1));
    const white = vec3(1.12, 1.12, 1.12).mul(mix(float(0.6), float(1), frameUniforms.flashLimit));
    const own = a1.xyz.mul(1.2).add(a2.y.mul(0.45));
    const color = mix(mix(own, white, a2.y), own, max(k.mul(0.7), waits)).mul(float(1).sub(k).pow(1.6)).mul(alive);
    const material = new MeshBasicNodeMaterial();
    material.positionNode = positionGeometry.mul(scale).add(a0.xyz.mul(placeInWell(a0.w.sub(a2.x))));
    material.colorNode = vec4(color, 1);
    // Only a little of it reaches the bloom pass: the row should read as white blocks, not as a haze.
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.22), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    material.fog = false;
    this.ghosts = new InstancedMesh(geometry, material, GHOST_CAP);
    this.ghosts.frustumCulled = false;
    this.ghosts.renderOrder = 3;
  }

  setGeometry(geometry: BufferGeometry): void {
    this.ghosts.geometry = geometry;
  }

  private effectContext(): EffectContext {
    return {
      bursts: this.bursts,
      uniforms: frameUniforms,
      palette: this.palette,
      cellToWorld: (x, y) => {
        const v = cellToWorld(x, y);
        return { x: v.x, y: v.y, z: v.z };
      },
      intensityScale: this.settings.intensity,
      reducedMotion: this.settings.reducedMotion,
      cols: getWell().cols,
    };
  }

  private cellColor(cell: number): [number, number, number] {
    const type = pieceTypeFromCell(cell);
    const hex = type && this.piecePalette ? this.piecePalette[type] : '#9aa0c0';
    this.tmp.set(hex).convertSRGBToLinear();
    return [this.tmp.r, this.tmp.g, this.tmp.b];
  }

  /**
   * A block that goes: white light standing for `hold` seconds from `now`, then breaking up. It is
   * there `wait` seconds before that in its own colour, and `white` says how white it turns.
   */
  private ghost(x: number, y: number, color: Rgb, now: number, hold: number, wait = 0, white = 1): void {
    const i = this.ghostCursor;
    this.ghostCursor = (this.ghostCursor + 1) % GHOST_CAP;
    const p = cellToWorld(x, y);
    this.ghostData.set([p.x, p.y, p.z, now, color[0], color[1], color[2], hold, wait, white, isTurned(x, y) ? 1 : 0, 0], i * GHOST_STRIDE);
    this.ghostBuffer.needsUpdate = true;
    this.ghostsUntil = Math.max(this.ghostsUntil, now + hold + GHOST_FADE);
  }

  private puff(x: number, y: number, z: number, count: number, color: Rgb, now: number, opts: { speed?: number; size?: number; up?: number; life?: number; shape?: 'soft' | 'spark' | 'star' } = {}): void {
    const n = this.bursts.budget(count * this.settings.intensity);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (opts.speed ?? 2) * (0.4 + Math.random());
      this.bursts.emit(
        {
          x: x + (Math.random() - 0.5) * 0.6,
          y,
          z: z + (Math.random() - 0.5) * 0.5,
          vx: Math.cos(a) * s,
          vy: (opts.up ?? 0.6) * s + Math.random(),
          vz: Math.sin(a) * s * 0.4,
          r: color[0],
          g: color[1],
          b: color[2],
          size: (opts.size ?? 0.22) * (0.6 + Math.random() * 0.8),
          life: (opts.life ?? 0.55) * (0.6 + Math.random() * 0.8),
          gravity: -2,
          drag: 2.4,
          shape: opts.shape ?? 'soft',
          swirl: 0.4,
        },
        now,
      );
    }
  }

  /** Expanding ring of light around the board centre (perfect clear, level up, stage change). */
  private shockwave(color: [number, number, number], size: number, now: number, life = 0.9): void {
    if (this.settings.screenEffects <= 0.01) return;
    const k = this.settings.screenEffects;
    this.bursts.emit({ x: 0, y: 0, z: 1.5, vx: 0, vy: 0, vz: 0, r: color[0] * 1.6 * k, g: color[1] * 1.6 * k, b: color[2] * 1.6 * k, size, life, drag: 1, shape: 'ring' }, now);
  }

  /**
   * What is left of cleared blocks: a few sparks lifting off the rows while they stand, then, as
   * they break up, a dense cloud of fine dust in the blocks' own light that drifts up and out and
   * fades. Bigger clears throw more of it, and from three lines some escapes past the walls.
   */
  private clearDust(cells: readonly { x: number; y: number; color: readonly [number, number, number] }[], lines: number, perfect: boolean, now: number, hold: number): void {
    const k = this.settings.intensity;
    if (k <= 0.01 || cells.length === 0) return;
    const calm = this.settings.reducedMotion;
    const hi = this.hex(this.palette.highlight);
    const big = lines >= 4 || perfect;
    const perCell = this.bursts.budget((calm ? 6 : big ? 34 : 22 + lines * 3) * k);
    const drift = calm ? 0.35 : 1;
    for (const c of cells) {
      const p = cellToWorld(c.x, c.y);
      // Dust keeps the block's colour, lifted towards the world's highlight; some of it is white.
      const tint: [number, number, number] = [c.color[0] * 1.3 + hi[0] * 0.7, c.color[1] * 1.3 + hi[1] * 0.7, c.color[2] * 1.3 + hi[2] * 0.7];
      for (let i = 0; i < perCell; i++) {
        const whiteHot = Math.random() < 0.4;
        const gain = (whiteHot ? 3 : 2.2) * (0.6 + Math.random() * 0.8);
        const col = whiteHot ? [1, 1, 1] : tint;
        const large = Math.random() < 0.07;
        this.bursts.emit(
          {
            x: p.x + (Math.random() - 0.5) * 1.0,
            y: p.y + (Math.random() - 0.5) * 1.0,
            z: 0.55 + Math.random() * 0.3,
            vx: ((Math.random() - 0.5) * 2.2 + p.x * 0.18) * drift,
            vy: (Math.random() * Math.random() * 4.2 - 0.25) * drift,
            vz: (Math.random() - 0.5) * 0.9 * drift,
            r: (col[0] as number) * gain,
            g: (col[1] as number) * gain,
            b: (col[2] as number) * gain,
            size: large ? 0.22 + Math.random() * 0.14 : 0.08 + Math.random() * 0.1,
            life: (0.4 + Math.random() * 0.95) * (big ? 1.25 : 1),
            delay: hold + Math.random() * 0.07,
            gravity: 0.5,
            drag: 1.5,
            shape: 'soft',
            swirl: 0.45 * drift,
          },
          now,
        );
      }
      // While the row stands, a spark or two lifts off it.
      if (!calm && Math.random() < 0.55 * Math.min(1, k)) {
        this.bursts.emit({ x: p.x + (Math.random() - 0.5) * 0.9, y: p.y + 0.4, z: 0.6, vx: (Math.random() - 0.5) * 1.2, vy: 1 + Math.random() * 2.2, vz: 0, r: 1.8, g: 1.8, b: 1.8, size: 0.05 + Math.random() * 0.05, life: 0.4 + Math.random() * 0.4, delay: Math.random() * hold, gravity: 0.3, drag: 1.2, shape: 'soft', swirl: 0.6 }, now);
      }
    }
    if (lines >= 3 && !calm) {
      // Some of it is thrown clear of the well, from both ends of every row.
      const wall = wellBox().width / 2;
      const rows = [...new Set(cells.map((c) => c.y))];
      const count = this.bursts.budget((big ? 14 : 8) * k);
      for (const row of rows) {
        const y = cellToWorld(0, row).y;
        for (const side of [-1, 1]) {
          for (let i = 0; i < count; i++) {
            const g = 1.6 + Math.random();
            this.bursts.emit({ x: side * wall, y: y + (Math.random() - 0.5) * 0.9, z: 0.5, vx: side * (2 + Math.random() * 7), vy: (Math.random() - 0.3) * 3, vz: (Math.random() - 0.5) * 2, r: (0.5 + hi[0] * 0.5) * g, g: (0.5 + hi[1] * 0.5) * g, b: (0.5 + hi[2] * 0.5) * g, size: 0.05 + Math.random() * 0.08, life: 0.5 + Math.random() * 0.7, delay: hold + Math.random() * 0.08, gravity: -1, drag: 1.8, shape: 'soft', swirl: 0.4 }, now);
          }
        }
      }
    }
  }

  /**
   * The trail of a hard drop: a faint streak of the piece's own colour above where it landed, as
   * wide as the piece, thinning out towards where it fell from; taller drops leave a little more.
   * Short hops leave nothing. It is a trail, not a light: the landing itself is told by the blocks.
   */
  private dropLight(cells: readonly { x: number; y: number }[], rows: number, color: readonly [number, number, number], now: number): void {
    const k = Math.min(1.2, this.settings.intensity);
    if (rows < 3 || k <= 0.01 || cells.length === 0) return;
    let left = 99;
    let right = -99;
    let low = 99;
    for (const c of cells) {
      const p = cellToWorld(c.x, c.y);
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
      low = Math.min(low, p.y);
    }
    const foot = low - 0.5;
    const top = Math.min(wellBox().height / 2, low + rows * CELL_HEIGHT[getWell().grid] + 2.5);
    if (top - foot < 1.5) return;
    const hi = this.hex(this.palette.highlight);
    const gain = (0.2 + 0.22 * Math.min(1, rows / 12)) * k;
    this.beams.emit({ x: (left + right) / 2, y: (foot + top) / 2, width: right - left + 1.25, height: top - foot, r: (color[0] * 0.8 + hi[0] * 0.2) * gain, g: (color[1] * 0.8 + hi[1] * 0.2) * gain, b: (color[2] * 0.8 + hi[2] * 0.2) * gain, duration: 0.22 }, now);
  }

  /**
   * A piece has come down: on blocks that hold light, the light of the landing starts in the
   * middle of the piece (it swells there and spills into the blocks around it; the block material
   * does the rest). Harder landings are brighter.
   */
  private landing(cells: readonly { x: number; y: number }[], rows: number, now: number, soft: boolean): void {
    const k = soft ? 1 : Math.min(1, this.settings.intensity) * Math.min(1, this.landingLight);
    if (k <= 0.01 || cells.length === 0) return;
    const { x, y } = middleOfCells(cells);
    emitLanding(x, y, now, landingStrength(rows) * k);
  }

  private hex(hex: string, scale = 1): [number, number, number] {
    this.tmp.set(hex).convertSRGBToLinear();
    return [this.tmp.r * scale, this.tmp.g * scale, this.tmp.b * scale];
  }

  handle(events: readonly GameEvent[], engine: Engine | null, nowSec: number): void {
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i];
      if (!l || l.at > nowSec) continue;
      this.later.splice(i, 1);
      if (l.at > nowSec - 1) l.act(nowSec);
    }
    // What happened before gravity turned round stays where it was; the rest lies in the well as it is now.
    const flip = events.findIndex((e) => e.type === 'orientation' && e.kind === 'flip');
    this.show(flip < 0 ? events : events.slice(0, flip + 1), engine, nowSec);
    if (flip >= 0) {
      flipWell('turned', nowSec + 0.004);
      this.show(events.slice(flip + 1), engine, nowSec + 0.008);
    }
    if (engine) {
      const danger = engine.roomAbove <= 4;
      if (danger !== this.dangerActive) {
        this.dangerActive = danger;
        this.onStageEvent?.({ kind: 'danger', active: danger });
      }
    }
    // One instance is always drawn, so the first clear of a game has nothing to compile.
    this.ghosts.count = nowSec <= this.ghostsUntil ? GHOST_CAP : 1;
    this.bursts.flush();
  }

  private show(events: readonly GameEvent[], engine: Engine | null, nowSec: number): void {
    // The active piece's column (0 = left wall .. 10 = right wall), worked out once per frame.
    let pieceColumn: number | null = null;
    const column = (): number => (pieceColumn ??= engine ? columnInWell(engine.activeCells()) : 5);
    const live = engine?.mods?.live;
    this.special(events, engine, nowSec);
    for (const e of events) {
      switch (e.type) {
        case 'move':
          this.onStageEvent?.({ kind: 'move', dx: e.dx, column: column() });
          break;
        case 'hold':
          this.onStageEvent?.({ kind: 'hold', piece: e.held, column: column() });
          break;
        case 'spawn': {
          this.onStageEvent?.({ kind: 'spawn', piece: e.piece, column: column() });
          // Blocks that hold light arrive full of it; the others materialise with a few stars.
          if (this.landingLight <= 0) {
            const p = cellToWorld(e.x + 1, Math.min(e.y + 1, getWell().rows));
            this.puff(p.x, p.y, 0.6, 5, this.cellColor(PIECE_TYPES.indexOf(e.piece) + 1).map((c) => c * 1.5) as [number, number, number], nowSec, { speed: 1.2, size: 0.18, up: 0.2, life: 0.35, shape: 'star' });
          }
          break;
        }
        case 'rotate':
          this.onStageEvent?.({ kind: 'rotate', kick: e.kick > 0, column: column() });
          if (e.kick > 0 && engine?.active) {
            const cells = engine.activeCells();
            const c = cells[0];
            if (c) {
              const p = cellToWorld(c.x, c.y);
              this.puff(p.x, p.y, 0.6, 4, [1.4, 1.4, 1.6], nowSec, { speed: 1.5, size: 0.14, life: 0.3, shape: 'spark' });
            }
          }
          break;
        case 'hardDrop': {
          const color = this.cellColor(PIECE_TYPES.indexOf(e.piece) + 1);
          this.dropLight(e.cells, e.rows, color, nowSec);
          this.dropped = e.rows;
          if (this.landingLight <= 0) {
            const low = e.cells.reduce((m, c) => Math.min(m, c.y), 99);
            for (const c of e.cells.filter((cc) => cc.y === low)) {
              const p = cellToWorld(c.x, c.y);
              this.puff(p.x, p.y - 0.5, 0.5, 6, color.map((v) => v * 1.2) as [number, number, number], nowSec, { speed: 3, size: 0.25, up: 0.3 });
            }
          }
          this.camera.addTrauma(Math.min(0.35, 0.08 + e.rows * 0.012));
          this.onStageEvent?.({ kind: 'hardDrop', rows: e.rows, column: columnInWell(e.cells) });
          break;
        }
        case 'lock': {
          // Soft blocks give way where a piece lands, and in the dark it lights up what is around it.
          const felt = live !== undefined && (live.jelly || live.darkRadius > 0);
          if (this.landingLight > 0 || felt) this.landing(e.cells, this.dropped, nowSec, felt);
          if (this.landingLight <= 0) {
            const low = e.cells.reduce((m, c) => Math.min(m, c.y), 99);
            for (const c of e.cells.filter((cc) => cc.y === low)) {
              const p = cellToWorld(c.x, c.y);
              this.puff(p.x, p.y - 0.5, 0.5, 2, [0.6, 0.65, 0.9], nowSec, { speed: 1.6, size: 0.2, up: 0.2, life: 0.45 });
            }
          }
          this.dropped = 0;
          this.onStageEvent?.({ kind: 'lock', column: columnInWell(e.cells) });
          break;
        }
        case 'lineClear': {
          const intensity = Math.min(1.6, e.lines / 4 + (e.spin !== 'none' ? 0.35 : 0) + (e.backToBack ? 0.2 : 0) + (e.perfectClear ? 0.6 : 0) + Math.min(0.3, Math.max(0, e.combo) * 0.04));
          const cells = e.clearedCells.map((c) => ({ x: c.x, y: c.y, color: this.cellColor(c.cell) }));
          // The rows stand as white blocks for a moment (as long as the mode's clear delay allows),
          // then break up into dust; the world's own clear effect goes off as they break.
          const hold = clearHold(engine?.rules.lineClearDelayMs ?? 250);
          for (const c of cells) this.ghost(c.x, c.y, c.color, nowSec, hold);
          this.clearDust(cells, e.lines, e.perfectClear, nowSec, hold);
          if (e.combo >= 3) this.comboDust(e.rows, e.combo, nowSec + hold);
          if (live?.jelly) frameUniforms.softClear.value.set(cellToWorld(0, Math.min(...e.rows)).y, nowSec + hold, Math.min(1, 0.45 + e.lines * 0.15), 0);
          // The stack's tone moves on with every clear, further for a bigger one; the change leaves
          // the cleared rows as they break up and ripples through the blocks left standing.
          const tone = frameUniforms.stackTone.value;
          const midRow = e.rows.reduce((sum, r) => sum + r, 0) / Math.max(1, e.rows.length);
          tone.set(cellToWorld(0, midRow).y, nowSec + hold, tone.w, tone.w + toneStep(e.lines));
          const info: ClearInfo = { rows: e.rows, cells, lines: e.lines, intensity, spin: e.spin !== 'none', perfectClear: e.perfectClear, combo: e.combo, backToBack: e.backToBack, time: nowSec + hold };
          const effect = registries.lineClearEffects.get(this.lineClearEffect.effect) ?? registries.lineClearEffects.get('prismBurst');
          try {
            effect?.trigger(this.effectContext(), info, this.lineClearEffect.params);
          } catch (err) {
            console.warn('[fx] line-clear effect failed', err);
          }
          frameUniforms.clearPulse.value = Math.min(1.6, frameUniforms.clearPulse.value + intensity * 0.8 * frameUniforms.flashLimit.value);
          this.camera.addTrauma(0.12 + intensity * 0.3);
          if (e.lines >= 4 || e.perfectClear || e.spin !== 'none') this.camera.addPush(0.5 + intensity * 0.4);
          // In a mode that is all perfect clears it would be one ring after another.
          if (e.perfectClear && !engine?.mods?.has('perfectClear')) this.shockwave(this.hex(this.palette.highlight), 30, nowSec, 1);
          this.onStageEvent?.({ kind: 'clear', lines: e.lines, intensity, spin: e.spin !== 'none', perfectClear: e.perfectClear, combo: e.combo, backToBack: e.backToBack });
          break;
        }
        case 'levelUp':
          this.onStageEvent?.({ kind: 'levelUp', level: e.level });
          break;
        case 'boardReset':
          if (engine) this.dissolveStack(engine, nowSec);
          break;
        case 'goal':
          if (engine) this.winLight(engine, nowSec);
          break;
        case 'gameOver':
          // The stack itself collapses (block material); dust rises where the blocks hit the floor.
          if (engine) this.collapseDust(engine, nowSec);
          this.onStageEvent?.({ kind: 'gameOver' });
          break;
        default:
          break;
      }
    }
  }

  /** What only modes with modifiers do to the blocks. */
  private special(events: readonly GameEvent[], engine: Engine | null, now: number): void {
    if (!engine?.mods) return;
    for (const e of events) {
      switch (e.type) {
        case 'explosion':
          this.explosion(e, now);
          break;
        case 'cellsRemoved':
          if (e.cause === 'ability') {
            // Row by row, like a clear that runs up the well.
            const low = Math.min(...e.cells.map((c) => c.y));
            for (const c of e.cells) this.ghost(c.x, c.y, this.cellColor(c.cell), now + (c.y - low) * 0.022, 0.12, (c.y - low) * 0.022);
            this.clearDust(e.cells.map((c) => ({ x: c.x, y: c.y, color: this.cellColor(c.cell) })), e.cells.length > 20 ? 4 : 1, false, now, 0.14);
            if (e.cells.length > 20) this.onStageEvent?.({ kind: 'clear', lines: 4, intensity: 1.2, spin: false, perfectClear: false, combo: 0, backToBack: false });
          } else {
            for (const c of e.cells) {
              const color = this.cellColor(c.cell);
              this.ghost(c.x, c.y, color, now, 0.05, 0, 0.1);
              if (e.cause === 'crumble') {
                const p = cellToWorld(c.x, c.y);
                this.puff(p.x, p.y, 0.5, 12, [color[0] * 1.4 + 0.12, color[1] * 1.4 + 0.12, color[2] * 1.4 + 0.12], now, { speed: 2.4, size: 0.14, up: 0.1, life: 0.6 });
              }
            }
          }
          break;
        case 'infect':
          for (const c of e.cells) {
            const p = cellToWorld(c.x, c.y);
            this.puff(p.x, p.y, 0.6, e.spread ? 5 : 12, ACID, now, { speed: 1.4, size: 0.13, up: 0.3, life: 0.5 });
          }
          break;
        case 'ability':
          if (e.id === 'gravity' && e.state === 'used') this.motes(ABILITIES.gravity.ms, now);
          break;
        case 'garbage':
          this.floorDust(e.blocked ? AQUA : [0.7, 0.75, 1], e.blocked ? 7 : 3, now);
          this.camera.addEventTrauma(0.1 + e.rows * 0.05);
          break;
        case 'rowShift': {
          this.camera.addEventTrauma(Math.min(0.75, 0.35 + e.shifts.length * 0.08));
          const wall = wellBox().width / 2;
          for (const { y, dx } of e.shifts) this.puff(Math.sign(dx) * (wall - 0.3), cellToWorld(0, y).y, 0.5, 7, [0.8, 0.8, 0.9], now, { speed: 2.6, size: 0.16, up: 0.3, life: 0.6 });
          break;
        }
        case 'orientation': {
          if (e.kind !== 'flip' || e.rows === 0) break;
          // The stack hits the other side: dust along the floor, and it is felt.
          const heavy = Math.min(1, engine.board.stackHeight() / 8);
          this.later.push({
            at: now + freeFallSeconds(e.rows),
            act: (at) => {
              this.floorDust([0.75, 0.8, 1], 6, at);
              this.camera.addEventTrauma(0.3 * heavy);
            },
          });
          break;
        }
        case 'mutate': {
          for (const c of engine.activeCells()) {
            const p = cellToWorld(c.x, c.y);
            this.puff(p.x, p.y, 0.6, 5, [1.5, 1.3, 2], now, { speed: 2.2, size: 0.13, up: 0.4, life: 0.35 });
          }
          break;
        }
        case 'bonus':
          if (e.id === 'purified') this.floorDust(AQUA, 9, now, 5);
          if (e.id === 'purified' || e.id === 'puzzle' || e.id === 'round') frameUniforms.clearPulse.value = Math.min(1.6, frameUniforms.clearPulse.value + 0.6 * frameUniforms.flashLimit.value);
          break;
        default:
          break;
      }
    }
  }

  /**
   * A bomb: its blocks turn white, one bomb after the other, and break up; the dust flies away from
   * where the bomb was, with embers in it, and a push runs through the blocks that stay.
   */
  private explosion(e: Extract<GameEvent, { type: 'explosion' }>, now: number): void {
    const wait = blastDelay(e.order);
    const at = cellToWorld(e.x, e.y);
    const k = this.settings.intensity;
    const calm = this.settings.reducedMotion;
    emitBlast(at.x, at.y, now + wait + 0.02, e.kind === 'big' ? 1 : 0.75);
    this.camera.addEventTrauma(e.kind === 'big' ? 0.6 : 0.4);
    frameUniforms.clearPulse.value = Math.min(1.6, frameUniforms.clearPulse.value + 0.35 * frameUniforms.flashLimit.value);
    const perCell = this.bursts.budget((calm ? 5 : 20) * k);
    const cells: readonly GoneCell[] = e.cells;
    for (const c of cells) {
      const color = this.cellColor(c.cell);
      this.ghost(c.x, c.y, color, now + wait, BLAST_HOLD, wait);
      const p = cellToWorld(c.x, c.y);
      const dx = p.x - at.x;
      const dy = p.y - at.y;
      const far = Math.max(0.6, Math.hypot(dx, dy));
      for (let i = 0; i < perCell; i++) {
        const ember = Math.random() < 0.45;
        const gain = 0.7 + Math.random() * 0.9;
        const col: Rgb = ember ? EMBER : [color[0] * 2 + 0.3, color[1] * 2 + 0.3, color[2] * 2 + 0.3];
        const speed = (calm ? 1 : 3) + Math.random() * (calm ? 1 : 7);
        this.bursts.emit(
          {
            x: p.x + (Math.random() - 0.5) * 0.9,
            y: p.y + (Math.random() - 0.5) * 0.9,
            z: 0.5 + Math.random() * 0.4,
            vx: (dx / far) * speed + (Math.random() - 0.5) * 3,
            vy: (dy / far) * speed + (Math.random() - 0.3) * 3,
            vz: Math.random() * 3,
            r: col[0] * gain,
            g: col[1] * gain,
            b: col[2] * gain,
            size: ember ? 0.06 + Math.random() * 0.08 : 0.08 + Math.random() * 0.14,
            life: (ember ? 0.55 : 0.35) + Math.random() * 0.6,
            delay: wait + BLAST_HOLD * 0.7 + Math.random() * 0.04,
            gravity: ember ? -7 : -2.5,
            drag: ember ? 1.4 : 2.6,
            shape: 'soft',
            swirl: 0.5,
          },
          now,
        );
      }
    }
  }

  /** Dust along the floor of the well. */
  private floorDust(color: Rgb, perColumn: number, now: number, up = 1): void {
    const { cols } = getWell();
    for (let x = 0; x < cols; x++) {
      const p = cellToWorld(x, 0);
      this.puff(p.x, p.y - 0.45, 0.5, perColumn, [color[0], color[1], color[2]], now, { speed: 1.8, size: 0.16, up, life: 0.7 });
    }
  }

  /**
   * A row of clears without a miss: from the third on the dust no longer just drifts, it climbs in
   * strands beside the cleared rows, more of it and higher with every further clear.
   */
  private comboDust(rows: readonly number[], combo: number, now: number): void {
    const k = this.settings.intensity;
    if (k <= 0.01 || rows.length === 0) return;
    const calm = this.settings.reducedMotion;
    const level = Math.min(1, (combo - 2) / 8);
    const hi = this.hex(this.palette.highlight);
    const accent = this.hex(this.palette.accent);
    const wall = wellBox().width / 2;
    const y = cellToWorld(0, Math.max(...rows)).y;
    const n = this.bursts.budget((calm ? 8 : 16 + 44 * level) * k);
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const own = Math.random() < 0.5 ? hi : accent;
        const gain = 1.4 + level * 1.4;
        this.bursts.emit(
          {
            x: side * (wall - 0.4 + Math.sin(t * 9) * 0.3),
            y: y - 0.4 + Math.random() * 0.6,
            z: 0.6,
            vx: Math.sin(t * 9 + side) * 0.7,
            vy: (calm ? 1 : 3) + (4 + 9 * level) * t,
            vz: 0,
            r: (own[0] * 0.8 + 0.25) * gain,
            g: (own[1] * 0.8 + 0.25) * gain,
            b: (own[2] * 0.8 + 0.25) * gain,
            size: 0.07 + Math.random() * 0.08,
            life: 0.55 + Math.random() * 0.5 + level * 0.4,
            delay: t * 0.22,
            gravity: 0.6,
            drag: 1.3,
            shape: 'soft',
            swirl: 0.8,
          },
          now,
        );
      }
    }
  }

  /** The whole stack bursts into light (Zen board reset, game over). */
  private dissolveStack(engine: Engine, now: number): void {
    const b = engine.board;
    for (let y = 0; y < Math.min(b.height, b.visibleRows + 2); y++) {
      for (let x = 0; x < b.width; x++) {
        const cell = b.get(x, y);
        if (cell === 0) continue;
        const color = this.cellColor(cell);
        this.ghost(x, y, color, now + y * 0.02, 0.07);
        const p = cellToWorld(x, y);
        this.puff(p.x, p.y, 0.4, 2, color.map((c) => c * 1.6) as [number, number, number], now + y * 0.02, { speed: 3, size: 0.3, up: 0.5, life: 1.1, shape: 'star' });
      }
    }
  }

  /**
   * A game is won: from the bottom up, row by row, the stack turns white like a clear and goes up as
   * dust, slowly at first, faster and faster. The world answers as to a great clear.
   */
  private winLight(engine: Engine, now: number): void {
    const b = engine.board;
    const calm = this.settings.reducedMotion;
    const hi = this.hex(this.palette.highlight);
    const height = b.stackHeight();
    const cells = Math.max(1, b.cells.reduce((sum, c) => sum + (c === 0 ? 0 : 1), 0));
    const perCell = this.bursts.budget(Math.min(28, 3600 / cells) * (calm ? 0.3 : 1) * this.settings.intensity);
    for (let y = 0; y < height; y++) {
      const wait = winDelay(y, height);
      for (let x = 0; x < b.width; x++) {
        const cell = b.get(x, y);
        if (cell === 0) continue;
        const color = this.cellColor(cell);
        this.ghost(x, y, color, now + wait, 0.13);
        const p = cellToWorld(x, y);
        for (let i = 0; i < perCell; i++) {
          const white = Math.random() < 0.35;
          const gain = 1.4 + Math.random() * 1.8;
          const tint = (k: 0 | 1 | 2): number => (white ? 1 : color[k] * 1.3 + hi[k] * 0.6) * gain;
          this.bursts.emit(
            {
              x: p.x + (Math.random() - 0.5) * 0.95,
              y: p.y + (Math.random() - 0.5) * 0.9,
              z: 0.55 + Math.random() * 0.4,
              vx: (Math.random() - 0.5) * 1.6,
              vy: (calm ? 0.8 : 1.2) + Math.random() * Math.random() * (calm ? 1.5 : 7),
              vz: Math.random() * 0.8,
              r: tint(0),
              g: tint(1),
              b: tint(2),
              size: 0.07 + Math.random() * (Math.random() < 0.1 ? 0.2 : 0.1),
              life: 0.7 + Math.random() * 1.1,
              delay: wait + 0.12 + Math.random() * 0.1,
              gravity: calm ? 0.6 : 3.4,
              drag: 1.2,
              shape: 'soft',
              swirl: calm ? 0.1 : 0.6,
            },
            now,
          );
        }
      }
    }
    frameUniforms.clearPulse.value = Math.min(1.6, frameUniforms.clearPulse.value + 0.9 * frameUniforms.flashLimit.value);
    this.onStageEvent?.({ kind: 'clear', lines: 4, intensity: 1.4, spin: false, perfectClear: false, combo: 0, backToBack: false });
  }

  /** While pieces climb, motes drift up through the well: they show which way things fall. */
  private motes(ms: number, now: number): void {
    const { width, height } = wellBox();
    const n = this.bursts.budget((this.settings.reducedMotion ? 24 : 90) * this.settings.intensity);
    for (let i = 0; i < n; i++) {
      const life = 0.9 + Math.random() * 0.9;
      this.bursts.emit(
        { x: (Math.random() - 0.5) * width, y: -height / 2 + Math.random() * height * 0.7, z: 0.2 + Math.random() * 0.8, vx: (Math.random() - 0.5) * 0.3, vy: 3 + Math.random() * 4, vz: 0, r: 0.5, g: 1.5, b: 1.4, size: 0.05 + Math.random() * 0.07, life, delay: Math.random() * Math.max(0, ms / 1000 - life), gravity: -1, drag: 0.3, shape: 'soft', swirl: 0.3 },
        now,
      );
    }
  }

  /** Dust kicked up along the well floor as the collapsing stack lands, column by column. */
  private collapseDust(engine: Engine, now: number): void {
    const b = engine.board;
    for (let x = 0; x < b.width; x++) {
      let height = 0;
      for (let y = 0; y < Math.min(b.height, b.visibleRows + 2); y++) if (b.get(x, y) !== 0) height = y + 1;
      if (height === 0) continue;
      const p = cellToWorld(x, 0);
      const land = now + 0.25 + Math.min(0.9, Math.sqrt(height) * 0.12);
      const color = this.cellColor(b.get(x, 0) || 8).map((c) => c * 0.5 + 0.25) as [number, number, number];
      this.puff(p.x, p.y - 0.4, 0.3, Math.min(6, 2 + Math.floor(height / 4)), color, land, { speed: 2.2, size: 0.45, up: 0.6, life: 1.4, shape: 'soft' });
    }
  }

  /** Warp streaks rushing past the camera while one world gives way to the next. */
  /** The incoming world's themed entrance (registered transition effect, warp by default). */
  stageTransition(palette: StagePalette, transition: { effect: string; params: Readonly<Record<string, unknown>> }, duration: number): void {
    const now = frameUniforms.time.value;
    const effect = registries.transitions.get(transition.effect) ?? registries.transitions.get('warp');
    effect?.play({ bursts: this.bursts, palette, duration, time: now, intensityScale: this.settings.intensity, reducedMotion: this.settings.reducedMotion }, transition.params);
    // Themed entrances carry the moment themselves; the generic warp keeps its accent shockwave.
    if (!effect || effect.id === 'warp') this.shockwave(this.hex(palette.accent), 50, now + 0.3, 1.6);
    frameUniforms.clearPulse.value = Math.min(1.6, frameUniforms.clearPulse.value + 0.6 * frameUniforms.flashLimit.value);
    this.bursts.flush();
  }

  dispose(): void {
    (this.ghosts.material as MeshBasicNodeMaterial).dispose();
    this.beams.dispose();
  }
}
