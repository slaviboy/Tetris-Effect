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

/** Half the width and height of the well in the board's space; a turning one is as wide as it is high. */
export function wellHalf(well: Pick<Well, 'cols' | 'rows'>, turning = false): { readonly x: number; readonly y: number } {
  const size = cellSize(well, turning);
  const x = (well.cols * size) / 2;
  const y = (well.rows * size) / 2;
  if (!turning) return { x, y };
  const corner = Math.hypot(x, y);
  return { x: corner, y: corner };
}

/** Where the held piece and the next ones stand, to the left and right of the middle. */
export function podX(well: Pick<Well, 'cols' | 'rows'>, turning = false): number {
  return wellHalf(well, turning).x + POD_GAP;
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
