import { AdditiveBlending, Color, InstancedInterleavedBuffer, InstancedMesh, MeshBasicNodeMaterial, type BufferGeometry } from 'three/webgpu';
import { clamp, exp, float, instancedBufferAttribute, max, mrt, positionGeometry, smoothstep, vec4 } from 'three/tsl';
import type { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { PIECE_TYPES, pieceTypeFromCell } from '../../game/pieces/pieces';
import { registries } from '../../sdk/registry';
import type { ClearInfo, EffectContext, StageGameEvent, StagePalette } from '../../sdk/types';
import type { PiecePalette } from '../../config/palette';
import type { BurstSystem } from '../particles/BurstSystem';
import type { CameraRig } from '../camera/CameraRig';
import { BOARD_H, BOARD_W, cellToWorld } from '../board/BoardView';
import { frameUniforms } from '../shaders/uniforms';
import { ClearBeams } from './ClearBeams';

const GHOST_CAP = 160;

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
  /** Beams, flares and pillars of light for line clears. */
  readonly beams = new ClearBeams();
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
    const age = frameUniforms.time.sub(a0.w);
    const k = clamp(age.div(max(a1.w, 0.01)), 0, 1);
    const alive = smoothstep(0, 0.001, age).mul(float(1).sub(smoothstep(0.98, 1, k)));
    // Flash bright in the piece colour (only a hint of white), then shrink away glowing. A flash to
    // white (colour x3.7 + 1.5) washed a QUAD's rows out to pastels and bloomed into a white halo
    // over the board; the blocks should read as lit, saturated cubes at the clear.
    const scale = float(1).sub(k.pow(1.6)).mul(alive).add(k.mul(0.15).mul(alive));
    const flash = exp(k.mul(-7)).mul(1.1);
    const color = a1.xyz.mul(float(1.1).add(flash)).add(flash.mul(0.1)).mul(alive).mul(float(1).sub(k.mul(0.6)));
    const material = new MeshBasicNodeMaterial();
    material.positionNode = positionGeometry.mul(scale).add(a0.xyz);
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.35), 1) });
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

  private ghost(x: number, y: number, color: [number, number, number], now: number, duration: number): void {
    const i = this.ghostCursor;
    this.ghostCursor = (this.ghostCursor + 1) % GHOST_CAP;
    const p = cellToWorld(x, y);
    const o = i * GHOST_STRIDE;
    this.ghostData.set([p.x, p.y, p.z, now, color[0], color[1], color[2], duration], o);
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
  private shockwave(color: [number, number, number], size: number, now: number, life = 0.9, y = 0, delay = 0): void {
    if (this.settings.screenEffects <= 0.01) return;
    const k = this.settings.screenEffects;
    this.bursts.emit({ x: 0, y, z: 1.5, vx: 0, vy: 0, vz: 0, r: color[0] * 1.6 * k, g: color[1] * 1.6 * k, b: color[2] * 1.6 * k, size, life, delay, drag: 1, shape: 'ring' }, now);
  }

  /**
   * The light show of a clear, growing with its size. Every clear: a beam shoots out along each
   * cleared row past the walls of the well, with a flare where it leaves, and a ripple of light
   * runs through the blocks left standing. Two lines add a ring, three add fountains of sparks from
   * the row ends, a QUAD or a perfect clear raises two pillars of light beside the well, a second
   * wider ring and a rain of stars. Spins wind a spiral of sparks, combos send sparks climbing the
   * rails (higher with each step) and a back-to-back crowns the well with a gold flare. Reduced
   * motion keeps the light and drops the flying sparks.
   */
  private spectacle(info: ClearInfo, now: number): void {
    const k = Math.min(1.5, this.settings.intensity);
    if (k <= 0.01 || info.rows.length === 0) return;
    const calm = this.settings.reducedMotion;
    const lines = Math.max(1, info.lines);
    const big = lines >= 4 || info.perfectClear;
    const hi = this.hex(this.palette.highlight);
    const acc = this.hex(this.palette.accent);
    const gain = (0.5 + Math.min(1.6, info.intensity) * 0.45) * Math.min(1.2, k);
    const rows = [...info.rows].sort((a, b) => a - b);
    const midRow = rows.reduce((sum, r) => sum + r, 0) / rows.length;
    const midY = cellToWorld(0, midRow).y;
    const edge = BOARD_W / 2;
    const emit = (p: Parameters<BurstSystem['emit']>[0]): void => this.bursts.emit(p, now);

    rows.forEach((row, i) => {
      // The row's own colour (the average of its blocks), lifted towards the world's highlight.
      const tint: [number, number, number] = [0, 0, 0];
      let n = 0;
      for (const c of info.cells) {
        if (c.y !== row) continue;
        tint[0] += c.color[0];
        tint[1] += c.color[1];
        tint[2] += c.color[2];
        n++;
      }
      const m = (j: 0 | 1 | 2): number => ((n > 0 ? tint[j] / n : acc[j]) * 0.6 + hi[j] * 0.4) * (0.85 + gain);
      const y = cellToWorld(0, row).y;
      const delay = i * 0.032;
      this.beams.emit({ x: 0, y, z: 0.62, r: m(0), g: m(1), b: m(2), width: BOARD_W + 5 + lines * 3.4, height: 1.2 + lines * 0.2, duration: 0.36 + lines * 0.07, kind: 'row', delay }, now);
      for (const side of [-1, 1]) {
        this.beams.emit({ x: side * (edge + 0.2), y, z: 0.7, r: hi[0] * (0.7 + gain * 0.6), g: hi[1] * (0.7 + gain * 0.6), b: hi[2] * (0.7 + gain * 0.6), width: 2.4 + lines * 0.8, height: 2.4 + lines * 0.8, duration: 0.3 + lines * 0.05, kind: 'flare', delay: delay + 0.06 }, now);
      }
      if (lines >= 3 && !calm) {
        // Fountains from both ends of the row, arcing out over the walls.
        const count = this.bursts.budget((5 + lines * 2) * k);
        for (const side of [-1, 1]) {
          for (let j = 0; j < count; j++) {
            const sp = 5 + Math.random() * 9;
            emit({ x: side * (edge + 0.1), y: y + (Math.random() - 0.5) * 0.6, z: 0.5, vx: side * sp, vy: 2 + Math.random() * 7, vz: (Math.random() - 0.3) * 3, r: m(0) * 1.6, g: m(1) * 1.6, b: m(2) * 1.6, size: 0.12 + Math.random() * 0.16, life: 0.5 + Math.random() * 0.6, delay: delay + 0.05 + Math.random() * 0.06, gravity: -15, drag: 1.1, shape: 'spark', swirl: 0.2 });
          }
        }
      }
    });

    if (lines >= 2) this.shockwave([acc[0] * gain * 0.7, acc[1] * gain * 0.7, acc[2] * gain * 0.7], 6 + lines * 3.4, now, 0.5 + lines * 0.06, midY, 0.02);
    if (big) {
      const p: [number, number, number] = [(acc[0] + hi[0]) * 0.5 * (1 + gain), (acc[1] + hi[1]) * 0.5 * (1 + gain), (acc[2] + hi[2]) * 0.5 * (1 + gain)];
      for (const side of [-1, 1]) this.beams.emit({ x: side * (edge + 0.5), y: 2.5, z: 0.4, r: p[0], g: p[1], b: p[2], width: 1.5, height: BOARD_H + 7, duration: 0.95, kind: 'pillar', delay: 0.05 }, now);
      this.shockwave([hi[0] * gain * 0.6, hi[1] * gain * 0.6, hi[2] * gain * 0.6], 24, now, 0.9, midY, 0.14);
      if (!calm) {
        // A rain of stars thrown up from the cleared rows, falling back across the well.
        const count = this.bursts.budget(70 * k);
        for (let j = 0; j < count; j++) {
          const x = (Math.random() - 0.5) * BOARD_W;
          const c = Math.random() < 0.5 ? hi : acc;
          emit({ x, y: midY + (Math.random() - 0.5) * lines, z: 0.6, vx: x * 0.7 + (Math.random() - 0.5) * 4, vy: 7 + Math.random() * 10, vz: (Math.random() - 0.4) * 4, r: c[0] * 2.2, g: c[1] * 2.2, b: c[2] * 2.2, size: 0.14 + Math.random() * 0.2, life: 1 + Math.random() * 0.9, delay: 0.04 + Math.random() * 0.14, gravity: -11, drag: 0.7, shape: 'star', swirl: 0.5 });
        }
      }
    }
    if (info.spin && !calm) {
      // A spiral winding out of the middle of the cleared rows.
      const count = this.bursts.budget(30 * k);
      for (let j = 0; j < count; j++) {
        const a = (j / Math.max(1, count)) * Math.PI * 4;
        const sp = 3 + (j / Math.max(1, count)) * 6;
        emit({ x: Math.cos(a) * 0.4, y: midY + Math.sin(a) * 0.4, z: 0.7, vx: Math.cos(a + 1.1) * sp, vy: Math.sin(a + 1.1) * sp, vz: 0.5, r: hi[0] * 2.2, g: hi[1] * 2.2, b: hi[2] * 2.2, size: 0.16, life: 0.6 + (j / Math.max(1, count)) * 0.4, delay: j * 0.006, drag: 1.6, shape: 'spark', swirl: 1.6 });
      }
    }
    if (info.combo >= 2 && !calm) {
      // Sparks climbing both rails: the higher the combo, the higher they reach.
      const reach = Math.min(1, info.combo / 9) * BOARD_H;
      const count = this.bursts.budget(Math.min(36, 6 + info.combo * 3) * k);
      for (let j = 0; j < count; j++) {
        const side = j % 2 === 0 ? -1 : 1;
        emit({ x: side * (edge + 0.15), y: -BOARD_H / 2 + Math.random() * reach, z: 0.5, vx: side * (0.2 + Math.random() * 0.8), vy: 3 + Math.random() * 5, vz: 0, r: acc[0] * 2, g: acc[1] * 2, b: acc[2] * 2, size: 0.1 + Math.random() * 0.1, life: 0.5 + Math.random() * 0.5, delay: Math.random() * 0.25, drag: 1.4, shape: 'spark', swirl: 0.3 });
      }
    }
    if (info.backToBack) this.beams.emit({ x: 0, y: BOARD_H / 2 + 1.1, z: 0.6, r: 2.4 * gain, g: 1.7 * gain, b: 0.6 * gain, width: 9, height: 3.2, duration: 0.6, kind: 'flare', delay: 0.08 }, now);
    frameUniforms.clearRipple.value.set(midY, now, Math.min(1, 0.4 + lines * 0.15 + (info.perfectClear ? 0.3 : 0)) * Math.min(1, k), 0);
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
          const p = cellToWorld(e.x + 1, Math.min(e.y + 1, 20));
          this.puff(p.x, p.y, 0.6, 5, this.cellColor(PIECE_TYPES.indexOf(e.piece) + 1).map((c) => c * 1.5) as [number, number, number], nowSec, { speed: 1.2, size: 0.18, up: 0.2, life: 0.35, shape: 'star' });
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
          const n = this.bursts.budget(Math.min(40, 6 + e.rows * 2) * this.settings.intensity);
          for (const c of e.cells) {
            const p = cellToWorld(c.x, c.y);
            for (let i = 0; i < n / 4; i++) {
              const off = Math.random() * e.rows;
              this.bursts.emit({ x: p.x + (Math.random() - 0.5) * 0.7, y: p.y + off, z: 0.4, vx: 0, vy: 4 + Math.random() * 3, vz: 0, r: color[0] * 1.8, g: color[1] * 1.8, b: color[2] * 1.8, size: 0.16, life: 0.28 + Math.random() * 0.2, drag: 3, shape: 'spark' }, nowSec);
            }
          }
          const low = e.cells.reduce((m, c) => Math.min(m, c.y), 99);
          for (const c of e.cells.filter((cc) => cc.y === low)) {
            const p = cellToWorld(c.x, c.y);
            this.puff(p.x, p.y - 0.5, 0.5, 6, color.map((v) => v * 1.2) as [number, number, number], nowSec, { speed: 3, size: 0.25, up: 0.3 });
          }
          // A streak of light down each column the piece fell through, in its own colour: the
          // longer the drop, the longer and brighter the streak.
          if (e.rows >= 3 && this.settings.intensity > 0.01) {
            const k = Math.min(1.2, this.settings.intensity) * Math.min(1, 0.35 + e.rows / 16);
            const tops = new Map<number, number>();
            for (const c of e.cells) tops.set(c.x, Math.max(tops.get(c.x) ?? -99, c.y));
            for (const [x, y] of tops) {
              const p = cellToWorld(x, y);
              const height = Math.min(e.rows, BOARD_H / 2 - p.y);
              if (height <= 0.5) continue;
              this.beams.emit({ x: p.x, y: p.y + 0.5 + height / 2, z: 0.3, r: color[0] * 1.5 * k, g: color[1] * 1.5 * k, b: color[2] * 1.5 * k, width: 0.7, height, duration: 0.24, kind: 'pillar' }, nowSec);
            }
          }
          this.camera.addTrauma(Math.min(0.35, 0.08 + e.rows * 0.012));
          this.onStageEvent?.({ kind: 'hardDrop', rows: e.rows, column: columnOf(e.cells) });
          break;
        }
        case 'lock': {
          const low = e.cells.reduce((m, c) => Math.min(m, c.y), 99);
          for (const c of e.cells.filter((cc) => cc.y === low)) {
            const p = cellToWorld(c.x, c.y);
            this.puff(p.x, p.y - 0.5, 0.5, 2, [0.6, 0.65, 0.9], nowSec, { speed: 1.6, size: 0.2, up: 0.2, life: 0.45 });
          }
          this.onStageEvent?.({ kind: 'lock', column: columnOf(e.cells) });
          break;
        }
        case 'lineClear': {
          const intensity = Math.min(1.6, e.lines / 4 + (e.spin !== 'none' ? 0.35 : 0) + (e.backToBack ? 0.2 : 0) + (e.perfectClear ? 0.6 : 0) + Math.min(0.3, Math.max(0, e.combo) * 0.04));
          const cells = e.clearedCells.map((c) => ({ x: c.x, y: c.y, color: this.cellColor(c.cell) }));
          for (const c of cells) this.ghost(c.x, c.y, c.color, nowSec + Math.abs(c.x - 4.5) * 0.008, 0.32 + intensity * 0.12);
          const info: ClearInfo = { rows: e.rows, cells, lines: e.lines, intensity, spin: e.spin !== 'none', perfectClear: e.perfectClear, combo: e.combo, backToBack: e.backToBack, time: nowSec };
          const effect = registries.lineClearEffects.get(this.lineClearEffect.effect) ?? registries.lineClearEffects.get('prismBurst');
          try {
            effect?.trigger(this.effectContext(), info, this.lineClearEffect.params);
          } catch (err) {
            console.warn('[fx] line-clear effect failed', err);
          }
          this.spectacle(info, nowSec);
          frameUniforms.clearPulse.value = Math.min(1.6, frameUniforms.clearPulse.value + intensity * 0.8 * frameUniforms.flashLimit.value);
          this.camera.addTrauma(0.12 + intensity * 0.3);
          if (e.lines >= 4 || e.perfectClear || e.spin !== 'none') this.camera.addPush(0.5 + intensity * 0.4);
          if (e.perfectClear) this.shockwave(this.hex(this.palette.highlight), 30, nowSec, 1);
          this.onStageEvent?.({ kind: 'clear', lines: e.lines, intensity, spin: e.spin !== 'none', perfectClear: e.perfectClear, combo: e.combo, backToBack: e.backToBack });
          break;
        }
        case 'levelUp': {
          // A level up lights both rails from floor to top and sends one wide ring out from the well.
          if (this.settings.intensity > 0.01) {
            const acc = this.hex(this.palette.accent, Math.min(1.2, this.settings.intensity) * 1.3);
            for (const side of [-1, 1]) this.beams.emit({ x: side * (BOARD_W / 2 + 0.5), y: 1.5, z: 0.4, r: acc[0], g: acc[1], b: acc[2], width: 1.3, height: BOARD_H + 5, duration: 0.8, kind: 'pillar' }, nowSec);
            this.shockwave(this.hex(this.palette.highlight, 0.6), 22, nowSec, 0.9);
          }
          this.onStageEvent?.({ kind: 'levelUp', level: e.level });
          break;
        }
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
        this.ghost(x, y, color, now + y * 0.02, 0.6);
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
