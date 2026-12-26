import { smooth } from './air';
import { GIANT, LONG, RESTS, roundAt } from './place';

/**
 * What the giant does: he stands in the water and breathes, lowers his head to drink, and after a
 * while wades on to his other place. Whatever is done to him he does slowly. Plain numbers, so that it
 * can be tested; `stag.ts` draws him.
 */

/** Something eleven times as large as a stag moves as much slower as the root of that. */
export const PACE = 1 / Math.sqrt(GIANT);
/** Metres a stag walks in one round of the clip, and the seconds that takes him. */
export const STRIDE = { metres: 1.5675, seconds: 1.333 } as const;
/** Metres a second he wades at. */
export const SPEED = (STRIDE.metres / STRIDE.seconds) * GIANT * PACE;
/** Seconds he needs to come to that speed, and to stand again. */
const STARTS = 4;
/** Seconds he looks at whoever has called him. */
export const LOOKS = 9;
/** How far he turns his head to the viewer as he stands before the moon: there it hangs between his antlers. */
export const GLANCE = 0.55;

/** What he does at each resting place, one after the other (seconds): then he goes on. Before the moon he takes his time. */
const REST = [
  [
    { does: 'stands', long: 16 },
    { does: 'drinks', long: 24 },
    { does: 'stands', long: 22 },
    { does: 'drinks', long: 19 },
    { does: 'stands', long: 14 },
  ],
  [
    { does: 'stands', long: 5 },
    { does: 'drinks', long: 14 },
    { does: 'stands', long: 5 },
  ],
] as const;

export class Giant {
  /** Metres of his round (`roundAt`). */
  metres: number = RESTS[0]!;
  speed = 0;
  /** Where he is going, or where he stands. */
  private goal = 0;
  private walking = false;
  private part = 0;
  private since = 0;
  private looking = Infinity;
  /** 0..1: how low his head is, and how far he has turned it to the viewer. */
  drink = 0;
  look = GLANCE;

  /** 0 he stands .. 1 he walks. */
  get walk(): number {
    return Math.min(1, this.speed / SPEED);
  }

  get place(): ReturnType<typeof roundAt> {
    return roundAt(this.metres);
  }

  /** What he does now, where he stands. */
  private get doing(): { readonly does: string; readonly long: number } {
    return REST[this.goal]![this.part]!;
  }

  /** Metres left to where he will stand. */
  private get left(): number {
    const d = (RESTS[this.goal]! - this.metres) % LONG;
    return d < 0 ? d + LONG : d;
  }

  /** Sends him on, if he has stood for a while. */
  go(): boolean {
    if (this.walking || this.looking < LOOKS || (this.part === 0 && this.since < 6)) return false;
    this.walking = true;
    this.part = 0;
    this.goal = (this.goal + 1) % RESTS.length;
    return true;
  }

  /** Somebody has called him: he raises his head and looks. */
  called(): void {
    this.looking = 0;
  }

  step(dt: number): void {
    this.looking += dt;
    const looks = this.looking < LOOKS;
    if (this.walking) {
      // He slows down so that he stands exactly there; while he looks at somebody he stands as well.
      const stop = Math.sqrt(Math.max(0, (2 * SPEED * this.left) / STARTS));
      const wanted = looks ? 0 : Math.min(SPEED, stop + 0.06);
      this.speed += Math.max((-SPEED / STARTS) * dt, Math.min((SPEED / STARTS) * dt, wanted - this.speed));
      const way = Math.min(this.left, this.speed * dt);
      this.metres = (this.metres + way) % LONG;
      if (this.left < 0.02 || this.left > LONG - 0.02) {
        this.metres = RESTS[this.goal]!;
        this.walking = false;
        this.speed = 0;
        this.part = 0;
        this.since = 0;
      }
    } else {
      this.speed = Math.max(0, this.speed - (SPEED / STARTS) * dt);
      if (!looks) this.since += dt;
      if (this.since > this.doing.long) {
        this.since = 0;
        this.part++;
        if (this.part >= REST[this.goal]!.length) {
          this.part = 0;
          this.since = 99;
          this.go();
        }
      }
    }
    const drinks = !this.walking && !looks && this.doing.does === 'drinks' && this.since < this.doing.long - 3;
    this.drink += Math.max(-dt / 2.8, Math.min(dt / 3.6, (drinks ? 1 : 0) - this.drink));
    const idle = !this.walking && this.goal === 0 && !drinks ? GLANCE : 0;
    this.look += Math.max(-dt / 4, Math.min(looks ? dt / 1.6 : dt / 6, (looks && this.looking > 0.4 ? 1 : idle) - this.look));
  }

  /** The share of each of his clips: standing, drinking, wading. */
  shares(): readonly [stand: number, drink: number, walk: number] {
    const walk = smooth(0, 0.7, this.walk);
    const drink = smooth(0, 1, this.drink) * (1 - walk);
    return [Math.max(0, 1 - walk - drink), drink, walk];
  }
}
