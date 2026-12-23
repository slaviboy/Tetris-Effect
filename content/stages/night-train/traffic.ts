/**
 * Trains on the far track. They come towards us, so on screen they enter at the right and run off
 * to the left. Places are x in view at the board plane's origin (the head runs in front, the
 * coaches follow to its right). Pure logic.
 */

export interface TrafficOptions {
  /** Length of a coach with the gap behind it, and of the engine in front. */
  coach: number;
  engine: number;
  /** Speed of the other train over the ground; our own comes on top. */
  speed: number;
  /** Coaches for a clear of 1, 2, 3 and 4 lines. */
  coaches: readonly number[];
  /** Most coaches a train can have. */
  longest: number;
}

export interface Train {
  /** Running (a train that has left waits for its next journey). */
  active: boolean;
  /** x of its front end. */
  head: number;
  coaches: number;
  /** Counts the trains, so that each has its own windows lit. */
  number: number;
  /** Seconds since it set out. */
  age: number;
}

/** Coaches a clear of so many lines sends past. */
export function coachesFor(lines: number, options: Pick<TrafficOptions, 'coaches' | 'longest'>): number {
  const table = options.coaches;
  const i = Math.min(table.length, Math.max(1, Math.round(lines))) - 1;
  return Math.min(options.longest, table[i] ?? 0);
}

export class Traffic {
  readonly trains: readonly [Train, Train];
  /** x beyond which nothing can be seen on the far track, to either side (it lies further off in the gorge). */
  edge = 102;
  private sent = 0;

  constructor(readonly options: TrafficOptions) {
    const parked = (): Train => ({ active: false, head: -1e5, coaches: 0, number: 0, age: 0 });
    this.trains = [parked(), parked()];
  }

  /** x of a train's last coach end. */
  rear(t: Train): number {
    return t.head + this.options.engine + t.coaches * this.options.coach;
  }

  /**
   * Sends a train of `coaches`. While the last one is still coming in, its unseen end is made
   * longer instead; while two are on the way, the call is let go. Returns whether anything came of it.
   */
  send(coaches: number): boolean {
    const o = this.options;
    if (coaches <= 0) return false;
    const entering = this.trains.find((t) => t.active && this.rear(t) > this.edge + 2);
    if (entering) {
      const longer = Math.min(o.longest, entering.coaches + Math.max(1, Math.ceil(coaches * 0.6)));
      const grown = longer > entering.coaches;
      entering.coaches = longer;
      return grown;
    }
    const free = this.trains.find((t) => !t.active);
    if (!free) return false;
    free.active = true;
    free.coaches = Math.min(o.longest, Math.round(coaches));
    free.head = this.edge;
    free.number = ++this.sent;
    free.age = 0;
    return true;
  }

  /** Lets `dt` seconds pass at our own speed `own`. */
  step(dt: number, own: number): void {
    for (const t of this.trains) {
      if (!t.active) continue;
      t.head -= (this.options.speed + own) * dt;
      t.age += dt;
      if (this.rear(t) < -this.edge) {
        t.active = false;
        t.head = -1e5;
      }
    }
  }

  get busy(): boolean {
    return this.trains[0].active || this.trains[1].active;
  }
}
