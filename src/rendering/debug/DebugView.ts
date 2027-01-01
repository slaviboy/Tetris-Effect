import { GARBAGE_COLOR, type PiecePalette } from '../../config/palette';
import type { Engine } from '../../game/core/engine';
import { gridOf, type Grid } from '../../game/grid/grid';
import { besideOf, boxOf, cornersOf, middleOf, pointsRight } from '../../game/grid/lattice';
import { pieceTypeFromCell, type PieceType } from '../../game/pieces/pieces';
import type { BoardRect, GameView, ViewFrame } from '../view';

/**
 * Canvas2D debug view (`?view=debug2d`). A developer tool for testing gameplay in
 * isolation from the 3D renderer — not the game's presentation.
 */
export class DebugView implements GameView {
  readonly kind = 'canvas2d' as const;
  private readonly ctx: CanvasRenderingContext2D;
  private rect: BoardRect | null = null;
  private cols = 10;
  private rows = 20;
  private grid: Grid = gridOf('square');
  palette: PiecePalette;
  showGhost = true;
  showGrid = true;
  ghostOpacity = 0.5;
  nextCount = 5;
  showNext = true;
  showHold = true;

  constructor(private readonly canvas: HTMLCanvasElement, palette: PiecePalette) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas2D unavailable');
    this.ctx = ctx;
    this.palette = palette;
    this.resize();
  }

  resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { width, height } = boxOf(this.grid.kind, this.cols, this.rows);
    const cell = Math.floor(Math.min((h * 0.86) / height, (w * 0.5) / width));
    this.rect = { x: Math.round((w - cell * width) / 2), y: Math.round((h - cell * height) / 2), w: cell * width, h: cell * height, unit: cell, row: 0 };
  }

  /** The well of the game on show: its size, and where a cell is when a mode has turned it over or mirrors it. */
  private fit({ board, grid }: Engine): void {
    if (board.width === this.cols && board.visibleRows === this.rows && grid === this.grid) return;
    this.cols = board.width;
    this.rows = board.visibleRows;
    this.grid = grid;
    this.resize();
  }

  boardRect(): BoardRect | null {
    return this.rect;
  }

  private color(cell: number): string {
    const type = pieceTypeFromCell(cell);
    return type ? this.palette[type] : GARBAGE_COLOR;
  }

  /** The outline of a block around its middle (`x` and `y` on the canvas), `inset` pixels inside its cell. `right`: a triangle points there. */
  private trace(right: boolean, x: number, y: number, size: number, inset: number): void {
    const c = this.ctx;
    const corners = cornersOf(this.grid.kind, right);
    const reach = Math.min(...corners.map((p, i) => {
      const q = corners[(i + 1) % corners.length] as typeof p;
      return Math.abs(p.x * q.y - p.y * q.x) / Math.hypot(q.x - p.x, q.y - p.y);
    }));
    const k = size - inset / reach;
    c.beginPath();
    for (const p of corners) c.lineTo(x + p.x * k, y - p.y * k);
    c.closePath();
  }

  private drawCell(right: boolean, x: number, y: number, size: number, color: string, alpha = 1): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = color;
    this.trace(right, x, y, size, 1);
    c.fill();
    c.clip();
    c.globalAlpha = alpha * 0.35;
    c.fillStyle = '#ffffff';
    c.fillRect(x - size, y - size / 2 + 1, size * 2, Math.max(2, size * 0.18));
    c.restore();
  }

  private drawMini(type: PieceType | null, cx: number, cy: number, size: number, dim = false): void {
    if (!type) return;
    const cells = this.grid.cells(type, 0, undefined, 0);
    const at = cells.map((c) => middleOf(this.grid.kind, c.x, c.y));
    const middle = (v: readonly number[]): number => (Math.min(...v) + Math.max(...v)) / 2;
    const [x, y] = [middle(at.map((p) => p.x)), middle(at.map((p) => p.y))];
    at.forEach((p, i) => {
      const c = cells[i] as (typeof cells)[number];
      this.drawCell(pointsRight(c.x, c.y), cx + (p.x - x) * size, cy - (p.y - y) * size, size, this.palette[type], dim ? 0.35 : 1);
    });
  }

  render(frame: ViewFrame): void {
    const c = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    c.fillStyle = '#0c0a1d';
    c.fillRect(0, 0, w, h);
    const e = frame.engine;
    if (e) this.fit(e);
    const r = this.rect;
    if (!r || !e) return;
    const { cols, rows } = this;
    const { kind } = this.grid;
    const { fold } = e.board;
    const s = r.unit;
    const turned = e.mods?.turned ?? false;
    const flipped = turned !== (e.mods?.mirrored ?? false);
    // Where the middle of a cell is on the canvas.
    const at = (x: number, y: number): readonly [number, number] => {
      const p = middleOf(kind, x, y, fold);
      return [flipped ? r.x + r.w - p.x * s : r.x + p.x * s, turned ? r.y + p.y * s : r.y + r.h - p.y * s];
    };
    const right = (x: number, y: number): boolean => pointsRight(x, y, fold) !== flipped;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        this.trace(right(x, y), ...at(x, y), s, 0);
        c.fillStyle = 'rgba(255,255,255,0.04)';
        c.fill();
        if (!this.showGrid) continue;
        c.strokeStyle = 'rgba(255,255,255,0.04)';
        c.lineWidth = 1;
        c.stroke();
      }
    }
    const board = e.board;
    for (let y = 0; y < Math.min(board.height, rows + 2); y++) {
      for (let x = 0; x < board.width; x++) {
        const v = board.get(x, y);
        if (v !== 0) this.drawCell(right(x, y), ...at(x, y), s, this.color(v), y >= rows ? 0.5 : 1);
      }
    }
    for (const p of [e.companion, e.active]) {
      if (!p) continue;
      if (this.showGhost) {
        c.strokeStyle = this.palette[p.type];
        c.globalAlpha = this.ghostOpacity;
        c.lineWidth = 2;
        for (const cell of e.restingCells(p)) {
          this.trace(right(cell.x, cell.y), ...at(cell.x, cell.y), s, 3);
          c.stroke();
        }
        c.globalAlpha = 1;
      }
      for (const cell of e.cellsOf(p)) this.drawCell(right(cell.x, cell.y), ...at(cell.x, cell.y), s, this.palette[p.type]);
    }
    // The frame: every side of a cell with nothing on its other side.
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.lineWidth = 2;
    c.beginPath();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const [mx, my] = at(x, y);
        const corners = cornersOf(kind, pointsRight(x, y, fold));
        besideOf(kind, x, y, fold).forEach((o, k) => {
          if (o.x >= 0 && o.x < cols && o.y >= 0 && o.y < rows) return;
          const [a, b] = [corners[k], corners[(k + 1) % corners.length]] as [(typeof corners)[number], (typeof corners)[number]];
          const [sx, sy] = [flipped ? -s : s, turned ? s : -s];
          c.moveTo(mx + a.x * sx, my + a.y * sy);
          c.lineTo(mx + b.x * sx, my + b.y * sy);
        });
      }
    }
    c.stroke();
    const mini = s * 0.7;
    if (this.showHold) this.drawMini(e.hold, r.x - mini * 3.5, r.y + mini * 2, mini, e.holdUsed);
    if (this.showNext) e.preview(this.nextCount).forEach((t, i) => this.drawMini(t, r.x + r.w + mini * 3.5, r.y + mini * 2 + i * mini * 3, mini));
  }

  dispose(): void {
    /* nothing to release */
  }
}
