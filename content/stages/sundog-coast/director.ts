import { ARCS, levels, smooth, type Arc, type ArcLevels } from './optics';

/**
 * What the display does over a run, in plain numbers: which arcs have arrived, how the light climbs,
 * and how the whole display unfolds after a QUAD. No three.js here; shared.ts copies the result into
 * the uniforms once a frame.
 */

/** How an arc answers a clear: from how many lines on, when it starts, how long it grows and how long it takes to leave (seconds). */
interface Unfolding {
  readonly lines: number;
  readonly delay: number;
  readonly grow: number;
  readonly fade: number;
}

/**
 * The order of the set piece. The sundogs kindle first, the parhelic circle runs out of them, the
 * ring closes around the light, then the outer air takes colour and the great ring stands up from the
 * horizon. One line shows the first step of it, two and three the next ones, a QUAD all of it.
 */
export const UNFOLDING: Readonly<Record<Arc, Unfolding>> = {
  dogs: { lines: 1, delay: 0, grow: 2.4, fade: 5 },
  circle: { lines: 2, delay: 0.8, grow: 3.2, fade: 6 },
  halo22: { lines: 3, delay: 1.7, grow: 3.4, fade: 7 },
  pillar: { lines: 3, delay: 2.6, grow: 2, fade: 6 },
  tangent: { lines: 4, delay: 3.6, grow: 2.4, fade: 6 },
  lateral: { lines: 4, delay: 4.4, grow: 3.4, fade: 7 },
  halo46: { lines: 4, delay: 5.4, grow: 4.2, fade: 8 },
  cza: { lines: 4, delay: 7.4, grow: 2.4, fade: 7 },
};

/** Seconds until everything `lines` calls is complete. */
export const unfoldingTime = (lines: number): number => ARCS.reduce((t, a) => (UNFOLDING[a].lines <= lines ? Math.max(t, UNFOLDING[a].delay + UNFOLDING[a].grow) : t), 0);

/** Run progress (0..1) at which each arc that is not there from the start arrives. */
export interface Arrivals {
  readonly circle: number;
  readonly cza: number;
  readonly lateral: number;
  readonly halo46: number;
}

/**
 * How far on the run is, 0..1. Runs without a goal have no progress, but they earn daylight all the
 * same, so the light's own path to noon (reached at 0.6) stands in for it, and once it is day the
 * rest follows by itself in `settled` 0..1 (this is what the menus show).
 */
export function runOf(progress: number, daylight: number, settled: number): number {
  const d = Math.min(1, Math.max(0, daylight));
  // The inverse of the smoothstep the light follows.
  const earned = 0.6 * (0.5 - Math.sin(Math.asin(1 - 2 * d) / 3));
  return Math.min(1, Math.max(progress, earned + 0.4 * settled));
}

/** What of an arc is always there at this point of the run, 0..1. */
export function steadyOf(arc: Arc, run: number, at: Arrivals): number {
  const arrive = (from: number, most: number): number => most * smooth(from - 0.02, from + 0.13, run);
  switch (arc) {
    // Never all of an arc: the rest of its light belongs to the clears.
    case 'halo22':
      return 0.5 + 0.2 * smooth(0, 0.6, run);
    case 'dogs':
      return 0.65 + 0.2 * smooth(0, 0.6, run);
    case 'pillar':
      return 0.4 + 0.3 * smooth(0.05, 0.5, run);
    case 'tangent':
      return 0.35 + 0.25 * smooth(0.2, 0.6, run);
    case 'circle':
      return arrive(at.circle, 0.55);
    case 'cza':
      return arrive(at.cza, 0.55);
    case 'lateral':
      return arrive(at.lateral, 0.45);
    case 'halo46':
      return arrive(at.halo46, 0.5);
  }
}

export interface DirectorOptions {
  readonly arrivals: Arrivals;
  /** Seconds the complete display stays after a QUAD before it fades. */
  readonly hold: number;
  /** Speed of the unfolding (1: complete in about ten seconds). */
  readonly tempo: number;
  /** Light the set piece adds to each arc (1: as much again as a full arc has). */
  readonly strength: number;
}

/** Share of the set piece's light that a clear of 1, 2, 3 lines brings. */
const SHARE = [0, 0.5, 0.65, 0.8, 1] as const;
/** The most a second QUAD inside the first adds on top. */
const RICHER = 0.35;

export class HaloDirector {
  readonly arcs: ArcLevels = levels(0);
  /** The run as the arcs see it: eased, so that nothing steps when a clear moves the progress on. */
  run = -1;
  private clock = 0;
  private settled = 0;
  private readonly state = Object.fromEntries(ARCS.map((a) => [a, { begin: Infinity, until: -Infinity, wanted: 0 }])) as Record<Arc, { begin: number; until: number; wanted: number }>;

  constructor(private readonly o: DirectorOptions) {}

  /** A clear of `lines` (4 for a perfect clear); `comfort` 0..1 tones its light down. */
  clear(lines: number, comfort = 1): void {
    const n = Math.min(4, Math.max(1, Math.round(lines)));
    const light = (SHARE[n] as number) * this.o.strength * comfort;
    const complete = unfoldingTime(n) / this.o.tempo;
    const hold = n >= 4 ? this.o.hold : 0.8 + 0.5 * n;
    for (const a of ARCS) {
      const u = UNFOLDING[a];
      if (u.lines > n) continue;
      const s = this.state[a];
      const idle = s.begin === Infinity;
      if (idle) s.begin = this.clock + u.delay / this.o.tempo;
      // A QUAD inside another's display keeps it standing and makes it richer.
      s.wanted = idle ? light : n >= 4 ? Math.min(light + RICHER * comfort, Math.max(light, s.wanted + 0.2 * comfort)) : Math.max(s.wanted, light);
      s.until = Math.max(s.until, this.clock + complete + hold);
    }
  }

  /** 0 (nothing) .. 1 (the complete display of a QUAD): how much of the set piece stands. */
  get complete(): number {
    const a = this.arcs.halo46;
    return Math.min(1, (a.extra / Math.max(1e-6, this.o.strength)) * a.unfold);
  }

  update(dt: number, s: { readonly progress: number; readonly daylight: number }): void {
    this.clock += dt;
    const resting = s.daylight > 0.98 && s.progress <= 0;
    this.settled = Math.min(1, Math.max(0, this.settled + (resting ? dt / 25 : -dt / 4)));
    const run = runOf(s.progress, s.daylight, smooth(0, 1, this.settled));
    this.run = this.run < 0 ? run : this.run + (run - this.run) * (1 - Math.exp(-dt / 3));
    for (const a of ARCS) {
      const level = this.arcs[a];
      const c = this.state[a];
      const u = UNFOLDING[a];
      level.steady = steadyOf(a, this.run, this.o.arrivals);
      if (this.clock < c.begin) continue;
      if (this.clock < c.until) {
        level.extra += (c.wanted - level.extra) * (1 - Math.exp(-dt / 0.9));
        level.unfold = Math.min(1, level.unfold + (dt * this.o.tempo) / u.grow);
      } else {
        level.extra = Math.max(0, level.extra - (dt * Math.max(c.wanted, 0.05)) / u.fade);
        if (level.extra === 0) {
          level.unfold = 0;
          c.begin = Infinity;
        }
      }
    }
  }
}

/** The set piece's light under the comfort settings: world events (1 full, 0.5 calm, 0 none) and flash reduction. */
export const comfortOf = (worldEvents: number, flashLimit: number): number => (0.3 + 0.7 * Math.min(1, Math.max(0, worldEvents))) * (0.65 + 0.35 * Math.min(1, Math.max(0, flashLimit)));
