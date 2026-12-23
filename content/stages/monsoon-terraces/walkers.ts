import { seeded } from '@prismfall/sdk';
import { PATH_STEP, type Path } from './placing';

/**
 * People who carry lanterns along the banks at night (pure TypeScript, tested in walkers.test.ts).
 * They are not drawn: only the lantern shows, and it moves as a carried one does. Each walks along
 * one bank, slows down, stands and looks at a field, sets the lantern lower while they do, turns
 * round and goes back; and the lantern hangs from a hand, so every step sets it swinging and it
 * swings on for a while after they stop.
 */

export interface WalkRules {
  /** Walking speed [slowest, fastest], units a second. */
  readonly speed: readonly [number, number];
  /** How far they go between two rests (units), and how long they rest (seconds). */
  readonly stretch: readonly [number, number];
  readonly rest: readonly [number, number];
  /** Height of the lantern over the bank when walking and when resting. */
  readonly carried: number;
  readonly lowered: number;
  /** Units to a step, and how far a step lifts the lantern. */
  readonly stride: number;
  readonly bob: number;
  /** Length of the cord it hangs from (units), and how hard a step sets it swinging. */
  readonly cord: number;
  readonly swing: number;
}

interface Walker {
  readonly path: Path;
  readonly pace: number;
  /** Units along the path, and which way they face (1 or -1). */
  at: number;
  dir: 1 | -1;
  speed: number;
  /** Units left to the next rest, and seconds left of this one. */
  left: number;
  resting: number;
  turning: boolean;
  /** Steps taken (its whole part), height of the hand, the lantern's angle along the path and how fast it swings. */
  steps: number;
  hand: number;
  angle: number;
  spin: number;
  light: number;
}

/** Turns a second of a lantern on its cord: a pendulum's, in the world's own gravity. */
const beat = (cord: number): number => Math.sqrt(14 / Math.max(0.05, cord));

export class Walkers {
  /** x, y, z and light (0..1) of every lantern. */
  readonly lanterns: Float32Array;
  private readonly all: Walker[];
  private readonly rand: () => number;
  private readonly spot = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };

  constructor(
    paths: readonly Path[],
    private readonly rules: WalkRules,
    seed: number,
  ) {
    this.rand = seeded(seed);
    this.lanterns = new Float32Array(paths.length * 4);
    this.all = paths.map((path) => ({
      path,
      pace: this.between(rules.speed),
      at: path.length * (0.15 + this.rand() * 0.7),
      dir: this.rand() < 0.5 ? 1 : -1,
      speed: 0,
      left: this.between(rules.stretch) * this.rand(),
      resting: this.rand() * 3,
      turning: false,
      steps: this.rand() * 10,
      hand: rules.lowered,
      angle: 0,
      spin: 0,
      light: 0,
    }));
  }

  get count(): number {
    return this.all.length;
  }

  private between([a, b]: readonly [number, number]): number {
    return a + (b - a) * this.rand();
  }

  /**
   * One step of `dt` seconds. `lit`: how many of the lanterns are lit (a part of one is a lantern
   * half as bright); `halt`: everyone stands still and looks (while the lanterns of a QUAD burn).
   */
  update(dt: number, lit: number, halt: boolean): void {
    const r = this.rules;
    // A long frame is taken in short steps, so that the pendulums stay calm.
    const n = Math.min(8, Math.max(1, Math.ceil(dt / 0.034)));
    const h = Math.min(dt, 0.25) / n;
    const w = beat(r.cord);
    this.all.forEach((o, i) => {
      for (let k = 0; k < n; k++) {
        // Room to stop before the end of the path, where they turn round.
        const ahead = o.dir > 0 ? o.path.length - o.at : o.at;
        if (o.resting > 0) {
          if (!halt) o.resting -= h;
          if (o.resting <= 0 && o.turning) {
            o.turning = false;
            o.dir = o.dir > 0 ? -1 : 1;
          }
        } else if (ahead < 0.9 || o.left <= 0) {
          o.turning = ahead < 0.9 || this.rand() < 0.18;
          o.resting = this.between(r.rest) * (o.turning ? 0.5 : 1);
          o.left = this.between(r.stretch);
        }
        const walking = o.resting <= 0 && !halt;
        const wanted = walking ? o.pace * Math.min(1, 0.25 + ahead / 3) : 0;
        o.speed += (wanted - o.speed) * (1 - Math.exp(-h / (walking ? 0.55 : 0.32)));
        const step = o.speed * h;
        o.at = Math.max(0, Math.min(o.path.length, o.at + step * o.dir));
        o.left -= step;
        o.steps += step / r.stride;
        o.hand += ((o.resting > 0.8 || halt ? r.lowered : r.carried) - o.hand) * (1 - Math.exp(-h / 0.7));
        // The cord: pulled back to rest, slowed by the air, and pushed by every step.
        const push = Math.cos(o.steps * Math.PI) * o.speed * o.dir * r.swing;
        o.spin += (-w * w * Math.sin(o.angle) - 0.19 * w * o.spin + push) * h;
        o.angle += o.spin * h;
        const shine = Math.min(1, Math.max(0, lit - i));
        o.light += (shine - o.light) * (1 - Math.exp(-h / 0.8));
      }
      this.place(o);
      const s = this.spot;
      const lift = Math.abs(Math.sin(o.steps * Math.PI)) * r.bob * Math.min(1, o.speed);
      const out = Math.sin(o.angle) * r.cord;
      // It swings along the bank, and half as much to the side.
      this.lanterns[i * 4] = s.x + s.tx * out - s.tz * out * 0.5;
      this.lanterns[i * 4 + 1] = s.y + o.hand + lift + (1 - Math.cos(o.angle)) * r.cord;
      this.lanterns[i * 4 + 2] = s.z + s.tz * out + s.tx * out * 0.5;
      this.lanterns[i * 4 + 3] = o.light;
    });
  }

  private place(o: Walker): void {
    const { points } = o.path;
    const last = points.length / 3 - 1;
    const t = Math.min(last - 1e-4, Math.max(0, o.at / PATH_STEP));
    const i = Math.floor(t);
    const f = t - i;
    const at = (k: number, c: number): number => points[Math.min(last, k) * 3 + c] as number;
    const s = this.spot;
    s.x = at(i, 0) + (at(i + 1, 0) - at(i, 0)) * f;
    s.y = at(i, 1) + (at(i + 1, 1) - at(i, 1)) * f;
    s.z = at(i, 2) + (at(i + 1, 2) - at(i, 2)) * f;
    const tx = at(i + 1, 0) - at(i, 0);
    const tz = at(i + 1, 2) - at(i, 2);
    const long = Math.hypot(tx, tz) || 1;
    s.tx = tx / long;
    s.tz = tz / long;
  }
}
