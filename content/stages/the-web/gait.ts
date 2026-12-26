import { foothold, type Orb } from './orb';
import type { P2 } from './place';

/**
 * How a spider goes: eight feet, four and four in turns, each of which looks for a thread to stand
 * on before it takes the next step; and how a leg of four pieces reaches such a place. Pure numbers.
 * Lengths are millimetres of the real animal, places of the web units of its plane.
 */

export interface LegPlan {
  readonly name: string;
  /** Where the leg begins on her body, ahead of its middle and to her left (millimetres). */
  readonly hip: P2;
  /** Where its foot stands when she sits still. */
  readonly home: P2;
  /** When in a step it moves (0..1). */
  readonly turn: number;
}

/** The feet of a wasp spider at rest: two and two together, like the strokes of an X. The third pair is short and holds on close by. */
const HOMES: readonly (readonly [ahead: number, left: number, hipAhead: number, hipLeft: number])[] = [
  [33, 11.5, 3.6, 3.3],
  [28.5, 19.5, 1.1, 5],
  [-6, 19.3, -3.7, 5],
  [-32, 15, -5.3, 4.1],
];
/** Four and four: first and third of one side with second and fourth of the other. */
export const LEGS: readonly LegPlan[] = (['L', 'R'] as const).flatMap((side, s) =>
  HOMES.map(([ahead, left, hipAhead, hipLeft], i) => ({ name: `${side}${i + 1}`, home: [ahead, side === 'L' ? left : -left] as P2, hip: [hipAhead, side === 'L' ? hipLeft : -hipLeft] as P2, turn: (((i + s) % 2) * 0.5 + i * 0.045) % 1 })),
);

/**
 * Millimetres she goes with one round of steps, which share of it a foot is in the air, how high it
 * is lifted and how long that takes at most. Turning, she steps as if she went `round` millimetres a
 * radian; a foot that is `far` from where it should stand does not wait for its turn.
 */
export const STEP = { long: 13, air: 0.36, high: 3.4, quick: 0.17, round: 30, far: 7.5 } as const;
/** Radians a second she turns at most: slowly enough for her hind feet to keep out of her body's way. */
const TURNS = 1.05;

export interface Foot {
  /** Where it stands or came from, and where it goes. */
  from: P2;
  to: P2;
  /** 0 just lifted .. 1 standing. */
  done: number;
}

/** Seen from above, `turn` is the way her head points (radians, against the clock from the web's right). */
export class Walker {
  u: number;
  v: number;
  turn: number;
  /** Millimetres a second she goes at the moment. */
  pace = 0;
  goal: { u: number; v: number; turn: number };
  readonly feet: Foot[];
  private phase = 0;
  private idle = 2;
  private readonly orb: Orb;
  private readonly unit: number;

  /** `unit`: units of the web a millimetre. */
  constructor(orb: Orb, unit: number, u: number, v: number, turn: number) {
    [this.orb, this.unit, this.u, this.v, this.turn] = [orb, unit, u, v, turn];
    this.goal = { u, v, turn };
    this.feet = LEGS.map((leg) => {
      const at = foothold(orb, this.wants(leg));
      return { from: at, to: at, done: 1 };
    });
  }

  /** Where a foot would stand best, some millimetres of her way and some radians of her turn from now. */
  private wants(leg: LegPlan, ahead = 0, round = 0): P2 {
    const [c, s] = [Math.cos(this.turn + round), Math.sin(this.turn + round)];
    const [a, b] = [(leg.home[0] + ahead) * this.unit, leg.home[1] * this.unit];
    return [this.u + a * c - b * s, this.v + a * s + b * c];
  }

  /** Whether she is on her way. */
  get walks(): boolean {
    return this.pace > 0.5;
  }

  go(u: number, v: number, turn: number): void {
    this.goal = { u, v, turn };
  }

  /** `fast`: millimetres a second she goes when nothing hurries her. Gives back how many feet have come down. */
  step(dt: number, fast = 17, chance: () => number = Math.random): number {
    const [du, dv] = [this.goal.u - this.u, this.goal.v - this.v];
    const far = Math.hypot(du, dv) / this.unit;
    // She looks where she goes; at the end she sits as she wants to sit.
    const way = far > 4 ? Math.atan2(dv, du) : this.goal.turn;
    let off = way - this.turn;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    const turned = Math.sign(off) * Math.min(Math.abs(off), TURNS * dt * Math.min(1, 0.25 + Math.abs(off) * 2));
    this.turn += turned;
    const facing = far > 4 ? Math.max(0, Math.cos(off)) ** 2 : 1;
    const want = far < 0.4 ? 0 : fast * facing * Math.min(1, far / 7);
    this.pace += (want - this.pace) * Math.min(1, dt * 5);
    const go = Math.min(far, this.pace * dt);
    if (far > 1e-3) {
      this.u += (du / far) * go;
      this.v += (dv / far) * go;
    }
    // Turning on the spot takes steps as well.
    const done = go + Math.abs(turned) * STEP.round;
    const before = this.phase;
    this.phase = before + done / STEP.long;
    let down = 0;
    // Her feet go ahead of her body: as far as it will come while they stand.
    const [ahead, round] = [far > 1 ? STEP.long * 0.42 : 0, Math.sign(off) * Math.min(Math.abs(off), 0.2)];
    let up = this.feet.filter((foot) => foot.done < 1).length;
    LEGS.forEach((leg, i) => {
      const foot = this.feet[i]!;
      const [a, b] = [before + 1 - leg.turn, this.phase + 1 - leg.turn];
      const due = Math.floor(b) > Math.floor(a);
      if (done > 0 && foot.done >= 1 && (due || (up < 4 && this.strays(foot, leg) > STEP.far))) {
        this.lift(foot, leg, ahead, round);
        up++;
      }
      if (foot.done < 1) {
        foot.done = Math.min(1, foot.done + Math.max(done / STEP.long / STEP.air, dt / STEP.quick));
        if (foot.done >= 1) {
          foot.from = foot.to;
          down++;
        }
      }
    });
    // Sitting still, she now and then feels for a better hold.
    this.idle -= dt;
    if (this.idle <= 0 && done < 0.02 && this.feet.every((s) => s.done >= 1)) {
      this.idle = 1.6 + 4 * chance();
      const i = Math.floor(chance() * LEGS.length) % LEGS.length;
      this.lift(this.feet[i]!, LEGS[i]!, 0, 0, chance);
    }
    return down;
  }

  /** Millimetres from where a foot stands to where it should. */
  private strays(foot: Foot, leg: LegPlan): number {
    const want = this.wants(leg);
    return Math.hypot(foot.to[0] - want[0], foot.to[1] - want[1]) / this.unit;
  }

  private lift(foot: Foot, leg: LegPlan, ahead: number, round: number, chance?: () => number): void {
    const want = this.wants(leg, ahead, round);
    const stray = chance ? 2.2 * this.unit : 0;
    foot.from = foot.to;
    foot.to = foothold(this.orb, chance ? [want[0] + (chance() - 0.5) * stray, want[1] + (chance() - 0.5) * stray] : want);
    foot.done = 0;
  }

  /** Where a foot is: its place in the web's plane, and how many millimetres before it. */
  footAt(i: number): readonly [u: number, v: number, high: number] {
    const { from, to, done } = this.feet[i]!;
    const t = done * done * (3 - 2 * done);
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, Math.sin(Math.PI * done) * STEP.high * Math.min(1, 0.35 + Math.hypot(to[0] - from[0], to[1] - from[1]) / this.unit / 9)];
  }
}

// ---------------------------------------------------------------- a leg

/** How much each joint of a leg bends when it draws in: knee, ankle, the last joint. */
const BENDS = [1, 0.72, 0.3] as const;
const MOST = 1.85;

/** The directions of a leg's four pieces (radians over the straight way from hip to foot), drawn in so far that it is `reach` long. */
export function legShape(lengths: readonly number[], reach: number): readonly number[] {
  const angles = (s: number): number[] => {
    let a = 0;
    return lengths.map((_, i) => (a -= i === 0 ? 0 : s * BENDS[i - 1]!));
  };
  const end = (s: number): P2 => angles(s).reduce<P2>((p, a, i) => [p[0] + lengths[i]! * Math.cos(a), p[1] + lengths[i]! * Math.sin(a)], [0, 0]);
  let [low, high] = [0, MOST];
  // The more it bends, the shorter it is.
  for (let i = 0; i < 22; i++) {
    const mid = (low + high) / 2;
    if (Math.hypot(...end(mid)) > reach) low = mid;
    else high = mid;
  }
  const s = (low + high) / 2;
  const e = end(s);
  const tilt = Math.atan2(e[1], e[0]);
  return angles(s).map((a) => a - tilt);
}

