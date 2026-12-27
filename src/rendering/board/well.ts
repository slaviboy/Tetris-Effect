import { Vector3 } from 'three/webgpu';

/**
 * The well as it stands on the screen. Everything in it (blocks, outline, dust, trails) lives in one
 * group whose unit is a cell and whose origin is the middle of the well; the group is scaled so that
 * a well of any size is as tall as the one of ten by twenty, and turned as a whole when a mode turns
 * it. Only a mirror is drawn by exchanging the columns: blocks have no left and right, and a group
 * turned inside out would turn their light inside out as well.
 */
export interface Well {
  /** Columns and visible rows. */
  readonly cols: number;
  readonly rows: number;
  /** The first column stands on the right. */
  readonly mirrored: boolean;
}

/** Height of the ordinary well, and the widest there is room for, in units of the board's space. */
const HEIGHT = 20;
const WIDEST = 14;
/** Blocks of a small well do not grow beyond this. */
const LARGEST_CELL = 1.35;
/** A well that goes round and round has to fit into its frame with its corners. */
const TURNING = 0.9;
/** Room between the side of the well and the middle of the pieces beside it. */
const POD_GAP = 2.6;

/** The widest and highest well a mode may ask for, with the rows above it that can be seen. */
export const MAX_COLS = 16;
export const ROWS_ABOVE = 4;
export const MAX_ROWS = 28 + ROWS_ABOVE;

let current: Well = { cols: 10, rows: 20, mirrored: false };

export function getWell(): Well {
  return current;
}

export function setWell(change: Partial<Well>): void {
  current = { ...current, ...change };
}

/** How many units of the board's space a cell takes. */
export function cellSize({ cols, rows }: Pick<Well, 'cols' | 'rows'>, turning = false): number {
  return Math.min(HEIGHT / rows, WIDEST / cols, LARGEST_CELL) * (turning ? TURNING : 1);
}

/** Half the width and height of a well in the board's space, and the size of its cells there. */
export interface WellHalf {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
}

/** A turning well is as wide as it is high. */
export function wellHalf(well: Pick<Well, 'cols' | 'rows'>, turning = false): WellHalf {
  const cell = cellSize(well, turning);
  const x = (well.cols * cell) / 2;
  const y = (well.rows * cell) / 2;
  if (!turning) return { x, y, cell };
  const corner = Math.hypot(x, y);
  return { x: corner, y: corner, cell };
}

/** A piece outside the well: where its middle is, and how large its blocks are drawn. */
export interface PodPlace {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/** Pieces beside the well: the height of the first, and the way to the one below it. */
const POD_SCALE = 0.7;
const POD_SPACING = 2.75;
const POD_TOP = 7.9;
/** Half the width of the ordinary well: what is outside a narrower one keeps this much room. */
const USUAL_HALF = 5;
/**
 * Pieces in a row above the well, for a screen that is higher than wide. New pieces come in under
 * its middle; a single next piece stands in the corner, where they do not pass, but a longer row
 * has to keep above them.
 */
const ROW_SCALE = 0.66;
const ROW_LOW = 1.75;
/** Room for the held piece at one end of the row, and for one next piece at most. */
const ROW_HOLD = 2.9;
/** Room under the well and beside it, and for the words over the row. Pieces come in from below, two cells high, where the well stands on its head. */
const FRAME_REST = 0.5;
const FRAME_ENTRY = 2.3;
const ROW_WORDS = 0.6;

const rowY = (half: WellHalf, shown: number): number => half.y + (shown > 1 ? half.cell * 2 + ROW_SCALE * 1.2 : ROW_LOW);
const rowEdge = (half: WellHalf): number => Math.max(half.x, USUAL_HALF);

/** Where the held piece stands: on the left, beside the well or above its corner. */
export function holdPlace(half: WellHalf, above: boolean, shown: number): PodPlace {
  if (!above) return { x: -(half.x + POD_GAP), y: POD_TOP, scale: POD_SCALE };
  return { x: -(rowEdge(half) - ROW_SCALE * 2), y: rowY(half, shown), scale: ROW_SCALE };
}

/** Where the next piece number `slot` (from 0) of `shown` stands: below one another on the right, or in a row that ends there. */
export function nextPlace(half: WellHalf, above: boolean, shown: number, slot: number): PodPlace {
  if (!above) return { x: half.x + POD_GAP, y: POD_TOP - slot * POD_SPACING, scale: POD_SCALE };
  const edge = rowEdge(half);
  const pitch = Math.min(ROW_HOLD, (edge * 2 - ROW_HOLD) / Math.max(1, shown));
  // The longest piece is four blocks wide.
  const scale = Math.min(ROW_SCALE, (pitch * 0.92) / 4);
  return { x: edge - scale * 2 - (shown - 1 - slot) * pitch, y: rowY(half, shown), scale };
}

/** What the camera has to show, in units of the board's space. */
export interface BoardFrame {
  readonly width: number;
  readonly height: number;
  /** How far its middle is above the middle of the well. */
  readonly centre: number;
  /** Air round it: 1 is none. */
  readonly margin: number;
  /** From the top of the well to the top of the row above it, with its words; 0 without one. */
  readonly row: number;
}

/** The well with its pieces. Beside it they take as much room as beside the ordinary one, whatever its size. */
export function boardFrame(half: WellHalf, above: boolean, shown: number, turned = false): BoardFrame {
  if (!above) return { width: (Math.max(half.x, USUAL_HALF) + POD_GAP + 2) * 2, height: HEIGHT + 1.2, centre: 0, margin: 1.1, row: 0 };
  const row = rowY(half, shown) - half.y + ROW_SCALE + ROW_WORDS;
  const under = turned ? half.cell * FRAME_ENTRY : FRAME_REST;
  return { width: (rowEdge(half) + FRAME_REST) * 2, height: half.y * 2 + row + under, centre: (row - under) / 2, margin: 1, row };
}

/** The middle of a cell in the well's own space (a cell is one unit, the middle of the well is the origin). */
export function cellToWorld(x: number, y: number, out = new Vector3()): Vector3 {
  const { cols, rows, mirrored } = current;
  return out.set((mirrored ? cols - 1 - x : x) - cols / 2 + 0.5, y - rows / 2 + 0.5, 0);
}

/** Seconds a well takes to turn over, and to show its other side like a revolving door. */
export const TURN_SECONDS = 0.75;
export const MIRROR_SECONDS = 0.6;

const smooth = (k: number): number => k * k * k * (k * (k * 6 - 15) + 10);

/**
 * How the well stands from moment to moment: turned over (half a turn about its middle), going
 * round, or in the middle of flipping into its mirror image. Angles are for the group; when a
 * mirror flip is half done, the well is seen edge on, and the columns change places.
 */
export class WellMotion {
  /** Angle about the line of sight, and about the well's long axis. */
  z = 0;
  y = 0;
  /** Size of a cell, easing between a well that stands and one that goes round. */
  size = 1;
  private z0 = 0;
  private z1 = 0;
  private turnedAt = -1000;
  private flippedAt = -1000;
  private mirrorTo = false;
  private wasTurning = false;

  /** Moves the well of the game, or another one that is kept somewhere else (the small ones in the menus). */
  constructor(
    private readonly well: () => Well = getWell,
    private readonly change: (to: Partial<Well>) => void = setWell,
  ) {}

  /** Stands the way the engine says, at once. */
  reset(turned: boolean, mirrored: boolean, turning: boolean): void {
    this.z = this.z0 = this.z1 = turned ? Math.PI : 0;
    this.y = 0;
    this.turnedAt = this.flippedAt = -1000;
    this.mirrorTo = mirrored;
    this.wasTurning = turning;
    this.size = cellSize(this.well(), turning);
    this.change({ mirrored });
  }

  /** The well turns over: about its middle, always the same way round. */
  turn(turned: boolean, now: number, calm: boolean): void {
    this.z0 = this.z;
    this.z1 = turned ? Math.PI : 0;
    // On over the top instead of back the way it came.
    if (this.z1 < this.z0) this.z1 += Math.PI * 2;
    this.turnedAt = calm ? now - TURN_SECONDS : now;
  }

  /** The other way up from now on: the blocks fall, the well does not move. */
  snap(turned: boolean): void {
    this.z = this.z0 = this.z1 = turned ? Math.PI : 0;
    this.turnedAt = -1000;
  }

  mirror(mirrored: boolean, now: number, calm: boolean): void {
    this.mirrorTo = mirrored;
    this.flippedAt = calm ? now - MIRROR_SECONDS : now;
  }

  /** Moves on to `now`; `angle` is how far a well that goes round has gone (0 to 1). True when the columns changed places. */
  update(now: number, dt: number, turned: boolean, turning: boolean, angle: number): boolean {
    if (turning) {
      this.z = (turned ? Math.PI : 0) + angle * Math.PI * 2;
    } else {
      if (this.wasTurning) {
        // It comes to rest the shortest way.
        const rest = turned ? Math.PI : 0;
        this.z0 = this.z;
        this.z1 = rest + Math.round((this.z - rest) / (Math.PI * 2)) * Math.PI * 2;
        this.turnedAt = now;
      }
      const k = Math.min(1, Math.max(0, (now - this.turnedAt) / TURN_SECONDS));
      this.z = this.z0 + (this.z1 - this.z0) * smooth(k);
      if (k >= 1) this.z = this.z0 = this.z1 = turned ? Math.PI : 0;
    }
    this.wasTurning = turning;

    const size = cellSize(this.well(), turning);
    this.size = Math.abs(size - this.size) < 0.0005 ? size : this.size + (size - this.size) * (1 - Math.exp(-dt / 0.18));

    const f = Math.min(1, Math.max(0, (now - this.flippedAt) / MIRROR_SECONDS));
    const over = smooth(f);
    this.y = f >= 1 ? 0 : over < 0.5 ? over * Math.PI : (over - 1) * Math.PI;
    if (over >= 0.5 && this.well().mirrored !== this.mirrorTo) {
      this.change({ mirrored: this.mirrorTo });
      return true;
    }
    return false;
  }
}
