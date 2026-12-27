import { GARBAGE_COLOR, type PiecePalette } from '../../config/palette';
import { blastDelay, FREE_FALL } from '../../config/timing';
import type { Engine } from '../../game/core/engine';
import type { ActivePiece, CellPos, GameEvent, GoneCell } from '../../game/core/types';
import { MARK } from '../../game/mods/config';
import { noFlags, type LiveFlags } from '../../game/mods/modifier';
import { REVERSED_WINDOW } from '../../game/mods/modifiers/pieces';
import { PIECE_TYPES, type PieceType } from '../../game/pieces/pieces';
import { shapeCells } from '../../game/pieces/shapes';
import { CellTimes } from '../../rendering/board/cellTimes';
import { Glide } from '../../rendering/board/glide';
import { MAX_ROWS, WellMotion, type Well } from '../../rendering/board/well';

/**
 * Draws a game small, on a canvas, for the menus: the same rules and the same events as in the big
 * well, in a picture that says at a glance what a mode does. It reads the engine and changes
 * nothing in it. The clock of everything that moves is the time of the game itself.
 */

type Rgb = readonly [number, number, number];

const NO_FLAGS = noFlags();
/** Seconds after a clear at which the rows above come down, and how long they take. */
const SETTLE = 0.2;
const FALL = 0.12;
/** Seconds a cleared block stands white, and then takes to go. */
const WHITE = 0.16;
const GONE = 0.12;
const MOST_DUST = 700;

const NIGHT = '6, 5, 18';
const HOT: Rgb = [255, 132, 48];
const ACID: Rgb = [150, 255, 96];
const ICE: Rgb = [120, 226, 255];

interface Ghost extends CellPos {
  readonly color: Rgb;
  /** When it turns white, for how long it stands, and how white it gets. */
  readonly at: number;
  readonly hold: number;
  readonly white: number;
}

interface Dust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly color: Rgb;
  readonly size: number;
  readonly at: number;
  readonly life: number;
}

interface Trail {
  readonly cells: readonly CellPos[];
  readonly rows: number;
  readonly color: Rgb;
  readonly at: number;
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const css = (c: Rgb, a = 1): string => `rgba(${c.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(',')},${a})`;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dim = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const WHITE_RGB: Rgb = [255, 255, 255];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const out = (k: number): number => 1 - (1 - k) ** 3;

export class WellPainter {
  private readonly times = new CellTimes();
  private well: Well = { cols: 10, rows: 20, mirrored: false };
  private readonly motion = new WellMotion(
    () => this.well,
    (to) => {
      this.well = { ...this.well, ...to };
    },
  );
  private readonly colors = new Map<number, Rgb>();
  private readonly sprites = new Map<string, HTMLCanvasElement>();
  private spriteSize = 0;
  private ghosts: Ghost[] = [];
  private dust: Dust[] = [];
  private trails: Trail[] = [];
  private readonly glide = new Glide();
  /** Where the falling piece seems to be, beside where it is. */
  private readonly lag = { piece: null as ActivePiece | null, x: 0, y: 0, dx: 0, dy: 0 };
  private clearedAt = -1000;
  private last = 0;

  constructor(
    palette: PiecePalette,
    private readonly accent: Rgb | string,
  ) {
    PIECE_TYPES.forEach((t, i) => this.colors.set(i + 1, rgb(palette[t])));
    this.colors.set(8, rgb(GARBAGE_COLOR));
  }

  /** A game that has been going on for a while: `events` is everything that happened in it. */
  open(engine: Engine, events: readonly GameEvent[]): void {
    const { board, mods } = engine;
    this.well = { cols: board.width, rows: board.visibleRows, mirrored: false };
    this.times.reset(board.width);
    this.ghosts = [];
    this.dust = [];
    this.trails = [];
    this.clearedAt = -1000;
    for (const e of events) this.times.handle(engine, e, e.tick / 1000, { settle: SETTLE, fall: FALL, blast: 0 });
    this.motion.reset(mods?.turned ?? false, mods?.mirrored ?? false, (mods?.live.turnMs ?? 0) > 0);
    this.last = engine.tick / 1000;
    this.lag.piece = null;
  }

  private colorOf(cell: number): Rgb {
    return this.colors.get(cell) ?? (this.colors.get(8) as Rgb);
  }

  handle(engine: Engine, events: readonly GameEvent[]): void {
    const now = engine.tick / 1000;
    const last = events.reduce((m, e) => (e.type === 'explosion' ? Math.max(m, blastDelay(e.order) + 0.09) : m), 0);
    for (const e of events) {
      this.times.handle(engine, e, now, { settle: SETTLE, fall: FALL, blast: last });
      switch (e.type) {
        case 'hardDrop':
          if (e.rows > 2) this.trails.push({ cells: e.cells, rows: e.rows, color: this.colorOf(PIECE_TYPES.indexOf(e.piece) + 1), at: now });
          break;
        case 'lineClear':
          this.clearedAt = now;
          this.go(e.clearedCells, now, WHITE, 1, 5);
          break;
        case 'explosion': {
          const at = now + blastDelay(e.order);
          this.go(e.cells, at, 0.09, 1, 4, HOT);
          break;
        }
        case 'cellsRemoved':
          this.go(e.cells, now, e.cause === 'ability' ? WHITE : 0.05, e.cause === 'ability' ? 1 : 0.15, e.cause === 'retry' ? 0 : 5);
          break;
        case 'infect':
          this.spray(e.cells, now, 3, ACID);
          break;
        case 'orientation':
          if (e.kind === 'turn') this.motion.turn(e.turned, now, false);
          else if (e.kind === 'mirror') this.motion.mirror(e.mirrored, now, false);
          else this.motion.snap(e.turned);
          break;
        default:
          break;
      }
    }
  }

  private go(cells: readonly GoneCell[], at: number, hold: number, white: number, dust: number, tint?: Rgb): void {
    for (const c of cells) this.ghosts.push({ x: c.x, y: c.y, color: this.colorOf(c.cell), at, hold, white });
    this.spray(cells, at + hold, dust, tint);
  }

  private spray(cells: readonly (CellPos & { readonly cell?: number })[], at: number, count: number, tint?: Rgb): void {
    for (const c of cells) {
      const color = tint ?? this.colorOf(c.cell ?? 8);
      for (let i = 0; i < count && this.dust.length < MOST_DUST; i++) {
        this.dust.push({
          x: c.x + Math.random(),
          y: c.y + Math.random(),
          vx: (Math.random() - 0.5) * 5 + (c.x - this.well.cols / 2) * 0.35,
          vy: (Math.random() - 0.3) * 5,
          color: Math.random() < 0.4 ? WHITE_RGB : mix(color, WHITE_RGB, 0.25),
          size: 0.05 + Math.random() * 0.09,
          at,
          life: 0.35 + Math.random() * 0.6,
        });
      }
    }
  }

  // ------------------------------------------------------------------ a frame

  /** Paints the game into a canvas of `width` by `height` device pixels, in the middle. */
  paint(ctx: CanvasRenderingContext2D, width: number, height: number, engine: Engine): void {
    const now = engine.tick / 1000;
    const dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    const { mods } = engine;
    const live = mods?.live ?? NO_FLAGS;
    const turning = live.turnMs > 0;
    this.motion.update(now, dt, mods?.turned ?? false, turning, mods?.angle ?? 0);
    const { cols, rows } = this.well;

    const size = Math.floor(Math.min((height * 0.97) / rows, (width * 0.94) / cols, height * 0.0655));
    if (size !== this.spriteSize) {
      this.sprites.clear();
      this.spriteSize = size;
    }
    // A well that turns stays in the picture with all of its corners.
    const [hw, hh] = [(cols * size) / 2 + size * 0.2, (rows * size) / 2 + size * 0.2];
    const [cos, sin] = [Math.abs(Math.cos(this.motion.z)), Math.abs(Math.sin(this.motion.z))];
    const corner = Math.hypot(hw, hh);
    const fit = turning ? Math.min(1, width / 2 / corner, height / 2 / corner) : Math.min(1, width / 2 / (cos * hw + sin * hh), height / 2 / (sin * hw + cos * hh));

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    if (mods?.has('reverseQueue')) this.queue(ctx, engine, size);
    ctx.rotate(-this.motion.z);
    ctx.scale(fit * Math.max(0.02, Math.cos(this.motion.y)), fit);

    this.plate(ctx, size);
    ctx.save();
    ctx.beginPath();
    ctx.rect((-cols * size) / 2, (-rows * size) / 2 - size * 3, cols * size, rows * size + size * 3);
    ctx.clip();
    this.stack(ctx, engine, live, size, now);
    for (const p of [engine.companion, engine.active]) if (p && !engine.isOver) this.piece(ctx, engine, p, live, size, now, dt);
    this.lights(ctx, engine, size, now);
    if (live.darkRadius > 0) this.night(ctx, engine, live.darkRadius, size, now);
    ctx.restore();
    this.motes(ctx, size, now, dt);
  }

  /** The left edge of a column and the upper edge of a row, from the middle of the well. */
  private at(x: number, y: number, size: number): readonly [number, number] {
    const { cols, rows, mirrored } = this.well;
    return [((mirrored ? cols - 1 - x : x) - cols / 2) * size, (rows / 2 - 1 - y) * size];
  }

  private plate(ctx: CanvasRenderingContext2D, size: number): void {
    const { cols, rows } = this.well;
    const [w, h] = [cols * size, rows * size];
    ctx.fillStyle = `rgba(${NIGHT}, 0.8)`;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = 'rgba(238, 240, 255, 0.055)';
    ctx.lineWidth = Math.max(1, size * 0.03);
    ctx.beginPath();
    for (let x = 1; x < cols; x++) {
      ctx.moveTo(-w / 2 + x * size, -h / 2);
      ctx.lineTo(-w / 2 + x * size, h / 2);
    }
    for (let y = 1; y < rows; y++) {
      ctx.moveTo(-w / 2, -h / 2 + y * size);
      ctx.lineTo(w / 2, -h / 2 + y * size);
    }
    ctx.stroke();
    // Two walls and a floor, open at the top.
    const t = Math.max(2, size * 0.14);
    ctx.fillStyle = typeof this.accent === 'string' ? this.accent : css(this.accent);
    ctx.fillRect(-w / 2 - t, -h / 2, t, h + t);
    ctx.fillRect(w / 2, -h / 2, t, h + t);
    ctx.fillRect(-w / 2, h / 2, w, t);
  }

  /** A block as it looks at rest or full of light, drawn once and used many times. */
  private sprite(color: Rgb, lit: boolean, round: boolean): HTMLCanvasElement {
    const size = this.spriteSize;
    const key = `${color.join()}${lit}${round}`;
    let canvas = this.sprites.get(key);
    if (canvas) return canvas;
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.max(1, size);
    this.sprites.set(key, canvas);
    const g = canvas.getContext('2d');
    if (!g) return canvas;
    const gap = size * 0.035;
    const r = size * (round ? 0.34 : 0.16);
    const shape = (inset: number): void => {
      g.beginPath();
      g.roundRect(inset, inset, size - inset * 2, size - inset * 2, Math.max(0, r - inset * 0.6));
    };
    const body = g.createLinearGradient(0, 0, 0, size);
    body.addColorStop(0, css(lit ? mix(color, WHITE_RGB, 0.3) : dim(color, 0.62)));
    body.addColorStop(1, css(dim(color, lit ? 0.86 : 0.3)));
    shape(gap);
    g.fillStyle = body;
    g.fill();
    const heart = g.createRadialGradient(size / 2, size * 0.6, 0, size / 2, size * 0.6, size * 0.52);
    heart.addColorStop(0, css(lit ? mix(color, WHITE_RGB, 0.55) : color, lit ? 0.9 : 0.5));
    heart.addColorStop(1, css(color, 0));
    g.fillStyle = heart;
    g.fill();
    const rim = g.createLinearGradient(0, 0, 0, size);
    rim.addColorStop(0, css(mix(color, WHITE_RGB, lit ? 0.85 : 0.42)));
    rim.addColorStop(1, css(lit ? mix(color, WHITE_RGB, 0.35) : dim(color, 0.8)));
    g.strokeStyle = rim;
    g.lineWidth = Math.max(1, size * 0.075);
    shape(gap + g.lineWidth / 2);
    g.stroke();
    if (round) {
      // Something wet catches the light.
      g.fillStyle = 'rgba(255, 255, 255, 0.5)';
      g.beginPath();
      g.ellipse(size * 0.36, size * 0.27, size * 0.13, size * 0.07, -0.5, 0, Math.PI * 2);
      g.fill();
    }
    return canvas;
  }

  /** One block, `light` full of light, squashed by `squash` (jelly). */
  private block(ctx: CanvasRenderingContext2D, px: number, py: number, color: Rgb, light: number, alpha: number, round: boolean, squash = 0): void {
    if (alpha <= 0.01) return;
    const size = this.spriteSize;
    const [w, h] = [size * (1 + squash * 0.6), size * (1 - squash)];
    const [x, y] = [px - (w - size) / 2, py + (size - h)];
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.sprite(color, false, round), x, y, w, h);
    if (light > 0.01) {
      ctx.globalAlpha = alpha * Math.min(1, light);
      ctx.drawImage(this.sprite(color, true, round), x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  /** What is special about a block, as a sign on its face. */
  private mark(ctx: CanvasRenderingContext2D, px: number, py: number, id: number, now: number, alpha = 1): void {
    if (id === MARK.none || alpha <= 0.01) return;
    const s = this.spriteSize;
    const [cx, cy] = [px + s / 2, py + s / 2];
    const beat = 0.75 + 0.25 * Math.sin(now * 7 + cx * 0.05);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.lineWidth = s * 0.1;
    ctx.lineCap = 'round';
    if (id === MARK.infected) {
      ctx.fillStyle = css(ACID, 0.5 * beat);
      ctx.fillRect(-s * 0.44, -s * 0.44, s * 0.88, s * 0.88);
      ctx.fillStyle = css(mix(ACID, WHITE_RGB, 0.2));
      for (const [x, y, r] of [[-0.14, 0.12, 0.19], [0.17, 0.04, 0.14], [0, -0.2, 0.1]] as const) {
        ctx.beginPath();
        ctx.arc(x * s, y * s + Math.sin(now * 3 + x * 9) * s * 0.03, r * s, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === MARK.clock) {
      ctx.fillStyle = css(dim(ICE, 0.25), 0.85);
      ctx.fillRect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.84);
      ctx.strokeStyle = css(ICE, beat);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.27, 0, Math.PI * 2);
      ctx.moveTo(0, -s * 0.13);
      ctx.lineTo(0, 0);
      ctx.lineTo(s * 0.11, s * 0.05);
      ctx.stroke();
    } else if (id === MARK.cracked) {
      ctx.strokeStyle = `rgba(${NIGHT}, 0.95)`;
      ctx.lineWidth = s * 0.075;
      ctx.beginPath();
      ctx.moveTo(-s * 0.16, -s * 0.46);
      ctx.lineTo(s * 0.06, -s * 0.12);
      ctx.lineTo(-s * 0.14, s * 0.1);
      ctx.lineTo(s * 0.12, s * 0.46);
      ctx.moveTo(s * 0.06, -s * 0.12);
      ctx.lineTo(s * 0.46, -s * 0.2);
      ctx.moveTo(-s * 0.14, s * 0.1);
      ctx.lineTo(-s * 0.46, s * 0.2);
      ctx.stroke();
    } else {
      // Bombs glow like coals, each with the shape of its blast.
      ctx.fillStyle = css(mix(HOT, [150, 24, 0], 1 - beat), 0.95);
      ctx.fillRect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.84);
      ctx.strokeStyle = css(mix(HOT, WHITE_RGB, 0.75));
      ctx.beginPath();
      if (id === MARK.bombCross) {
        ctx.moveTo(-s * 0.26, 0);
        ctx.lineTo(s * 0.26, 0);
        ctx.moveTo(0, -s * 0.26);
        ctx.lineTo(0, s * 0.26);
      } else if (id === MARK.bombSquare) ctx.rect(-s * 0.2, -s * 0.2, s * 0.4, s * 0.4);
      else ctx.arc(0, 0, s * (id === MARK.bombBig ? 0.12 : 0.22), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private stack(ctx: CanvasRenderingContext2D, engine: Engine, live: LiveFlags, size: number, now: number): void {
    const { board } = engine;
    const { times } = this;
    const { cols, mirrored } = this.well;
    const fade = live.fadeMs / 1000;
    const since = now - this.clearedAt;
    const glimpse = fade > 0 ? clamp(since / 0.1) * clamp((1.3 - since) / 0.7) : 0;
    const over = engine.isOver ? 0.45 : 1;
    for (let y = 0; y < Math.min(board.height, MAX_ROWS); y++) {
      for (let x = 0; x < cols; x++) {
        const cell = board.get(x, y);
        if (cell === 0) continue;
        const i = times.index(x, y);
        const t = now - (times.start[i] as number);
        const rows = times.rows[i] as number;
        let up = 0;
        if (rows !== 0) {
          if (times.free[i]) up = Math.max(0, rows - 0.5 * FREE_FALL * Math.max(0, t) ** 2);
          else if (rows > 0) up = rows * (1 - clamp(t / FALL) ** 2);
          else up = rows * (1 - out(clamp(t / 0.18)));
        }
        const side = -(times.shift[i] as number) * (1 - out(clamp(t / 0.24))) * (mirrored ? -1 : 1);
        const landed = now - (times.locked[i] as number);
        const light = landed < 0.1 ? clamp(landed / 0.1) : Math.exp(-(landed - 0.1) / 0.24);
        const alpha = fade > 0 ? Math.max(clamp((fade + 0.5 - landed) / 0.5), glimpse) : 1;
        const squash = live.jelly ? 0.3 * Math.exp(-6 * landed) * Math.cos(24 * landed) + 0.09 * Math.exp(-4 * since) * Math.sin(20 * since + x + y * 0.7) : 0;
        const [px, py] = this.at(x, y, size);
        this.block(ctx, px + side * size, py - up * size, this.colorOf(cell), light, alpha * over, live.jelly, squash);
        this.mark(ctx, px + side * size, py - up * size, board.markAt(x, y), now, alpha * over);
      }
    }
    // Blocks that are on their way out stand where they were.
    this.ghosts = this.ghosts.filter((g) => now < g.at + g.hold + GONE);
    for (const g of this.ghosts) {
      const [px, py] = this.at(g.x, g.y, size);
      if (now < g.at) {
        this.block(ctx, px, py, g.color, 0, 1, live.jelly);
        continue;
      }
      const k = clamp((now - g.at - g.hold) / GONE);
      ctx.globalAlpha = (1 - k) * g.white;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(px + size * 0.04, py + size * 0.04, size * 0.92, size * 0.92, size * (live.jelly ? 0.3 : 0.14));
      ctx.fill();
      ctx.globalAlpha = 1;
      if (g.white < 1) this.block(ctx, px, py, g.color, 0, (1 - k) * (1 - g.white), live.jelly);
    }
  }

  private piece(ctx: CanvasRenderingContext2D, engine: Engine, p: ActivePiece, live: LiveFlags, size: number, now: number, dt: number): void {
    const cells = engine.cellsOf(p);
    const color = this.colorOf(PIECE_TYPES.indexOf(p.type) + 1);
    const steered = p === engine.active;
    if (!live.noGhost) {
      const rest = engine.mods ? engine.restingCells(p) : cells.map((c) => ({ x: c.x, y: c.y + engine.ghostY() - p.y }));
      this.outline(ctx, rest, size, mix(color, WHITE_RGB, 0.5), steered ? 0.6 : 0.25);
    }
    let [dx, dy] = [0, 0];
    if (steered) {
      const { lag } = this;
      if (lag.piece !== p) Object.assign(lag, { piece: p, x: p.x, y: p.y, dx: 0, dy: 0 });
      // It glides from cell to cell instead of jumping.
      lag.dx = Math.max(-2, Math.min(2, lag.dx + lag.x - p.x)) * Math.exp(-dt / 0.035);
      lag.dy = live.hover ? 0 : Math.max(-2, Math.min(2, lag.dy + lag.y - p.y)) * Math.exp(-dt / 0.045);
      lag.x = p.x;
      lag.y = p.y;
      dx = lag.dx * (this.well.mirrored ? -1 : 1);
      dy = lag.dy + this.glide.update(engine, live.hover, dt) + (live.hover ? 0.09 * Math.sin(now * 3.2) : 0);
    }
    const marked = engine.mods?.markedCell(p);
    for (const c of cells) {
      const [px, py] = this.at(c.x, c.y, size);
      this.block(ctx, px + dx * size, py - dy * size, color, steered ? 0.42 : 0.1, 1, live.jelly);
      if (marked && marked.x === c.x && marked.y === c.y) this.mark(ctx, px + dx * size, py - dy * size, p.mark?.id ?? 0, now);
    }
  }

  /** The line round a set of cells. */
  private outline(ctx: CanvasRenderingContext2D, cells: readonly CellPos[], size: number, color: Rgb, alpha: number): void {
    const has = (x: number, y: number): boolean => cells.some((c) => c.x === x && c.y === y);
    const flip = this.well.mirrored ? -1 : 1;
    ctx.strokeStyle = css(color, alpha);
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.lineCap = 'round';
    const i = ctx.lineWidth / 2 + size * 0.03;
    const line = (x0: number, y0: number, x1: number, y1: number): void => {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    };
    ctx.beginPath();
    for (const c of cells) {
      const [x, y] = this.at(c.x, c.y, size);
      const [left, right, up, down] = [has(c.x - flip, c.y), has(c.x + flip, c.y), has(c.x, c.y + 1), has(c.x, c.y - 1)];
      const [x0, x1, y0, y1] = [x + (left ? 0 : i), x + size - (right ? 0 : i), y + (up ? 0 : i), y + size - (down ? 0 : i)];
      if (!up) line(x0, y + i, x1, y + i);
      if (!down) line(x0, y + size - i, x1, y + size - i);
      if (!left) line(x + i, y0, x + i, y1);
      if (!right) line(x + size - i, y0, x + size - i, y1);
    }
    ctx.stroke();
  }

  /** Trails of hard drops, places to clear, rows that are about to push up. */
  private lights(ctx: CanvasRenderingContext2D, engine: Engine, size: number, now: number): void {
    this.trails = this.trails.filter((t) => now - t.at < 0.24);
    for (const t of this.trails) {
      const k = 1 - (now - t.at) / 0.24;
      for (const x of new Set(t.cells.map((c) => c.x))) {
        const top = Math.max(...t.cells.filter((c) => c.x === x).map((c) => c.y));
        const [px, py] = this.at(x, top, size);
        const length = Math.min(t.rows, 11) * size;
        const g = ctx.createLinearGradient(0, py - length, 0, py);
        g.addColorStop(0, css(t.color, 0));
        g.addColorStop(1, css(mix(t.color, WHITE_RGB, 0.3), 0.34 * k));
        ctx.fillStyle = g;
        ctx.fillRect(px + size * 0.06, py - length, size * 0.88, length);
      }
    }
    const { mods } = engine;
    if (!mods) return;
    const pulse = 0.7 + 0.3 * Math.sin(now * 5);
    for (const g of mods.glow) {
      if (g.hit) continue;
      const [px, py] = this.at(g.x, g.y, size);
      ctx.fillStyle = `rgba(255, 200, 92, ${0.24 * pulse})`;
      ctx.strokeStyle = `rgba(255, 224, 150, ${0.95 * pulse})`;
      ctx.lineWidth = size * 0.11;
      ctx.fillRect(px, py, size, size);
      ctx.strokeRect(px + size * 0.08, py + size * 0.08, size * 0.84, size * 0.84);
    }
    const waiting = Math.min(this.well.rows, mods.pendingRows);
    if (waiting > 0) {
      ctx.fillStyle = `rgba(255, 94, 135, ${pulse})`;
      ctx.fillRect((-this.well.cols * size) / 2, (this.well.rows / 2 - waiting) * size, size * 0.2, waiting * size);
    }
  }

  /** Dark but for a light that goes with the falling piece, and a moment after a clear. */
  private night(ctx: CanvasRenderingContext2D, engine: Engine, radius: number, size: number, now: number): void {
    const { cols, rows } = this.well;
    const p = engine.active;
    const cells = p ? engine.cellsOf(p) : [];
    const [x, y] = cells.length > 0 ? this.at(cells.reduce((n, c) => n + c.x, 0) / cells.length, cells.reduce((n, c) => n + c.y, 0) / cells.length, size) : [0, -rows * size];
    const since = now - this.clearedAt;
    const reveal = since < 0 ? 0 : clamp(since / 0.12) * clamp((1.3 - since) / 0.7) * 0.9;
    const [cx, cy] = [x + size / 2, y + size / 2];
    const g = ctx.createRadialGradient(cx, cy, radius * size * 0.5, cx, cy, radius * size * 1.15);
    g.addColorStop(0, `rgba(${NIGHT}, 0)`);
    g.addColorStop(1, `rgba(${NIGHT}, ${0.97 * (1 - reveal)})`);
    ctx.fillStyle = g;
    ctx.fillRect((-cols * size) / 2, (-rows * size) / 2 - size * 3, cols * size, (rows + 3) * size);
  }

  private motes(ctx: CanvasRenderingContext2D, size: number, now: number, dt: number): void {
    const { cols, rows, mirrored } = this.well;
    this.dust = this.dust.filter((d) => now < d.at + d.life);
    ctx.globalCompositeOperation = 'lighter';
    for (const d of this.dust) {
      if (now < d.at) continue;
      const slow = Math.exp(-dt * 1.8);
      d.vx *= slow;
      d.vy = d.vy * slow + dt * 0.8;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      ctx.fillStyle = css(d.color, 0.95 * (1 - (now - d.at) / d.life));
      const s = d.size * size * 2;
      ctx.fillRect(((mirrored ? cols - d.x : d.x) - cols / 2) * size - s / 2, (rows / 2 - d.y) * size - s / 2, s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The next pieces, where the order they come in is what the mode is about: the one at the bright end is next. */
  private queue(ctx: CanvasRenderingContext2D, engine: Engine, size: number): void {
    const next = engine.preview(REVERSED_WINDOW);
    const reversed = engine.mods?.queueReversed ?? false;
    const small = size * 0.46;
    next.forEach((type: PieceType, i) => {
      const slot = reversed ? REVERSED_WINDOW - 1 - i : i;
      const cells = shapeCells(type, 0);
      const [w, h] = [Math.max(...cells.map((c) => c.x)) + 1, Math.max(...cells.map((c) => c.y)) + 1];
      const low = Math.min(...cells.map((c) => c.y));
      const cx = (this.well.cols / 2 + 1.5) * size;
      const cy = (-this.well.rows / 2 + 1.4 + slot * 2.1) * size;
      const sprite = this.sprite(this.colorOf(PIECE_TYPES.indexOf(type) + 1), i === 0, false);
      ctx.globalAlpha = i === 0 ? 1 : 0.62;
      for (const c of cells) ctx.drawImage(sprite, cx + (c.x - w / 2) * small, cy - (c.y - low - (h - low) / 2 + 1) * small, small, small);
    });
    ctx.globalAlpha = 1;
  }
}
