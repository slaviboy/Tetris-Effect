import { beforeEach, describe, expect, it } from 'vitest';
import { frameUniforms, seeded, type EnvFrame, type EnvironmentContext } from '@prismfall/sdk';
import { Atlas, gildByProgress, runShare, stretchesOf } from './atlas';
import { Director, type Timing } from './director';
import { atlasSchema, lineDots, starTimes } from './figures';
import { Sky } from './shared';
import stage from './stage.json';

/** The run as the atlas lives it: what is drawn, gilded and brought forward from the first frame to the last. */
const layers = (stage as unknown as { environment: { layers: { id: string; params: unknown }[] } }).environment.layers;
const params = atlasSchema.parse(layers.find((l) => l.id === 'figures')?.params);
const TIMING: Timing = { first: [1, 13], rise: 3, sink: 4, gather: 4.5, dissolve: 4.5, stand: [9, 14], walk: 6, rest: [3, 6], clear: 1.8, call: 1.4, run: 6.5, cooldown: 14 };

function made(reducedMotion = false): { atlas: Atlas; sky: Sky; play: (seconds: number, progress: number, daylight: number, dt?: number) => void } {
  const atlas = new Atlas({ figures: params.figures, distance: params.distance, front: params.front, hand: params.pen, pace: params.pace, giveWay: params.giveWay, gildSeconds: params.gildSeconds, seed: params.seed, reducedMotion });
  const sky = new Sky({} as EnvironmentContext);
  sky.atlas = atlas;
  // Leo and Ursa Major on the left, Pegasus on the right.
  const figure = ['leo', 'ursa-major', 'pegasus'].map((id) => atlas.figures.findIndex((f) => f.plan.id === id));
  atlas.company = { director: new Director(figure.map((f) => ({ side: atlas.figures[f]?.side ?? 0, runs: true })), TIMING, seeded(9)), figure, walk: figure.map(() => [0.4, 0, 0.1] as const), vacant: 0.3 };
  let time = 100;
  return {
    atlas,
    sky,
    play(seconds, progress, daylight, dt = 1 / 30) {
      for (let t = 0; t < seconds; t += dt) {
        time += dt;
        sky.step({ time, dt, presence: 1, game: { danger: 0, combo: 0, backToBack: false, level: 1, clearPulse: 0, progress, heat: 0, clearWave: 0, stackHeight: 0.3, pieceX: 0, daylight } } as unknown as EnvFrame);
      }
    },
  };
}

beforeEach(() => {
  frameUniforms.worldEvents.value = 1;
});

describe('the atlas through a run', () => {
  it('stands complete and gilded in the menus', () => {
    const { atlas, sky, play } = made();
    play(0.5, 0, 1);
    for (const side of [0, 1] as const) {
      expect(atlas.pens[side].figures).toBe(5);
      expect(atlas.pens[side].gilded).toBeCloseTo(atlas.pens[side].script.total, 3);
    }
    expect(sky.u.gild.value).toBeCloseTo(1, 2);
  });

  it('begins a run with one figure on the left, in chalk', () => {
    const { atlas, sky, play } = made();
    play(4, 0, 0);
    expect(atlas.pens[0].figures).toBe(1);
    expect(atlas.pens[1].figures).toBe(0);
    expect(atlas.pens[1].drawn).toBeGreaterThan(0);
    expect(atlas.pens[0].gilded).toBeCloseTo(0, 1);
    expect(sky.u.gild.value).toBeLessThan(0.05);
  });

  it('adds figures at every stage and gilds them; night and day are not the same sheet', () => {
    const { atlas, sky, play } = made();
    play(2, 0, 0);
    let figures = 0;
    let gild = -1;
    for (const [progress, day] of [[0.02, 0.01], [0.21, 0.3], [0.41, 0.75], [0.61, 1], [0.82, 1]] as const) {
      play(16, progress, day);
      const now = atlas.pens[0].figures + atlas.pens[1].figures;
      expect(now, `at ${progress}`).toBeGreaterThan(figures);
      expect(sky.u.gild.value, `at ${progress}`).toBeGreaterThan(gild);
      figures = now;
      gild = sky.u.gild.value;
    }
    expect(figures).toBe(10);
    play(16, 0.97, 1);
    expect(atlas.pens[0].gilded).toBeCloseTo(atlas.pens[0].script.total, 1);
  });

  it('goes on by the lines that are cleared, more for more', () => {
    const gain = (lines: number): number => {
      const { atlas, play } = made();
      play(6, 0.01, 0);
      const before = atlas.pens[0].drawn;
      atlas.clear(lines);
      play(14, 0.01, 0);
      return atlas.pens[0].drawn - before;
    };
    expect(gain(1)).toBeGreaterThan(0.5);
    expect(gain(4)).toBeGreaterThan(gain(1) * 2.5);
  });

  it('is wiped for a new run, whether the light falls from the menus or the progress falls back', () => {
    const { atlas, play } = made();
    play(1, 0, 1);
    // The game starts: the light goes out over some seconds, a little in every frame.
    for (let day = 1; day > 0.001; day *= 0.98) play(1 / 60, 0, day);
    // While it did, the first figure was drawn, in chalk, and its beast is on its feet already.
    expect(atlas.pens[0].figures).toBe(1);
    expect(atlas.pens[0].gilded).toBeLessThan(0.01);
    expect(atlas.company?.director.acts[0].phase).toBe('stand');
    play(3, 0, 0);
    expect(atlas.pens[0].figures).toBeLessThanOrEqual(1);
    expect(atlas.pens[1].figures).toBe(0);
    play(30, 0.6, 1);
    const many = atlas.pens[0].figures;
    expect(many).toBeGreaterThanOrEqual(3);
    play(4, 0, 0);
    expect(atlas.pens[0].figures).toBeLessThanOrEqual(1);
  });

  it('does not take the glow of a landing for the end of the light', () => {
    const { atlas, play } = made();
    play(5, 0, 0);
    const drawn = atlas.pens[0].drawn;
    play(0.3, 0, 0.3);
    play(1.5, 0, 0);
    expect(atlas.pens[0].drawn).toBeGreaterThanOrEqual(drawn - 1e-6);
    expect(atlas.pens[0].wash).toBe(1);
  });
});

describe('the constellation of a living beast', () => {
  it('is brought forward as a whole, the others giving way, and goes back to its place', () => {
    const { atlas, play } = made();
    const leo = atlas.figures.findIndex((f) => f.plan.id === 'leo');
    const bear = atlas.figures.findIndex((f) => f.plan.id === 'ursa-major');
    play(9, 0, 0);
    const s = atlas.shifts[leo];
    const f = atlas.figures[leo];
    expect(atlas.company?.director.acts[0].phase).toBe('stand');
    for (const [axis, v] of [s?.x, s?.y, s?.z].entries()) expect(v).toBeCloseTo(f?.forward[axis] ?? 0, 2);
    expect(s?.w).toBe(1);
    expect(atlas.shifts[bear]?.w).toBeCloseTo(params.giveWay, 2);
    // Until it comes apart and has gone home.
    let back = false;
    for (let i = 0; i < 400 && !back; i++) {
      play(0.1, 0, 0);
      back = atlas.company?.director.acts[0].phase === 'away' && atlas.company.director.acts[0].near === 0;
    }
    expect(back).toBe(true);
    expect(Math.hypot(s?.x ?? 1, s?.y ?? 1, s?.z ?? 1)).toBeCloseTo(0, 6);
    expect(atlas.shifts[bear]?.w).toBeCloseTo(1, 6);
  });

  it('comes forward a third as far under reduced motion', () => {
    const { atlas, play } = made(true);
    const leo = atlas.figures.findIndex((f) => f.plan.id === 'leo');
    play(9, 0, 0);
    const f = atlas.figures[leo];
    expect(Math.abs(atlas.shifts[leo]?.z ?? 99)).toBeLessThanOrEqual(Math.abs(f?.forward[2] ?? 0) * 0.34 + 1);
  });

  it('stays asleep when world events are off', () => {
    frameUniforms.worldEvents.value = 0;
    const { atlas, play } = made();
    play(30, 0, 0);
    expect(atlas.company?.director.acts.every((a) => a.beast < 0)).toBe(true);
    expect(atlas.company?.director.quad(atlas.stage)).toBeNull();
  });
});

describe('a QUAD', () => {
  it('sends a beast out of its constellation, whose lines stay behind, dim, until the gold comes home', () => {
    const { atlas, play } = made();
    const leo = atlas.figures.findIndex((f) => f.plan.id === 'leo');
    play(9, 0, 0);
    expect(atlas.shifts[leo]?.w).toBe(1);
    expect(atlas.company?.director.quad(atlas.stage)).toBe(0);
    let least = 1;
    let ran = 0;
    for (let i = 0; i < 1500 && (i < 60 || atlas.company?.director.acts[0].phase !== 'away'); i++) {
      play(1 / 60, 0, 0, 1 / 60);
      if (atlas.company?.director.acts[0].phase === 'run') ran++;
      least = Math.min(least, atlas.shifts[leo]?.w ?? 1);
    }
    expect(ran / 60).toBeGreaterThan(TIMING.run - 0.1);
    expect(least).toBeCloseTo(0.3, 2);
    expect(atlas.shifts[leo]?.w).toBeCloseTo(1, 3);
  });

  it('never makes a constellation jump, however many of them come, and whatever it interrupts', () => {
    const { atlas, play } = made();
    play(2, 0.3, 0.5);
    const random = seeded(4);
    const before = atlas.shifts.map((s) => [s.x, s.y, s.z, s.w] as const);
    const speeds: (readonly [number, number, number] | null)[] = atlas.shifts.map(() => null);
    let calls = 0;
    let fastest = 0;
    let hardest = 0;
    for (let i = 0; i < 60 * 150; i++) {
      if (random() < 1 / 220) {
        atlas.company?.director.quad(atlas.stage);
        calls++;
      }
      if (random() < 1 / 1500) atlas.company?.director.dismissAll();
      play(1 / 60, 0.3, 0.5, 1 / 60);
      atlas.shifts.forEach((s, k) => {
        const [x, y, z, w] = before[k] as readonly [number, number, number, number];
        const now = [s.x - x, s.y - y, s.z - z] as const;
        const was = speeds[k] ?? now;
        fastest = Math.max(fastest, Math.hypot(...now));
        hardest = Math.max(hardest, Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]));
        expect(Math.abs(s.w - w), `${atlas.figures[k]?.plan.id} in frame ${i}`).toBeLessThan(0.05);
        before[k] = [s.x, s.y, s.z, s.w];
        speeds[k] = now;
      });
    }
    expect(calls).toBeGreaterThan(20);
    // The whole way forward is some 150 units: in 1.4 seconds for one that is called, and with a soft start.
    expect(fastest).toBeGreaterThan(1);
    expect(fastest).toBeLessThan(3.6);
    expect(hardest).toBeLessThan(0.4);
  });
});

describe('the drawing', () => {
  it('has a dot for every moment of the pen, on the line it belongs to', () => {
    const { atlas } = made();
    const total = (side: 0 | 1): number => atlas.scripts[side].total;
    for (const side of [0, 1] as const) {
      const d = lineDots(atlas.figures, side, atlas.scripts[side], params.line, 3000, seeded(2));
      expect(d.sizes.length).toBeGreaterThan(2500);
      expect(d.sizes.length).toBeLessThan(3500);
      for (let i = 0; i < d.sizes.length; i++) {
        const f = atlas.figures[d.extra[i * 4] as number];
        expect(f?.side).toBe(side);
        const t = d.extra[i * 4 + 1] as number;
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThan(total(side) + 0.5);
        // Dust lies near its line; nothing lies far off.
        expect(d.extraB[i * 4 + 1] as number).toBeLessThan(8);
      }
    }
  });

  it('reaches every star no later than its figure is finished', () => {
    const { atlas } = made();
    for (const f of atlas.figures) {
      const s = atlas.scripts[f.side];
      for (const t of starTimes(atlas.figures, f, s)) {
        expect(t).toBeGreaterThanOrEqual((s.begun[f.order] ?? 0) - 1e-6);
        expect(t).toBeLessThanOrEqual((s.finished[f.order] ?? 0) + 1e-6);
      }
    }
  });

  it('draws the figures of a side one after the other', () => {
    const { atlas } = made();
    for (const side of [0, 1] as const) {
      const { inputs, ends } = stretchesOf(atlas.figures, side);
      expect(inputs).toHaveLength(ends.length);
      inputs.forEach((s, i) => {
        if (i > 0) expect(s.figure).toBeGreaterThanOrEqual(inputs[i - 1]?.figure ?? 0);
        expect(s.length).toBeGreaterThan(0);
      });
    }
  });
});

describe('the share of a run', () => {
  it('is its progress, or the light it has earned when there is no goal yet', () => {
    expect(runShare(0.4, 0)).toBe(0.4);
    expect(runShare(0, 0)).toBeCloseTo(0, 9);
    expect(runShare(0, 1)).toBe(1);
    // Daylight at half is a run at three tenths.
    expect(runShare(0, 0.5)).toBeCloseTo(0.3, 6);
    let last = -1;
    for (let d = 0; d < 0.98; d += 0.01) {
      const s = runShare(0, d);
      expect(s).toBeGreaterThan(last);
      last = s;
    }
  });

  it('turns to gold only what the run has passed, and all of it by the end', () => {
    const { atlas } = made();
    const s = atlas.scripts[0];
    const due = atlas.figures.filter((f) => f.side === 0).map((f) => f.plan.at);
    let last = -1;
    for (let p = 0; p <= 1.0001; p += 0.01) {
      const g = gildByProgress(s, due, p);
      expect(g).toBeGreaterThanOrEqual(last - 1e-9);
      expect(g).toBeLessThanOrEqual(s.total + 1e-9);
      last = g;
    }
    expect(gildByProgress(s, due, 0.05)).toBeLessThan((s.finished[0] ?? 0) * 0.3);
    expect(gildByProgress(s, due, 1)).toBeCloseTo(s.total, 6);
  });
});
