import { smooth } from './celestial';

/**
 * The gilt pen, as time and distance only (no three.js).
 *
 * An engraver does not draw at an even speed. The burin rests on a star, sets off slowly, runs, slows
 * down before the next star and sometimes hesitates on the way; it is pressed harder in the middle of
 * a stroke, so the line swells and thins again. All of that is worked out once, in "ink seconds":
 * `script()` lays every stretch of every figure on one time line, and each dot of a line is given the
 * moment the hand passes it. Drawing the atlas is then a single number that grows, the ink time
 * reached, and a dot shows once its moment has come. A line can be drawn later or sooner by the run,
 * but never backwards.
 */

export interface StretchInput {
  /** Which figure and stroke it belongs to (their order is the order of drawing). */
  readonly figure: number;
  readonly stroke: number;
  /** Its length as the viewer sees it, in degrees. */
  readonly length: number;
}

export interface Stretch extends StretchInput {
  /** Ink seconds at which the hand leaves the first star and reaches the second. */
  readonly start: number;
  readonly end: number;
  /** The hand's character here: how strongly it eases at the stars, and slows in the middle (or runs). */
  readonly ease: number;
  readonly waver: number;
  /** A random number for the swelling of the line. */
  readonly grain: number;
}

export interface PenScript {
  readonly stretches: readonly Stretch[];
  /** Ink seconds at which each figure is begun and finished (index: the figure's place in the order). */
  readonly begun: readonly number[];
  readonly finished: readonly number[];
  readonly total: number;
}

export interface PenHand {
  /** Degrees of line a second, as seen by the viewer. */
  readonly speed: number;
  /** Seconds the pen rests on a star it draws through, and while it is lifted to the next stroke. */
  readonly rest: number;
  readonly lift: number;
}

/** Lays the stretches out on the time line. `figures` is how many figures there are in all. */
export function script(stretches: readonly StretchInput[], figures: number, hand: PenHand, random: () => number): PenScript {
  const out: Stretch[] = [];
  const begun = new Array<number>(figures).fill(0);
  const finished = new Array<number>(figures).fill(0);
  let t = 0;
  let previous: StretchInput | null = null;
  for (const s of stretches) {
    const lifted = !previous || previous.figure !== s.figure || previous.stroke !== s.stroke;
    t += (lifted ? hand.lift : hand.rest) * (0.6 + 0.8 * random());
    if (!previous || previous.figure !== s.figure) begun[s.figure] = t;
    const ease = 0.45 + 0.3 * random();
    // Now and then the hand slows in the middle of a long line; mostly it runs there.
    const waver = random() < 0.3 && s.length > 1.5 ? 0.2 * random() + 0.05 : -0.2 * random();
    const end = t + s.length / Math.max(0.05, hand.speed) + 0.12;
    out.push({ ...s, start: t, end, ease, waver, grain: random() });
    t = end;
    finished[s.figure] = t;
    previous = s;
  }
  return { stretches: out, begun, finished, total: t };
}

/**
 * How far along a stretch the hand is (0..1) when the share `u` of its time has passed. It starts and
 * ends slowly; the speed never reaches zero, so the way back (`timeAlong`) is well defined.
 */
export function handAt(s: Pick<Stretch, 'ease' | 'waver'>, u: number): number {
  const x = Math.min(1, Math.max(0, u));
  const p = Math.PI * 2;
  return x - (s.ease * Math.sin(p * x)) / p - (s.waver * Math.sin(2 * p * x)) / (2 * p);
}

/** The share of a stretch's time at which the hand is `along` it (0..1): `handAt` turned round. */
export function timeAlong(s: Pick<Stretch, 'ease' | 'waver'>, along: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (handAt(s, mid) < along) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Ink second at which the point `along` a stretch is drawn. */
export const inkTime = (s: Stretch, along: number): number => s.start + (s.end - s.start) * timeAlong(s, along);

/** How hard the pen is pressed `along` a stretch, 0..1.2: thin at the stars, full in the middle, never quite even. */
export function pressure(s: Pick<Stretch, 'grain' | 'length'>, along: number): number {
  const x = Math.min(1, Math.max(0, along));
  const swell = Math.sin(Math.PI * x) ** 0.75;
  const wander = Math.sin(x * s.length * 2.1 + s.grain * 40) * 0.6 + Math.sin(x * s.length * 5.3 + s.grain * 91) * 0.4;
  return (0.36 + 0.64 * swell) * (1 + 0.2 * wander);
}

/** When each figure has to be finished: share of the run (0..1) by figure, in drawing order. */
export function inkByProgress(s: PenScript, arrivals: readonly number[], progress: number): number {
  let from = 0;
  let at = 0;
  for (let i = 0; i < s.finished.length; i++) {
    const due = Math.max(at, arrivals[i] ?? 1);
    const ink = s.finished[i] as number;
    if (progress < due) return from + (ink - from) * smooth(at, due, progress);
    from = ink;
    at = due;
  }
  return s.total;
}

export interface PenPace {
  /** Ink seconds drawn for every line cleared. */
  readonly perLine: number;
  /** Seconds in which a backlog is caught up (a far jump of the run, a QUAD); never slower than the hand's own pace. */
  readonly catchUp: number;
  /** Seconds a fresh line takes to dry from wet gold to its own tone. */
  readonly dry: number;
  /** Seconds in which an old drawing is wiped away for a new run. */
  readonly wipe: number;
  /** Share of the first figure that is there at once when a run begins. */
  readonly begun: number;
}

/** One pen: the ink time it has reached, and what the run still asks of it. */
export class Pen {
  readonly script: PenScript;
  readonly pace: PenPace;
  /** Ink seconds drawn so far, and the ink time up to which the line is dry. */
  drawn = 0;
  dry = 0;
  /** Ink seconds the run has earned. */
  goal = 0;
  /** Ink seconds up to which the lines are gilded. */
  gilded = 0;
  /** 1: the drawing stands. Falls to 0 while a new run wipes it. */
  wash = 1;
  private wiping = false;

  constructor(s: PenScript, pace: PenPace) {
    this.script = s;
    this.pace = pace;
  }

  /** Lines were cleared: the next strokes are due. */
  clear(lines: number): void {
    this.goal = Math.min(this.script.total, Math.max(this.goal, this.drawn) + Math.max(0, lines) * this.pace.perLine);
  }

  /** The run has come this far (ink seconds): the drawing is owed at least that. It never owes less than before. */
  owe(ink: number): void {
    this.goal = Math.min(this.script.total, Math.max(this.goal, ink));
  }

  /** A new run: the old drawing is wiped, and the pen begins again. */
  restart(): void {
    if (this.wiping) return;
    this.wiping = true;
    this.goal = 0;
  }

  /** The whole atlas at once (a world shown without a game). */
  complete(): void {
    this.wiping = false;
    this.wash = 1;
    this.goal = this.script.total;
    this.drawn = this.script.total;
    this.dry = this.script.total;
  }

  /** How many figures are finished. */
  get figures(): number {
    let n = 0;
    for (const f of this.script.finished) if (this.drawn >= f - 1e-6) n++;
    return n;
  }

  /** Is the figure at place `index` of the drawing order finished? */
  has(index: number): boolean {
    return !this.wiping && this.drawn >= (this.script.finished[index] ?? Infinity) - 1e-6;
  }

  /** `gild`: ink time up to which the run has earned gold. */
  update(dt: number, gild: number): void {
    if (dt <= 0) return;
    const p = this.pace;
    if (this.wiping) {
      this.wash = Math.max(0, this.wash - dt / Math.max(0.05, p.wipe));
      if (this.wash > 0) return;
      this.wiping = false;
      this.drawn = (this.script.finished[0] ?? 0) * p.begun;
      this.dry = this.drawn;
      this.gilded = 0;
    }
    this.wash = Math.min(1, this.wash + dt / Math.max(0.05, p.wipe));
    const backlog = Math.max(0, this.goal - this.drawn);
    if (backlog > 0) this.drawn += Math.min(backlog, dt * Math.max(1, backlog / Math.max(0.1, p.catchUp)));
    // The wet edge follows the hand and catches up with it when it rests.
    this.dry += (this.drawn - this.dry) * (1 - Math.exp(-dt / Math.max(0.05, p.dry)));
    const leaf = Math.min(gild, this.drawn);
    if (leaf > this.gilded) this.gilded += Math.min(leaf - this.gilded, dt * Math.max(2.5, (leaf - this.gilded) / (p.catchUp * 1.6)));
  }
}
