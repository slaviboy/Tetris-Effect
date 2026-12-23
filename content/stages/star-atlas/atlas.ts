import { Vector4 } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { constellationById, type Constellation } from './catalogue';
import { addScaled3, angleBetween, placeAt, plateOf, smooth, starOnPlate, type Plate, type Vec3 } from './celestial';
import type { Director, DirectorInput } from './director';
import { Pen, inkByProgress, script, type PenHand, type PenPace, type PenScript, type StretchInput } from './pen';
import { cast, ease, type Sky, type V4 } from './shared';
import { frameUniforms, seeded, type EnvFrame } from '@prismfall/sdk';

/**
 * The atlas as a thing that happens: which constellations there are and where, what the two pens (one
 * on each side of the board) have drawn of them, how far the run has gilded them, and which of them has
 * been brought forward for its beast.
 *
 * It holds the run's story in one place, so that the layers that draw it (lines, stars, beasts, grid)
 * cannot disagree. It is stepped once a frame by whichever layer comes first (shared.ts).
 */

export interface FigurePlan {
  readonly id: string;
  /** Its place in the sky: the middle, degrees from the view axis and above the horizontal. */
  readonly azimuth: number;
  readonly elevation: number;
  /** Degrees it is turned anticlockwise from north-up. */
  readonly roll: number;
  /** Apparent degrees for one true degree, at its place and when it is brought forward for its beast. */
  readonly scale: number;
  readonly near: number;
  /** Where it is brought to (degrees outward and up), if not to the common place. */
  readonly front?: readonly [number, number] | undefined;
  /** Share of the run (0..1) by which the pen has finished it at the latest. */
  readonly at: number;
}

export interface Figure {
  readonly plan: FigurePlan;
  readonly constellation: Constellation;
  readonly plate: Plate;
  readonly side: 0 | 1;
  /** Its place among all figures, and in the drawing order of its side's pen. */
  readonly index: number;
  readonly order: number;
  /** Its stars at its place in the sky (sky space), in the catalogue's order. */
  readonly stars: readonly Vec3[];
  /** The whole way it is moved to stand in front. */
  readonly forward: Vec3;
}

export interface AtlasOptions {
  readonly figures: readonly FigurePlan[];
  /** Units from the eye to the constellations in their places. */
  readonly distance: number;
  /** Where a constellation is brought to for its beast: degrees outward and up. */
  readonly front: readonly [number, number];
  readonly hand: PenHand;
  readonly pace: PenPace;
  /** How the others give way while one is in front: share of their light kept. */
  readonly giveWay: number;
  /** Seconds in which the gilding of the whole sky follows the run. */
  readonly gildSeconds: number;
  readonly seed: number;
  readonly reducedMotion: boolean;
}

/** The figures in their places (pure: the tests use it without a world). */
export function placeFigures(plans: readonly FigurePlan[], distance: number, front: readonly [number, number]): Figure[] {
  const orders: [number, number] = [0, 0];
  return plans.map((plan, index) => {
    const constellation = constellationById(plan.id);
    const plate = plateOf(constellation, { azimuth: plan.azimuth, elevation: plan.elevation, roll: plan.roll, scale: plan.scale, distance });
    const side: 0 | 1 = plan.azimuth < 0 ? 0 : 1;
    const [out, up] = plan.front ?? front;
    // Brought nearer as a whole until it is as large as it should be: the plate is moved, never changed.
    const place = placeAt(out * (side === 0 ? -1 : 1), up, (distance * plan.scale) / Math.max(plan.scale, plan.near));
    return { plan, constellation, plate, side, index, order: orders[side]++, stars: constellation.stars.map((s) => starOnPlate(plate, s)), forward: addScaled3(place, plate.origin, -1) };
  });
}

/** One pen's work: the stretches of its figures in order, with their lengths as the viewer sees them. */
export function stretchesOf(figures: readonly Figure[], side: 0 | 1): { inputs: StretchInput[]; ends: { figure: Figure; from: number; to: number }[] } {
  const inputs: StretchInput[] = [];
  const ends: { figure: Figure; from: number; to: number }[] = [];
  for (const f of figures) {
    if (f.side !== side) continue;
    const at = (name: string): number => {
      const i = f.constellation.stars.findIndex((s) => s.name === name);
      if (i < 0) throw new Error(`${f.constellation.name} has no star "${name}"`);
      return i;
    };
    f.constellation.strokes.forEach((names, stroke) => {
      for (let i = 1; i < names.length; i++) {
        const from = at(names[i - 1] as string);
        const to = at(names[i] as string);
        inputs.push({ figure: f.order, stroke, length: angleBetween(f.stars[from] as Vec3, f.stars[to] as Vec3) });
        ends.push({ figure: f, from, to });
      }
    });
  }
  return { inputs, ends };
}

/** Marks of the run at which the atlas gains a stage; what was drawn by then is gilded. */
export const STAGES = [0.2, 0.4, 0.6, 0.8] as const;

/** Ink time up to which the lines are gold at this point of the run. */
export function gildByProgress(s: PenScript, arrivals: readonly number[], progress: number): number {
  // Up to each stage's mark, what the run owed at the mark before it turns to gold.
  let earned = 0;
  let before = 0;
  for (const mark of STAGES) {
    const w = smooth(before, mark, progress);
    earned = Math.max(earned, w * inkByProgress(s, arrivals, before));
    before = mark;
  }
  return progress >= 0.95 ? s.total : Math.max(earned, smooth(0.8, 0.95, progress) * s.total);
}

/** The run as a share 0..1: its own progress, or (in a game without a goal, or without a game) the light it has. */
export function runShare(progress: number, daylight: number): number {
  if (progress > 1e-3) return Math.min(1, progress);
  if (daylight > 0.985) return 1;
  // Daylight is a smoothstep of the run's first six tenths; this turns it round.
  const d = Math.min(1, Math.max(0, daylight));
  return 0.6 * (0.5 - Math.sin(Math.asin(1 - 2 * d) / 3));
}

/** What the atlas needs to know about its beasts: who belongs to which figure, and how each walks. */
export interface Company {
  readonly director: Director;
  /** Index of each beast's figure. */
  readonly figure: readonly number[];
  /** Units a second (sky space) at which each beast walks when it takes its few steps. */
  readonly walk: readonly Vec3[];
  /** What a constellation keeps of its light while its beast is out running. */
  readonly vacant: number;
}

/** By how much the light has to fall for it to be a new run and not the glow of a clear dying away. */
const NIGHTFALL = 0.42;

export class Atlas {
  readonly figures: readonly Figure[];
  readonly options: AtlasOptions;
  readonly scripts: readonly [PenScript, PenScript];
  readonly pens: readonly [Pen, Pen];
  private readonly arrivals: readonly [readonly number[], readonly number[]];
  /** Set by the beasts layer. */
  company: Company | null = null;
  /** Where each figure has been moved to, and how much of its light it keeps (one entry a figure). */
  readonly shifts: Vector4[];
  readonly shiftArray: { element(i: unknown): V4 };
  readonly u = {
    /** Ink time drawn and dry: left pen (xy) and right pen (zw). */
    ink: uniform(new Vector4()),
    /** Ink time gilded (xy: left, right) and how much of the drawing stands (zw). */
    leaf: uniform(new Vector4(0, 0, 1, 1)),
  };
  /** Share of the way a constellation comes forward (a third under reduced motion). */
  readonly reach: number;
  /** 0..1: the run so far. */
  share = 1;
  private lastProgress = 0;
  private lastDay = 1;
  private peak = 0;
  private started = false;

  constructor(options: AtlasOptions) {
    this.options = options;
    this.reach = options.reducedMotion ? 0.33 : 1;
    this.figures = placeFigures(options.figures, options.distance, options.front);
    const random = seeded(options.seed);
    const pen = (side: 0 | 1): PenScript => script(stretchesOf(this.figures, side).inputs, this.figures.filter((f) => f.side === side).length, options.hand, random);
    this.scripts = [pen(0), pen(1)];
    this.pens = [new Pen(this.scripts[0], options.pace), new Pen(this.scripts[1], options.pace)];
    const due = (side: 0 | 1): number[] => this.figures.filter((f) => f.side === side).map((f) => f.plan.at);
    this.arrivals = [due(0), due(1)];
    this.shifts = this.figures.map(() => new Vector4(0, 0, 0, 1));
    this.shiftArray = cast<{ element(i: unknown): V4 }>(uniformArray(this.shifts, 'vec4'));
  }

  /** Has the pen finished this figure? */
  drawn(figure: number): boolean {
    const f = this.figures[figure];
    return f ? this.pens[f.side].has(f.order) : false;
  }

  /** What the director is told: which constellations are finished, and how busy the sky may be. */
  readonly stage: DirectorInput = {
    ready: (beast: number): boolean => frameUniforms.worldEvents.value > 0.25 && this.drawn(this.company?.figure[beast] ?? -1),
    busy: 0,
  };

  /** Lines were cleared: both pens go on. */
  clear(lines: number): void {
    for (const p of this.pens) p.clear(lines);
  }

  private newRun(): void {
    for (const p of this.pens) p.restart();
    this.company?.director.reset();
  }

  /** The first frame: whatever the run has earned by now already stands there. */
  private begin(share: number, sky: Sky): void {
    this.started = true;
    for (const side of [0, 1] as const) {
      const p = this.pens[side];
      if (share >= 1) {
        p.complete();
        p.gilded = p.script.total;
      } else {
        p.wash = 0;
        p.drawn = Math.max((p.script.finished[0] ?? 0) * this.options.pace.begun, inkByProgress(p.script, this.arrivals[side], share));
        p.dry = p.drawn;
        p.gilded = gildByProgress(p.script, this.arrivals[side], share);
      }
    }
    sky.u.gild.value = share;
  }

  step(frame: EnvFrame, sky: Sky): void {
    const g = frame.game;
    const day = g.daylight ?? 1;
    const dt = frame.dt;
    const playing = g.progress > 1e-3;
    const share = runShare(g.progress, day);
    const falling = day < this.lastDay - 1e-6;
    if (!this.started) this.begin(share, sky);
    // A new run: its progress is back at the beginning, or the light has gone back to the night.
    else if (g.progress < this.lastProgress - 0.02 || (!playing && this.peak - day > NIGHTFALL)) {
      this.newRun();
      this.peak = 0;
    }
    if (!falling) this.peak = Math.max(this.peak, day);
    this.lastProgress = g.progress;
    this.lastDay = day;
    this.share = share;

    // While the light of the last run (or of the menus) is still going out it says nothing about this
    // one, which starts from the beginning: with its first figure, in chalk.
    const earned = playing || !falling ? share : 0;
    for (const side of [0, 1] as const) {
      const p = this.pens[side];
      p.owe(inkByProgress(p.script, this.arrivals[side], earned));
      p.update(dt, gildByProgress(p.script, this.arrivals[side], earned));
    }
    const [a, b] = this.pens;
    this.u.ink.value.set(a.drawn, a.dry, b.drawn, b.dry);
    this.u.leaf.value.set(a.gilded, b.gilded, a.wash, b.wash);
    sky.u.gild.value = ease(sky.u.gild.value, share, dt, falling ? 1.5 : this.options.gildSeconds);

    // Who stands in front, how far it has walked with its constellation, and how the others give way.
    const company = this.company;
    if (company) {
      (this.stage as { busy: number }).busy = Math.min(1, 0.5 * share + 0.65 * g.heat);
      company.director.update(dt, this.stage);
    }
    for (const f of this.figures) {
      const s = this.shifts[f.index] as Vector4;
      s.set(0, 0, 0, 1);
      if (!company) continue;
      const act = company.director.acts[f.side];
      // The one in front, and one that may still be on its way home: each moves its own constellation,
      // and the others give way to whichever is further out.
      let own = 0;
      let others = 0;
      for (let k = 0; k < 2; k++) {
        const beast = k === 0 ? act.front : act.leaving;
        if (beast < 0) continue;
        const near = smooth(0, 1, k === 0 ? act.near : act.left);
        if (company.figure[beast] !== f.index) {
          others = Math.max(others, near);
          continue;
        }
        own = Math.max(own, near);
        const walk = company.walk[beast] as Vec3;
        const t = k === 0 ? act.walked : act.strayed;
        s.x += (f.forward[0] * this.reach + walk[0] * t) * near;
        s.y += (f.forward[1] * this.reach + walk[1] * t) * near;
        s.z += (f.forward[2] * this.reach + walk[2] * t) * near;
      }
      s.w = 1 - (1 - this.options.giveWay) * Math.max(0, others - own);
      // Its beast is out: the lines it left are dim until the gold comes home into them.
      if (act.run > 0 && company.figure[act.beast] === f.index) s.w *= 1 - (1 - company.vacant) * smooth(0, 0.14, act.run) * (1 - smooth(0.15, 0.75, act.scatter));
    }
  }
}
