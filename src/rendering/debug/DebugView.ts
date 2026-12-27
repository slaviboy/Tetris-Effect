import { GARBAGE_COLOR, type PiecePalette } from '../../config/palette';
import type { Engine } from '../../game/core/engine';
import { pieceCells, pieceTypeFromCell, type PieceType } from '../../game/pieces/pieces';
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
    const { cols, rows } = this;
    const cell = Math.floor(Math.min((h * 0.86) / rows, (w * 0.5) / cols));
    this.rect = { x: Math.round((w - cell * cols) / 2), y: Math.round((h - cell * rows) / 2), w: cell * cols, h: cell * rows, unit: cell, row: 0 };
  }

  /** The well of the game on show: its size, and where a cell is when a mode has turned it over or mirrors it. */
  private fit({ board }: Engine): void {
    if (board.width === this.cols && board.visibleRows === this.rows) return;
    this.cols = board.width;
    this.rows = board.visibleRows;
    this.resize();
  }

  boardRect(): BoardRect | null {
    return this.rect;
  }

  private color(cell: number): string {
    const type = pieceTypeFromCell(cell);
    return type ? this.palette[type] : GARBAGE_COLOR;
  }

  private drawCell(x: number, y: number, size: number, color: string, alpha = 1): void {
    const c = this.ctx;
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.fillRect(x + 1, y + 1, size - 2, size - 2);
    c.globalAlpha = alpha * 0.35;
    c.fillStyle = '#ffffff';
    c.fillRect(x + 1, y + 1, size - 2, Math.max(2, size * 0.18));
    c.globalAlpha = 1;
  }

  private drawMini(type: PieceType | null, cx: number, cy: number, size: number, dim = false): void {
    if (!type) return;
    const cells = pieceCells(type, 0);
    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    const w = Math.max(...xs) - Math.min(...xs) + 1;
    const h = Math.max(...ys) - Math.min(...ys) + 1;
    for (const c of cells) {
      const px = cx - (w * size) / 2 + (c.x - Math.min(...xs)) * size;
      const py = cy + (h * size) / 2 - (c.y - Math.min(...ys) + 1) * size;
      this.drawCell(px, py, size, this.palette[type], dim ? 0.35 : 1);
    }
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
    const s = r.w / cols;
    const turned = e.mods?.turned ?? false;
    const flipped = turned !== (e.mods?.mirrored ?? false);
    c.fillStyle = 'rgba(255,255,255,0.04)';
    c.fillRect(r.x, r.y, r.w, r.h);
    if (this.showGrid) {
      c.strokeStyle = 'rgba(255,255,255,0.06)';
      c.lineWidth = 1;
      for (let i = 1; i < cols; i++) {
        c.beginPath();
        c.moveTo(r.x + i * s + 0.5, r.y);
        c.lineTo(r.x + i * s + 0.5, r.y + r.h);
        c.stroke();
      }
      for (let j = 1; j < rows; j++) {
        c.beginPath();
        c.moveTo(r.x, r.y + j * s + 0.5);
        c.lineTo(r.x + r.w, r.y + j * s + 0.5);
        c.stroke();
      }
    }
    const toX = (x: number): number => r.x + (flipped ? cols - 1 - x : x) * s;
    const toY = (row: number): number => (turned ? r.y + row * s : r.y + r.h - (row + 1) * s);
    const board = e.board;
    for (let y = 0; y < Math.min(board.height, rows + 2); y++) {
      for (let x = 0; x < board.width; x++) {
        const v = board.get(x, y);
        if (v !== 0) this.drawCell(toX(x), toY(y), s, this.color(v), y >= rows ? 0.5 : 1);
      }
    }
    for (const p of [e.companion, e.active]) {
      if (!p) continue;
      if (this.showGhost) {
        c.strokeStyle = this.palette[p.type];
        c.globalAlpha = this.ghostOpacity;
        c.lineWidth = 2;
        for (const cell of e.restingCells(p)) c.strokeRect(toX(cell.x) + 3, toY(cell.y) + 3, s - 6, s - 6);
        c.globalAlpha = 1;
      }
      for (const cell of e.cellsOf(p)) this.drawCell(toX(cell.x), toY(cell.y), s, this.palette[p.type]);
    }
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.lineWidth = 2;
    c.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    const mini = s * 0.7;
    if (this.showHold) this.drawMini(e.hold, r.x - mini * 3.5, r.y + mini * 2, mini, e.holdUsed);
    if (this.showNext) e.preview(this.nextCount).forEach((t, i) => this.drawMini(t, r.x + r.w + mini * 3.5, r.y + mini * 2 + i * mini * 3, mini));
  }

  dispose(): void {
    /* nothing to release */
  }
}
