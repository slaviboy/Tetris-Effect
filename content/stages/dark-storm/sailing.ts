import { AHEAD, SEA, SHIP_AT } from './place';
import { surfaceAt, type Wave } from './waves';

/**
 * How the ship goes over the sea. The waves of `waves.ts` lie under her at a dozen places of her keel:
 * they lift her, tip her bow and lean her over, but she is three hundred tons of oak and follows late
 * and past the mark, as a pendulum does. Pure numbers; she is written in her own metres: x to her left,
 * y up, z to the bow, the water at 0.
 */

/** Where the water carries her: along the keel and to both sides (metres), and how much of her weight rests there. */
const KEEL: readonly (readonly [side: number, on: number, weight: number])[] = [-15, -9, -3, 3, 9, 14].flatMap((on) => [-3, 3].map((side) => [side, on, on < -12 || on > 12 ? 0.55 : 1] as const));

/** Something heavy on a spring: seconds from side to side and back, and how soon it comes to rest. */
class Sway {
  now = 0;
  speed = 0;
  private readonly w: number;
  private readonly calm: number;

  constructor(seconds: number, calm: number) {
    this.w = (2 * Math.PI) / seconds;
    this.calm = calm;
  }

  step(to: number, dt: number): void {
    // In small steps: a spring this stiff must not leap.
    for (let left = dt; left > 1e-6; left -= 1 / 60) {
      const h = Math.min(left, 1 / 60);
      this.speed += ((to - this.now) * this.w ** 2 - 2 * this.calm * this.w * this.speed) * h;
      this.now += this.speed * h;
    }
  }

  rest(at: number): void {
    this.now = at;
    this.speed = 0;
  }
}

/** So much of the waves' slope she follows at most (radians): her bow up and down, and to her sides. */
const MOST = { pitch: 0.17, roll: 0.2 } as const;
const soft = (v: number, most: number): number => most * Math.tanh(v / most);

/** The side of a place of hers, in the world, while she lies level. */
export function overSea(side: number, on: number): readonly [x: number, z: number] {
  // Her left is towards +x of her own: a quarter turn from the way she heads.
  return [SHIP_AT.x + AHEAD.x * on + AHEAD.z * side, SHIP_AT.z + AHEAD.z * on - AHEAD.x * side];
}

export class Sailing {
  private readonly heave = new Sway(4.6, 0.75);
  private readonly pitch = new Sway(5.2, 0.55);
  private readonly roll = new Sway(8.5, 0.3);
  private readonly turn = new Sway(17, 0.8);
  private readonly ride = new Sway(6, 0.9);
  private begun = false;
  /** Metres her bow is deeper in the water than when she lies still, and how fast that grows (metres a second). */
  bury = 0;
  plunge = 0;

  private readonly waves: readonly Wave[];

  constructor(waves: readonly Wave[]) {
    this.waves = waves;
  }

  /** Her place: metres up, radians her bow is up, radians she leans to her left, radians she looks to her left, metres she is ahead. */
  get high(): number {
    return this.heave.now;
  }
  get up(): number {
    return this.pitch.now;
  }
  get leans(): number {
    return this.roll.now;
  }
  get looks(): number {
    return this.turn.now;
  }
  get ahead(): number {
    return this.ride.now;
  }

  /**
   * `t`: the sea's clock. `wind` leans her over (radians).
   */
  step(t: number, dt: number, swell: number, wind: number): void {
    let [weight, high, upOn, upSide, on2, side2, carried] = [0, 0, 0, 0, 0, 0, 0];
    let bow = 0;
    for (const [side, on, w] of KEEL) {
      const [x, z] = overSea(side, on);
      const s = surfaceAt(this.waves, x, z, t, swell);
      weight += w;
      high += s.high * w;
      upOn += s.high * on * w;
      upSide += s.high * side * w;
      on2 += on * on * w;
      side2 += side * side * w;
      if (on === 14) bow += s.high / 2;
      carried += (Math.sin(t * 0.21 + on) * w) / 8;
    }
    // The plane that fits best under her.
    const to = { high: high / weight, pitch: soft(Math.atan(upOn / on2), MOST.pitch), roll: soft(Math.atan(upSide / side2) * 0.6, MOST.roll) + wind };
    const looks = 0.045 * Math.sin(t * 0.17) + 0.03 * Math.sin(t * 0.31 + 2) - this.roll.now * 0.12;
    if (!this.begun) {
      this.begun = true;
      this.heave.rest(to.high);
      this.pitch.rest(to.pitch);
      this.roll.rest(to.roll);
      this.turn.rest(looks);
    }
    this.heave.step(to.high, dt);
    this.pitch.step(to.pitch, dt);
    this.roll.step(to.roll, dt);
    this.turn.step(looks, dt);
    this.ride.step(carried * 1.4, dt);
    const was = this.bury;
    this.bury = bow - (this.heave.now + Math.sin(this.pitch.now) * 14);
    this.plunge = dt > 0 ? (this.bury - was) / dt : 0;
  }

  /** Writes her place into a matrix of 16 numbers (column after column), from her metres to the world's. */
  matrix(out: number[]): number[] {
    const [cy, sy] = [AHEAD.z, AHEAD.x];
    // First she leans, then her bow goes up, then she turns: all round a point near the water in her middle.
    const [cl, sl] = [Math.cos(this.leans), Math.sin(this.leans)];
    const [cp, sp] = [Math.cos(this.up), Math.sin(this.up)];
    const [ct, st] = [Math.cos(this.looks), Math.sin(this.looks)];
    const [c, s] = [cy * ct - sy * st, sy * ct + cy * st];
    const turned = (x: number, y: number, z: number): readonly [number, number, number] => {
      // Leaning to the left: what was up goes to +x.
      const [x1, y1] = [x * cl + y * sl, y * cl - x * sl];
      const [y2, z2] = [y1 * cp + z * sp, z * cp - y1 * sp];
      return [x1 * c + z2 * s, y2, z2 * c - x1 * s];
    };
    const [a, b, d] = [turned(1, 0, 0), turned(0, 1, 0), turned(0, 0, 1)];
    const at = [SHIP_AT.x + AHEAD.x * this.ahead, SEA + this.high, SHIP_AT.z + AHEAD.z * this.ahead];
    out.splice(0, out.length, ...a, 0, ...b, 0, ...d, 0, ...(at as [number, number, number]), 1);
    return out;
  }
}
