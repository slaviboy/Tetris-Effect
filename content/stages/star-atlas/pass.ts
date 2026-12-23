import { addScaled3, cross3, direction, dot3, length3, normalize3, seen, smooth, type Vec3 } from './celestial';

/**
 * How a beast passes the board when a QUAD sends it out: it springs from its stars, comes up beside
 * the board at a gallop, large and in profile, and goes home with one last leap.
 *
 * It is filmed the way wildlife is filmed, by a camera that keeps up with it. The animal holds its
 * place in the picture; its legs show the speed, and the gold that is torn off it and left behind.
 * There is no room for anything else: between the board and the edge of the picture lies a strip of
 * sky hardly wider than the animal. One that really crossed it would have to wheel about in it, and
 * would be seen from the front for most of its way, where a body made of dots has no face.
 *
 * So a passage is a place, the same for every beast (its nose so far from the board, the middle of its
 * body so high), and a list of moments that say how it moves about that place, how large it looks and
 * how it is held. The directions are the viewer's (towards the board, up, and out of the picture), so
 * that one list fits every animal on either side, wherever it stood when it was called.
 *
 * All places are in sky space.
 */

export interface Moment {
  /** Share of the run; beyond 1 the body is already coming apart. */
  readonly at: number;
  /** Degrees towards the board, and up, from its place on the passage. */
  readonly ahead: number;
  readonly up: number;
  /** How large it looks, times its size before its stars. */
  readonly size: number;
  /** Degrees it is turned towards the viewer, and its head is lifted. */
  readonly turn: number;
  readonly pitch: number;
}

/** A beast as it stands when the run begins. */
export interface Stand {
  /** The middle of its length, on the line its feet stand on, and its own directions. */
  readonly origin: Vec3;
  readonly forward: Vec3;
  readonly up: Vec3;
  readonly length: number;
  /** -1: left of the board, 1: right of it. */
  readonly side: -1 | 1;
  /** How high the middle of its body is above its feet, in body lengths: that is what is moved, and what it turns about. */
  readonly middle: number;
  /** Half its width (a bird's: its wings), in body lengths. */
  readonly wide: number;
  /** How much more (or less) it grows on the way than the course has it: a small beast comes nearer. */
  readonly grow: number;
  /** Degrees its back is turned away from the viewer on the way (a bird banks, and shows its wings). */
  readonly bank: number;
}

/** Where a beast runs, beside the board. */
export interface Place {
  /** Degrees off the middle of the picture for its nose, and above the horizontal for the middle of its body. */
  readonly nose: number;
  readonly level: number;
  /** Units from the eye: in front of the land. */
  readonly distance: number;
}

/** The body at one moment: the middle of its length on the line of its feet, its length, and unit vectors ahead and up. */
export interface Stance {
  x: number;
  y: number;
  z: number;
  length: number;
  fx: number;
  fy: number;
  fz: number;
  ux: number;
  uy: number;
  uz: number;
}

export const newStance = (): Stance => ({ x: 0, y: 0, z: 0, length: 1, fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0 });

/** Share of the run in which it comes out of the pose it stood in, and in which it has reached its place beside the board. */
const SPRING = 0.16;
const ARRIVED = 0.27;

const CHANNELS = ['ahead', 'up', 'size', 'turn', 'pitch'] as const;
const RAD = Math.PI / 180;

/**
 * How steeply a curve goes through a value, from the slopes of the lines on either side of it: level
 * where they point different ways, so that it turns round exactly there and never swings past the
 * mark (Fritsch and Carlson's monotone curve).
 */
function through(before: number, after: number, h0: number, h1: number): number {
  if (before * after <= 0) return 0;
  const a = 2 * h1 + h0;
  const b = h1 + 2 * h0;
  return (a + b) / (a / before + b / after);
}

/** The moments as five curves: level at both ends, for it starts from standing still and comes to rest. */
export class Course {
  private readonly moments: readonly Moment[];
  private readonly slopes: number[][];

  constructor(moments: readonly Moment[]) {
    if (moments.length < 2) throw new Error('A passage needs at least two moments');
    this.moments = moments;
    this.slopes = CHANNELS.map((c) =>
      moments.map((m, i) => {
        const a = moments[i - 1];
        const b = moments[i + 1];
        if (!a || !b) return 0;
        return through((m[c] - a[c]) / (m.at - a.at), (b[c] - m[c]) / (b.at - m.at), m.at - a.at, b.at - m.at);
      }),
    );
  }

  /** When the last moment is. */
  get end(): number {
    return (this.moments[this.moments.length - 1] as Moment).at;
  }

  /** The state at the share `t` of the run. */
  at(t: number): Moment {
    const { moments } = this;
    let i = 0;
    while (i + 2 < moments.length && (moments[i + 1] as Moment).at <= t) i++;
    const a = moments[i] as Moment;
    const b = moments[i + 1] as Moment;
    const h = b.at - a.at;
    const s = Math.min(1, Math.max(0, (t - a.at) / h));
    const s2 = s * s;
    const s3 = s2 * s;
    const value = (k: number): number => {
      const c = CHANNELS[k] as (typeof CHANNELS)[number];
      const slopes = this.slopes[k] as number[];
      return (2 * s3 - 3 * s2 + 1) * a[c] + (s3 - 2 * s2 + s) * h * (slopes[i] as number) + (3 * s2 - 2 * s3) * b[c] + (s3 - s2) * h * (slopes[i + 1] as number);
    };
    return { at: t, ahead: value(0), up: value(1), size: value(2), turn: value(3), pitch: value(4) };
  }
}

/** One run: a course, carried out by a beast from where it stands. */
export class Passage {
  private course: Course | null = null;
  private stand: Stand = { origin: [0, 0, -1], forward: [1, 0, 0], up: [0, 1, 0], length: 1, side: -1, middle: 0.3, wide: 0.1, grow: 1, bank: 0 };
  /** The middle of its body as the eye sees it before the run. */
  private from = { azimuth: 0, elevation: 0, distance: 1 };
  private place: Place = { nose: 20, level: 5, distance: 60 };
  private share = 1;

  /**
   * Lays the run out. It is brought in front of the land for it; nobody can see that it comes nearer,
   * for it is made smaller by as much. `share` (0..1) carries out only part of every movement (reduced
   * motion).
   */
  lay(stand: Stand, course: Course, place: Place, share = 1): void {
    this.stand = stand;
    this.course = course;
    this.place = place;
    this.share = share;
    this.from = seen(addScaled3(stand.origin, stand.up, stand.middle * stand.length));
  }

  get end(): number {
    return this.course?.end ?? 1;
  }

  /** The body at the share `t` of the run (before 0: as it stands). */
  at(t: number, stance: Stance): Stance {
    const { stand, from, share, place } = this;
    const m = this.course?.at(t) ?? { ahead: 0, up: 0, size: 1, turn: 0, pitch: 0 };
    const turn = m.turn * share * RAD;
    const pitch = m.pitch * share * RAD;
    const bank = stand.bank * RAD;
    const there = smooth(0, ARRIVED, t);
    const nearer = (place.distance / from.distance) ** there;
    const away = from.distance * nearer;
    const length = stand.length * (1 + (m.size - 1) * stand.grow * share) * nearer;
    // What comes nearest to the board, its nose or (a bird's) wing, is given a place beside it; how far
    // behind that the middle of the body is, its size and its bearing say.
    const nose: Vec3 = [Math.cos(pitch) * Math.cos(turn), 0, Math.cos(pitch) * Math.sin(turn)];
    const wing: Vec3 = [Math.sin(bank) * Math.sin(pitch) * Math.cos(turn) + Math.cos(bank) * Math.sin(turn), 0, Math.sin(bank) * Math.sin(pitch) * Math.sin(turn) - Math.cos(bank) * Math.cos(turn)];
    const reach = (v: Vec3, half: number): number => Math.atan2(Math.abs(v[0]) * half * length, away - Math.sign(v[0] || 1) * v[2] * half * length) / RAD;
    const behind = Math.max(reach(nose, 0.5), reach(wing, stand.wide));
    const out = from.azimuth * stand.side;
    const azimuth = stand.side * (out + (place.nose + behind - out) * there * share - m.ahead * share);
    const elevation = from.elevation + (place.level - from.elevation) * there * share + m.up * share;
    const d = direction(azimuth, elevation);
    const middle = addScaled3([0, 0, 0], d, away);

    // The viewer's directions there: towards the board, up, and out of the picture.
    const a = azimuth * RAD;
    const e = elevation * RAD;
    const inward: Vec3 = [-stand.side * Math.cos(a), 0, -stand.side * Math.sin(a)];
    const high: Vec3 = [-Math.sin(a) * Math.sin(e), Math.cos(e), Math.cos(a) * Math.sin(e)];
    const level = addScaled3(addScaled3([0, 0, 0], inward, Math.cos(turn)), d, -Math.sin(turn));
    const held = addScaled3(addScaled3([0, 0, 0], level, Math.cos(pitch)), high, Math.sin(pitch));
    let back = addScaled3(addScaled3([0, 0, 0], high, Math.cos(pitch)), level, -Math.sin(pitch));
    // A bird banks about its own length until its back is turned away.
    const right = cross3(held, back);
    back = addScaled3(addScaled3([0, 0, 0], back, Math.cos(bank)), right, stand.side * Math.sin(bank));

    // Out of the pose it stood in.
    const w = smooth(0, SPRING, t);
    const forward = normalize3(addScaled3(addScaled3([0, 0, 0], stand.forward, 1 - w), held, w));
    let up = addScaled3(addScaled3([0, 0, 0], stand.up, 1 - w), back, w);
    up = addScaled3(up, forward, -dot3(up, forward));
    up = length3(up) < 1e-4 ? stand.up : normalize3(up);
    const feet = addScaled3(middle, up, -stand.middle * length);
    [stance.x, stance.y, stance.z] = feet;
    stance.length = length;
    [stance.fx, stance.fy, stance.fz] = forward;
    [stance.ux, stance.uy, stance.uz] = up;
    return stance;
  }
}

/** Seconds a stride may take: a beast of this size does not scamper, nor does it hang in the air. */
const STRIDE = [0.68, 1.36] as const;

/**
 * How long one loop of the running clip takes when it holds `beats` beats of the music: halved or
 * doubled until a beat's worth of it suits an animal of this size. Returns the seconds of the loop
 * and the beats it really lasts.
 */
export function inTime(bpm: number, beats: number): { readonly seconds: number; readonly beats: number } {
  let beat = 60 / (bpm > 20 && bpm < 400 ? bpm : 62);
  let taken = 1;
  while (beat * taken < STRIDE[0]) taken *= 2;
  while (beat * taken >= STRIDE[1]) taken /= 2;
  beat *= taken;
  return { seconds: beat * beats, beats: beats * taken };
}
