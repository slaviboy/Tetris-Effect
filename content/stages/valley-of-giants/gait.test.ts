import { describe, expect, it } from 'vitest';
import { FEET, Followed, Planted, Treads, Walk, feetOf, footAt, footfalls, printMoment, printPlace, strollPace, strolled, trunkLength, type FootState, type Footfall, type PathPoint, type WalkState } from './gait';
import { gaitOf, herds, planOf } from './herds';
import stage from './stage.json';
import { CALM_CONE, azimuthOf, createValley, distanceOf } from './valley';

const layer = stage.environment.layers.find((l) => l.type === 'giantsHerds');
const params = herds.schema.parse(layer?.params);
const walking = params.herds.flatMap((herd) => herd.animals.map((_, i) => ({ name: `${herd.id} ${i + 1}`, herd, speed: herd.speed, stroll: herd.stroll, walk: new Walk(planOf(herd, i)), gait: gaitOf(herd, i) })));
/** The hunter is sent past by its model's layer; here it goes such a way on its own two feet. */
const hunter = { name: 'the hunter', speed: 8, stroll: 0, walk: new Walk({ position: [-70, 0, -90], via: [], to: [-20, 0, 60], closed: false, smooth: false, speed: 8, phase: 0, fade: 0.05, stops: [], ease: 1 }), gait: params.follow!.gait };
const everyone = [...walking, hunter];
const onFour = everyone.filter((w) => w.gait.legs !== 2);

const newState = (): WalkState => ({ covered: 0, distance: 0, pace: 0, round: 0, shown: 0 });
const newPoint = (): PathPoint => ({ x: 0, z: 0, hx: 0, hz: 1 });
const newFoot = (): FootState => ({ x: 0, z: 0, lift: 0, planted: true });
const [leftHind, leftFore, rightHind, rightFore] = [0, 1, 2, 3];

describe('the footfalls of the herds', () => {
  it('come in the order of a heavy walk: left hind, left fore, right hind, right fore', () => {
    expect(FEET.map((f) => f.name)).toEqual(['left hind', 'left fore', 'right hind', 'right fore']);
    for (const { name, walk, gait } of everyone) {
      const steps = footfalls(walk, gait, 2, Math.min(walk.cycle * 0.9, 40));
      expect(steps.length, name).toBeGreaterThan(8);
      // A hunter's two feet simply take turns.
      for (let i = 1; i < steps.length; i++) expect(steps[i]!.foot, `${name}, step ${i}`).toBe((steps[i - 1]!.foot + 1) % feetOf(gait).length);
    }
  });

  it('are evenly spaced, a quarter of a stride apart, but for the wandering of its pace', () => {
    const { herd, gait, walk } = walking.find((w) => w.herd.id === 'titans')!;
    const beat = gait.stride / herd.speed / 4;
    // Between two halts, that is.
    const steps = footfalls(new Walk({ ...walk.plan, stops: [] }), gait, 0, 60);
    for (let i = 1; i < steps.length; i++) expect(Math.abs((steps[i]!.time - steps[i - 1]!.time) / beat - 1)).toBeLessThan(herd.stroll * 1.2 + 1e-3);
    const even = footfalls(new Walk({ ...walk.plan, stops: [], stroll: 0 }), gait, 0, 60);
    for (let i = 1; i < even.length; i++) expect(even[i]!.time - even[i - 1]!.time).toBeCloseTo(beat, 3);
  });

  it('set the hind foot down close behind the print the fore foot of its side has just left', () => {
    const fore = newPoint();
    const hind = newPoint();
    const foot = newFoot();
    for (const { name, walk, gait } of onFour) {
      for (const [h, f] of [[leftHind, leftFore], [rightHind, rightFore]] as const) {
        // Some strides into the walk, on the straightest part an open path has.
        const n = Math.floor((walk.length * 0.3) / gait.stride);
        printPlace(walk, gait, FEET[f]!, n, fore);
        printPlace(walk, gait, FEET[h]!, n + gait.laps, hind);
        const gap = Math.hypot(fore.x - hind.x, fore.z - hind.z);
        expect(gap, name).toBeGreaterThan(gait.behind * 0.6);
        expect(gap, name).toBeLessThan(gait.behind * 1.4);
        // Behind it, not in front.
        expect((hind.x - fore.x) * hind.hx + (hind.z - fore.z) * hind.hz, name).toBeLessThan(0);
        // And the fore foot is on its way by then.
        const when = printMoment(gait, FEET[h]!, n + gait.laps);
        expect(footAt(walk, gait, FEET[f]!, when, foot).planted, name).toBe(false);
      }
    }
  });

  it('leave at least two feet on the ground at any moment, three most of the time', () => {
    const foot = newFoot();
    for (const { name, walk, gait } of onFour) {
      let three = 0;
      const n = 400;
      for (let i = 0; i < n; i++) {
        const covered = (3 * gait.stride * i) / n;
        const down = FEET.filter((f) => footAt(walk, gait, f, covered, foot).planted).length;
        expect(down, name).toBeGreaterThanOrEqual(2);
        if (down >= 3) three++;
      }
      // The heavier the animal, the longer three feet carry it.
      if (gait.duty >= 0.7) expect(three / n, name).toBeGreaterThan(0.75);
    }
  });

  it('hold: a planted foot does not slide, and a swinging one never jumps', () => {
    const foot = newFoot();
    const state = newState();
    for (const { name, speed, stroll, walk, gait } of everyone) {
      const dt = 1 / 60;
      const fastest = (speed * (1 + stroll) * 1.9) / (1 - gait.duty);
      const before = FEET.map(() => ({ x: Number.NaN, z: Number.NaN, planted: false }));
      // Over the end of a round as well.
      const from = Math.max(0, walk.cycle * (1 - walk.plan.phase) - 12);
      for (let t = from; t < from + 24; t += dt) {
        const s = walk.at(t, state);
        // An open path begins again at its far end: nobody is there to be seen then.
        const hidden = s.shown < 0.02;
        feetOf(gait).forEach((f, i) => {
          footAt(walk, gait, f, s.covered, foot);
          const b = before[i]!;
          const moved = Math.hypot(foot.x - b.x, foot.z - b.z);
          if (!hidden && Number.isFinite(moved)) {
            if (foot.planted && b.planted && moved > 0) expect(moved, `${name}, ${f.name} at ${t.toFixed(2)} s`).toBeLessThan(1e-6);
            expect(moved, `${name}, ${f.name} at ${t.toFixed(2)} s`).toBeLessThan(fastest * dt + 0.02);
          }
          before[i] = hidden ? { x: Number.NaN, z: Number.NaN, planted: false } : { x: foot.x, z: foot.z, planted: foot.planted };
        });
      }
    }
  });

  it('are what the world hears of, whatever the frame rate', () => {
    for (const { name, walk, gait } of [walking[0]!, walking[4]!, walking[9]!, hunter]) {
      const told: Footfall[] = [];
      const treads = new Treads(walk, gait, (foot, x, z, time, shown) => told.push({ foot, x, z, time, shown, n: 0 }));
      const from = 3;
      const to = Math.min(walk.cycle * 0.8, 45);
      // Frames of 7 to 40 ms, as they come.
      let t = from;
      for (let i = 0; t < to; i++) {
        treads.update(t);
        t += 0.007 + 0.033 * Math.abs(Math.sin(i * 1.7));
      }
      const wanted = footfalls(walk, gait, from, t).filter((s) => s.time < to - 0.05);
      const got = told.filter((s) => s.time < to - 0.05);
      expect(got.length, name).toBe(wanted.length);
      wanted.forEach((w, i) => {
        expect(got[i]!.foot, name).toBe(w.foot);
        expect(Math.hypot(got[i]!.x - w.x, got[i]!.z - w.z), name).toBeLessThan(1e-6);
        expect(Math.abs(got[i]!.time - w.time), name).toBeLessThan(0.02);
      });
    }
  });

  it('fall under an animal that something else moves, too', () => {
    const { gait } = hunter;
    const told: Footfall[] = [];
    const feet = new Followed(gait, (foot, x, z, time, shown) => told.push({ foot, x, z, time, shown, n: 0 }));
    // A model that goes straight past at 14 units a second.
    for (let t = 0; t < 6; t += 1 / 60) feet.update(-30, -80 + 14 * t, t);
    expect(told.length).toBeGreaterThan(14);
    for (let i = 1; i < told.length; i++) {
      expect(told[i]!.foot).toBe(1 - told[i - 1]!.foot);
      expect(told[i]!.z - told[i - 1]!.z).toBeCloseTo(gait.stride / 2, 2);
      expect(told[i]!.time - told[i - 1]!.time).toBeCloseTo(gait.stride / 2 / 14, 2);
      // Left foot, right foot: on either side of its line. It walks towards +z, so its left is +x.
      expect(told[i]!.x + 30).toBeCloseTo(told[i]!.foot === 0 ? gait.gauge / 2 : -gait.gauge / 2, 6);
    }
    // Out of sight and back somewhere else: no steps on the way there.
    const before = told.length;
    feet.lose();
    feet.update(40, 10, 7);
    feet.update(40, 10.1, 7.02);
    expect(told.length).toBe(before);
  });

  it('are those of its real feet, once a model shows them, at any frame rate', () => {
    for (const { name, walk, gait } of walking.slice(0, 6)) {
      const feet = feetOf(gait);
      const from = 3;
      const to = 24;
      const due = footfalls(walk, gait, from + 0.1, to - 0.6);
      expect(due.length, name).toBeGreaterThan(8);
      for (const rate of [30, 60, 144]) {
        const told: Footfall[] = [];
        const real = new Planted(feet.length, (foot, x, z, time, shown) => told.push({ foot, x, z, time, shown, n: 0 }));
        const state = newState();
        const places = new Float64Array(feet.length * 2);
        const one = newFoot();
        let before = walk.at(from - 1 / rate, state).covered;
        for (let t = from; t < to; t += 1 / rate) {
          const { covered } = walk.at(t, state);
          feet.forEach((foot, i) => {
            footAt(walk, gait, foot, covered, one);
            places.set([one.x, one.z], i * 2);
          });
          real.update(places, (covered - before) * rate, t);
          before = covered;
        }
        // The foot slows down as it lands: it is taken for down a little before it is, or a frame or two
        // after. In ground covered, for an animal that is coming to a halt sets it down ever more slowly.
        const covered = (time: number): number => walk.at(time, state).covered;
        const same = (t: Footfall, d: Footfall): boolean => t.foot === d.foot && Math.abs(covered(t.time) - covered(d.time)) < 0.08 * gait.stride + (2 * walk.plan.speed) / rate;
        for (const d of due) {
          const met = told.filter((t) => same(t, d));
          expect(met, `${name}, foot ${d.foot} at ${d.time.toFixed(2)}, ${rate} frames`).toHaveLength(1);
          expect(Math.hypot(met[0]!.x - d.x, met[0]!.z - d.z), name).toBeLessThan(0.12 * gait.stride);
        }
        // And nothing else is taken for a step, not even a foot in the air while its animal halts.
        // (One that is down as good as wholly when the animal halts is due only after the halt.)
        const all = footfalls(walk, gait, from, to + 20);
        for (const t of told) expect(all.some((d) => same(t, d)), `${name}, foot ${t.foot} at ${t.time.toFixed(2)}, ${rate} frames`).toBe(true);
      }
    }
  });

  it('do not come from a model that is set down somewhere else, or that stands', () => {
    let told = 0;
    const real = new Planted(2, () => told++);
    for (let t = 0; t < 2; t += 1 / 60) real.update([4, 5, 6, 7], 0, t);
    // Half a minute later it is on the other side of the plain.
    for (let t = 32; t < 34; t += 1 / 60) real.update([-40, 5, -42, 7], 0, t);
    real.lose();
    for (let t = 34; t < 35; t += 1 / 60) real.update([80, 5, 82, 7], 0, t);
    expect(told).toBe(0);
  });

  it('do not rain down when the clock jumps', () => {
    let told = 0;
    const one = walking[0]!;
    const treads = new Treads(one.walk, one.gait, () => told++);
    treads.update(5);
    treads.update(500);
    treads.update(2);
    expect(told).toBe(0);
  });
});

describe('a strolling animal', () => {
  it('hurries and dawdles, never turns back, and is never far from the clock', () => {
    for (const amount of [0.1, 0.3, 0.6]) for (const mood of [0, 2, 5]) {
      let before = strolled(0, amount, mood);
      for (let t = 0.05; t < 120; t += 0.05) {
        const own = strolled(t, amount, mood);
        expect(own).toBeGreaterThan(before);
        expect((own - before) / 0.05).toBeCloseTo(strollPace(t - 0.025, amount, mood), 3);
        expect(Math.abs(own - t)).toBeLessThan(amount * 3);
        before = own;
      }
    }
    expect(strolled(12.34, 0, 2)).toBe(12.34);
  });
});

describe('the herds', () => {
  const of = (id: string) => params.herds.find((h) => h.id === id)!;

  it('walk as their weight allows', () => {
    // About two units to the metre out there. The tracks of the largest tell of a metre a second, seldom of more.
    const metre = 2;
    const giant = of('titans');
    expect(giant.speed / metre).toBeGreaterThan(0.9);
    expect(giant.speed / metre).toBeLessThan(1.5);
    // Its trunk spans almost two strides, a duckbill's not one.
    expect(trunkLength(gaitOf(giant, 0)) / giant.gait.stride).toBeGreaterThan(1.5);
    // Duckbills are quicker and lighter.
    const quick = of('duckbills');
    expect(quick.speed).toBeGreaterThan(giant.speed * 1.5);
    expect(quick.weight).toBeLessThan(giant.weight * 0.6);
    const beat = (h: typeof giant): number => h.gait.stride / h.speed;
    expect(beat(quick)).toBeLessThan(beat(giant));
  });

  it('do not march: no two of a herd set their feet down together for long', () => {
    for (const herd of params.herds) {
      const all = walking.filter((w) => w.herd === herd);
      for (let i = 1; i < all.length; i++) {
        const a = footfalls(all[i - 1]!.walk, all[i - 1]!.gait, 5, 65).map((s) => s.time);
        const b = footfalls(all[i]!.walk, all[i]!.gait, 5, 65).map((s) => s.time);
        const together = a.filter((t) => b.some((s) => Math.abs(s - t) < 0.03)).length;
        expect(together / Math.max(1, a.length), `${herd.id} ${i}`).toBeLessThan(0.6);
      }
    }
  });

  it('go rounds that cannot meet: nobody walks through anybody, for a quarter of an hour', () => {
    const state = newState();
    const places = walking.map(() => newPoint());
    const there = walking.map(() => 0);
    const LENGTHS = [-1, -0.5, 0, 0.5, 1];
    for (let t = 0; t < 900; t += 0.5) {
      walking.forEach((w, i) => {
        const s = w.walk.at(t, state);
        w.walk.place(s.distance, places[i]!);
        there[i] = s.shown;
      });
      for (let i = 0; i < walking.length; i++) {
        for (let j = i + 1; j < walking.length; j++) {
          if (there[i]! < 0.05 || there[j]! < 0.05) continue;
          const [a, b] = [walking[i]!, walking[j]!];
          const [p, q] = [places[i]!, places[j]!];
          const sizeA = a.herd.animals[walking.filter((w) => w.herd === a.herd).indexOf(a)]!.size;
          const sizeB = b.herd.animals[walking.filter((w) => w.herd === b.herd).indexOf(b)]!.size;
          if (Math.hypot(p.x - q.x, p.z - q.z) > a.herd.body.length + b.herd.body.length + 12) continue;
          let gap = Infinity;
          for (const u of LENGTHS) for (const v of LENGTHS) {
            const [la, lb] = [u * a.herd.body.length * sizeA, v * b.herd.body.length * sizeB];
            gap = Math.min(gap, Math.hypot(p.x + p.hx * la - q.x - q.hx * lb, p.z + p.hz * la - q.z - q.hz * lb));
          }
          expect(gap, `${a.name} and ${b.name} at ${t} s`).toBeGreaterThan(0.45 * (a.herd.body.radius * sizeA + b.herd.body.radius * sizeB));
        }
      }
    }
  }, 20_000);

  it('are never all at rest', () => {
    const state = newState();
    for (let t = 0; t < 300; t += 1) expect(walking.some((w) => w.walk.at(t, state).pace > 0.5)).toBe(true);
  });

  it('keep to dry ground and to the sides of the picture', () => {
    const valley = createValley();
    const at = newPoint();
    for (const { name, herd, walk } of walking) {
      for (let d = 0; d < walk.length; d += 1.5) {
        walk.place(d, at);
        const far = distanceOf(at.x, at.z);
        const half = (Math.atan2(herd.body.length, far) * 180) / Math.PI;
        expect(Math.abs(azimuthOf(at.x, at.z)), `${name} at ${d.toFixed(0)}`).toBeGreaterThan(CALM_CONE);
        expect(half).toBeLessThan(16);
        expect(valley.shore(at.x, at.z), `${name} at ${d.toFixed(0)}`).toBeGreaterThan(1);
      }
    }
  });
});
