import { seeded } from '@prismfall/sdk';
import { longOf, roundAt, type Loop, type Spot } from './place';

/**
 * How the animals of the wood live: they graze, look up, listen, and go on a few steps; one goes at a
 * time, and nobody comes closer to the one before it than it should. All of it is plain arithmetic, so
 * that it can be tested without a picture.
 */

export type Mood = 'graze' | 'stand' | 'walk';

export interface Nature {
  readonly loop: Loop;
  /** Metres of its round at which it stands when a run begins. */
  readonly start: number;
  readonly seed: number;
  /** How fast it goes (metres a second): as fast as its clip steps out. */
  readonly speed: number;
  /** Seconds it grazes, and stands and looks about itself (least, most). */
  readonly grazes: readonly [number, number];
  readonly stands: readonly [number, number];
  /** Metres it goes at a time (least, most). */
  readonly goes: readonly [number, number];
  /** Metres it keeps from whoever is before it. */
  readonly apart: number;
}

/** How quickly it gets going and comes to a halt (metres a second, every second). */
const HASTE = 0.9;
/** Seconds between two frights: they get used to the blocks. */
export const USED = 7;
/** Seconds the stag's call takes until his head is down again. */
export const CALLS = 6.6;

const toward = (v: number, to: number, most: number): number => (v < to ? Math.min(to, v + most) : Math.max(to, v - most));
const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export class Beast {
  mood: Mood;
  metres: number;
  /** Metres a second just now. */
  speed = 0;
  /** 0 its head is up .. 1 it grazes. */
  eating: number;
  /** How far it has turned its head to what it heard, 0..1. */
  looking = 0;
  /** Seconds since it was called up by a QUAD (the stag answers). */
  callAge = 1e4;
  private left: number;
  private way = 0;
  private wake = 0;
  private since = USED;
  private readonly rnd: () => number;

  constructor(readonly nature: Nature) {
    this.rnd = seeded(nature.seed);
    this.metres = nature.start;
    this.mood = this.rnd() < 0.5 ? 'graze' : 'stand';
    this.eating = this.mood === 'graze' ? 1 : 0;
    this.left = this.between(this.mood === 'graze' ? nature.grazes : nature.stands) * (0.35 + 0.6 * this.rnd());
  }

  private between([a, b]: readonly [number, number]): number {
    return a + (b - a) * this.rnd();
  }

  get at(): Spot & { readonly dx: number; readonly dAhead: number } {
    return roundAt(this.nature.loop, this.metres);
  }

  /** Metres of the round between it and the next one on it. */
  gapTo(others: readonly Beast[]): number {
    const long = longOf(this.nature.loop);
    let least = long;
    for (const o of others) {
      if (o === this || o.nature.loop !== this.nature.loop) continue;
      least = Math.min(least, (((o.metres - this.metres) % long) + long) % long);
    }
    return least;
  }

  /** It hears something: its head goes up, and it looks, unless it is used to it by now. */
  hear(loud: number): void {
    if (this.since < USED && loud < 1) return;
    if (loud < 0.35 + 0.4 * this.rnd()) return;
    this.since = 0;
    this.wake = 1.6 + 2.2 * loud + 1.2 * this.rnd();
  }

  /** It is sent on its way: true when it can go. */
  go(others: readonly Beast[], metres?: number): boolean {
    if (this.mood === 'walk' || others.some((o) => o !== this && o.nature.loop === this.nature.loop && o.mood === 'walk')) return false;
    const room = this.gapTo(others) - this.nature.apart;
    const want = metres ?? this.between(this.nature.goes);
    if (room < 0.9) return false;
    this.mood = 'walk';
    this.way = Math.min(want, room);
    return true;
  }

  /** The stag answers a QUAD. One who has his head up already goes on calling. */
  called(): void {
    if (this.callAge < CALLS) return;
    this.callAge = 0;
    this.wake = 0;
    this.since = 0;
    if (this.mood === 'walk') this.way = Math.min(this.way, (this.speed * this.speed) / (2 * HASTE));
    else [this.mood, this.left] = ['stand', 9];
  }

  step(dt: number, others: readonly Beast[]): void {
    this.since += dt;
    this.callAge += dt;
    this.wake = Math.max(0, this.wake - dt);
    const { speed, grazes, stands } = this.nature;
    if (this.mood === 'walk') {
      const brakes = (this.speed * this.speed) / (2 * HASTE);
      this.speed = toward(this.speed, this.way > brakes ? speed : 0, HASTE * dt);
      const gone = Math.min(this.way, Math.max(this.speed, 0.04) * dt);
      this.metres += gone;
      this.way -= gone;
      if (this.way <= 1e-4) {
        this.speed = 0;
        this.mood = this.rnd() < 0.6 ? 'graze' : 'stand';
        this.left = this.between(this.mood === 'graze' ? grazes : stands);
      }
    } else {
      this.speed = 0;
      // Whoever listens does not count the seconds.
      if (this.wake <= 0) this.left -= dt;
      if (this.left <= 0) {
        const go = this.rnd() < 0.45 && this.go(others);
        if (!go) {
          this.mood = this.mood === 'graze' ? 'stand' : 'graze';
          this.left = this.between(this.mood === 'graze' ? grazes : stands);
        }
      }
    }
    const grazing = this.mood === 'graze' && this.wake <= 0 && this.callAge > 9;
    this.eating = toward(this.eating, grazing ? 1 : 0, dt / (grazing ? 2.2 : 0.75));
    this.looking = toward(this.looking, this.wake > 0 || this.callAge < 7 ? 1 : 0, dt / (this.wake > 0 ? 0.8 : 1.6));
  }

  /** How much of each clip one sees: standing, grazing, walking. */
  shares(): readonly [stand: number, graze: number, walk: number] {
    const w = smooth(this.speed / (this.nature.speed * 0.55));
    const e = smooth(this.eating) * (1 - w);
    return [Math.max(0, 1 - w - e), e, w];
  }
}

/** The stag's call after a QUAD, by the seconds since: how far his head goes up and back, how far his mouth is open, how much breath stands before it (0..1 each). */
export function callAt(age: number): { readonly raised: number; readonly open: number; readonly breath: number } {
  if (!(age >= 0 && age < 9)) return { raised: 0, open: 0, breath: 0 };
  const raised = smooth((age - 0.35) / 1.1) * smooth((CALLS - age) / 1.6);
  // Once long, then twice short.
  const cry = (from: number, long: number): number => smooth((age - from) / 0.25) * smooth((from + long - age) / 0.35);
  const open = Math.max(cry(1.35, 2.5), cry(4.15, 0.55), cry(4.95, 0.7));
  return { raised, open, breath: open };
}
