import { AdditiveBlending, Color, InstancedInterleavedBuffer, InstancedMesh, MeshBasicNodeMaterial, type BufferGeometry } from 'three/webgpu';
import { clamp, exp, float, instancedBufferAttribute, mix, mrt, positionGeometry, step, vec3, vec4 } from 'three/tsl';
import type { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { PIECE_TYPES, pieceTypeFromCell } from '../../game/pieces/pieces';
import { registries } from '../../sdk/registry';
import type { ClearInfo, EffectContext, StageGameEvent, StagePalette } from '../../sdk/types';
import type { PiecePalette } from '../../config/palette';
import type { BurstSystem } from '../particles/BurstSystem';
import type { CameraRig } from '../camera/CameraRig';
import { BOARD_H, clearHold, cellToWorld } from '../board/BoardView';
import { emitLanding, frameUniforms } from '../shaders/uniforms';
import { DropBeams } from './DropBeams';

const GHOST_CAP = 160;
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
const GHOST_STRIDE = 8; // [x y z t0] [r g b dur]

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
    // A cleared block turns to solid white light and stands for `hold` seconds, then breaks up:
    // it takes its own colour back, shrinks a little and goes out while its dust takes over.
    // For its first frames it is a thin horizontal streak that swells into the block.
    const age = frameUniforms.time.sub(a0.w);
    const hold = a1.w;
    const k = clamp(age.sub(hold).div(GHOST_FADE), 0, 1);
    const alive = step(0, age).mul(step(age, hold.add(GHOST_FADE)));
    const onset = exp(age.mul(-42));
    const shrink = float(1).sub(k.mul(0.2));
    const scale = vec3(float(1).add(onset.mul(0.6)), float(1).sub(onset.mul(0.5)), 1).mul(shrink).mul(alive);
    const white = vec3(1.12, 1.12, 1.12).mul(mix(float(0.6), float(1), frameUniforms.flashLimit));
    const color = mix(white, a1.xyz.mul(1.2).add(0.45), k.mul(0.7)).mul(float(1).sub(k).pow(1.6)).mul(alive);
    const material = new MeshBasicNodeMaterial();
    material.positionNode = positionGeometry.mul(scale).add(a0.xyz);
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
    };
  }

  private cellColor(cell: number): [number, number, number] {
    const type = pieceTypeFromCell(cell);
    const hex = type && this.piecePalette ? this.piecePalette[type] : '#9aa0c0';
    this.tmp.set(hex).convertSRGBToLinear();
    return [this.tmp.r, this.tmp.g, this.tmp.b];
  }

  /** A cleared block: white light standing for `hold` seconds from `now`, then breaking up. */
  private ghost(x: number, y: number, color: readonly [number, number, number], now: number, hold: number): void {
    const i = this.ghostCursor;
    this.ghostCursor = (this.ghostCursor + 1) % GHOST_CAP;
    const p = cellToWorld(x, y);
    const o = i * GHOST_STRIDE;
    this.ghostData.set([p.x, p.y, p.z, now, color[0], color[1], color[2], hold], o);
    this.ghostBuffer.needsUpdate = true;
  }

  private puff(x: number, y: number, z: number, count: number, color: [number, number, number], now: number, opts: { speed?: number; size?: number; up?: number; life?: number; shape?: 'soft' | 'spark' | 'star' } = {}): void {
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
      const rows = [...new Set(cells.map((c) => c.y))];
      const count = this.bursts.budget((big ? 14 : 8) * k);
      for (const row of rows) {
        const y = cellToWorld(0, row).y;
        for (const side of [-1, 1]) {
          for (let i = 0; i < count; i++) {
            const g = 1.6 + Math.random();
            this.bursts.emit({ x: side * 5, y: y + (Math.random() - 0.5) * 0.9, z: 0.5, vx: side * (2 + Math.random() * 7), vy: (Math.random() - 0.3) * 3, vz: (Math.random() - 0.5) * 2, r: (0.5 + hi[0] * 0.5) * g, g: (0.5 + hi[1] * 0.5) * g, b: (0.5 + hi[2] * 0.5) * g, size: 0.05 + Math.random() * 0.08, life: 0.5 + Math.random() * 0.7, delay: hold + Math.random() * 0.08, gravity: -1, drag: 1.8, shape: 'soft', swirl: 0.4 }, now);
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
    let minX = 99;
    let maxX = -99;
    let low = 99;
    for (const c of cells) {
      minX = Math.min(minX, c.x);
      maxX = Math.max(maxX, c.x);
      low = Math.min(low, c.y);
    }
    const left = cellToWorld(minX, low);
    const right = cellToWorld(maxX, low);
    const foot = left.y - 0.5;
    const top = Math.min(BOARD_H / 2, left.y + rows + 2.5);
    if (top - foot < 1.5) return;
    const hi = this.hex(this.palette.highlight);
    const gain = (0.2 + 0.22 * Math.min(1, rows / 12)) * k;
    this.beams.emit({ x: (left.x + right.x) / 2, y: (foot + top) / 2, width: right.x - left.x + 1.25, height: top - foot, r: (color[0] * 0.8 + hi[0] * 0.2) * gain, g: (color[1] * 0.8 + hi[1] * 0.2) * gain, b: (color[2] * 0.8 + hi[2] * 0.2) * gain, duration: 0.22 }, now);
  }

  /**
   * A piece has come down: on blocks that hold light, the light of the landing starts in the
   * middle of the piece (it swells there and spills into the blocks around it; the block material
   * does the rest). Harder landings are brighter.
   */
  private landing(cells: readonly { x: number; y: number }[], rows: number, now: number): void {
    const k = Math.min(1, this.settings.intensity) * Math.min(1, this.landingLight);
    if (k <= 0.01 || cells.length === 0) return;
    let x = 0;
    let y = 0;
    for (const c of cells) {
      const p = cellToWorld(c.x, c.y);
      x += p.x;
      y += p.y;
    }
    emitLanding(x / cells.length, y / cells.length, now, landingStrength(rows) * k);
  }

  private hex(hex: string, scale = 1): [number, number, number] {
    this.tmp.set(hex).convertSRGBToLinear();
    return [this.tmp.r * scale, this.tmp.g * scale, this.tmp.b * scale];
  }

  handle(events: readonly GameEvent[], engine: Engine | null, nowSec: number): void {
    // The active piece's column (0 = left wall .. 10 = right wall), worked out once per frame.
    let pieceColumn: number | null = null;
    const column = (): number => (pieceColumn ??= engine ? columnOf(engine.activeCells()) : 5);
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
            const p = cellToWorld(e.x + 1, Math.min(e.y + 1, 20));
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
          this.onStageEvent?.({ kind: 'hardDrop', rows: e.rows, column: columnOf(e.cells) });
          break;
        }
        case 'lock': {
          if (this.landingLight > 0) {
            this.landing(e.cells, this.dropped, nowSec);
          } else {
            const low = e.cells.reduce((m, c) => Math.min(m, c.y), 99);
            for (const c of e.cells.filter((cc) => cc.y === low)) {
              const p = cellToWorld(c.x, c.y);
              this.puff(p.x, p.y - 0.5, 0.5, 2, [0.6, 0.65, 0.9], nowSec, { speed: 1.6, size: 0.2, up: 0.2, life: 0.45 });
            }
          }
          this.dropped = 0;
          this.onStageEvent?.({ kind: 'lock', column: columnOf(e.cells) });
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
          if (e.perfectClear) this.shockwave(this.hex(this.palette.highlight), 30, nowSec, 1);
          this.onStageEvent?.({ kind: 'clear', lines: e.lines, intensity, spin: e.spin !== 'none', perfectClear: e.perfectClear, combo: e.combo, backToBack: e.backToBack });
          break;
        }
        case 'levelUp':
          this.onStageEvent?.({ kind: 'levelUp', level: e.level });
          break;
        case 'boardReset':
          if (engine) this.dissolveStack(engine, nowSec);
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
    if (engine) {
      const danger = engine.board.stackHeight() >= 16;
      if (danger !== this.dangerActive) {
        this.dangerActive = danger;
        this.onStageEvent?.({ kind: 'danger', active: danger });
      }
    }
    this.bursts.flush();
  }

  /** The whole stack bursts into light (Zen board reset, game over). */
  private dissolveStack(engine: Engine, now: number): void {
    const b = engine.board;
    for (let y = 0; y < Math.min(b.height, 22); y++) {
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

  /** Dust kicked up along the well floor as the collapsing stack lands, column by column. */
  private collapseDust(engine: Engine, now: number): void {
    const b = engine.board;
    for (let x = 0; x < b.width; x++) {
      let height = 0;
      for (let y = 0; y < Math.min(b.height, 22); y++) if (b.get(x, y) !== 0) height = y + 1;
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
