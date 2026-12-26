import { describe, expect, it } from 'vitest';
import { SHAKE, letGo, pluck, shaking, touch, type Meadow } from './air';
import { LEGS, STEP, Walker, legShape } from './gait';
import { AT, DEW, MIST, SHINE, SUN_UP, along } from './hours';
import living from './living.json';
import cells from './meadow.json';
import { FRONT, NEAR, stemsOf } from './meadow';
import { FRAME_THREAD, INNER, RADII, RIBBON_THREAD, STICKY_THREAD, beadsOf, foothold, orbOf, threadsOf, toFrame } from './orb';
import { EYE, FRAME, HUB, LENS, LIGHT_AT, OUT, RIGHT, TAUT, THISTLE, UP, behind, spread, webOf, worldOf, type P2, type P3 } from './place';
import stage from './stage.json';
import { PLUCK, free, swingAt, waveOf, type Swinging } from './swing';

const DEG = 180 / Math.PI;
/** Degrees to the right of straight ahead, and over level, as the game's camera sees a place. */
const seen = ([x, y, z]: P3): readonly [side: number, up: number] => [Math.atan2(x - EYE.x, EYE.z - z) * DEG, Math.atan2(y - EYE.y, Math.hypot(x - EYE.x, EYE.z - z)) * DEG];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const web = orbOf();

describe('the corner of the meadow', () => {
  it('has three ways at right angles in the web, and goes there and back', () => {
    for (const a of [RIGHT, UP, OUT]) expect(dot(a, a)).toBeCloseTo(1, 9);
    for (const [a, b] of [[RIGHT, UP], [UP, OUT], [OUT, RIGHT]] as const) expect(dot(a, b)).toBeCloseTo(0, 9);
    expect(OUT[2]).toBeGreaterThan(0.8);
    expect(UP[1]).toBeGreaterThan(0.9);
    webOf(...worldOf(3, -7, 2)).forEach((v, i) => expect(v).toBeCloseTo([3, -7, 2][i]!, 9));
    expect(webOf(...HUB).every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });

  it('shows the spider and the thistle beside the board, on every screen, and in focus', () => {
    // The board is a good nine degrees wide to each side; a screen of 16:9 shows 34.
    expect(seen(HUB)[0]).toBeGreaterThan(17);
    expect(seen(HUB)[0]).toBeLessThan(29);
    expect(seen([THISTLE.x, 0, THISTLE.z])[0]).toBeGreaterThan(-32);
    expect(seen([THISTLE.x, 0, THISTLE.z])[0]).toBeLessThan(-18);
    for (const p of [HUB, [THISTLE.x, EYE.y, THISTLE.z] as const]) {
      const away = Math.hypot(p[0] - EYE.x, p[1] - EYE.y, p[2] - EYE.z);
      expect(spread(away)).toBeLessThan(0.2);
    }
    expect(spread(LENS.focus)).toBe(0);
    expect(spread(120)).toBeGreaterThan(2);
  });

  it('knows which place of the web lies behind the board', () => {
    for (const [x, y] of [[-4.5, -9], [4.5, -9], [0, 0], [-4.5, 10], [4.5, 10]] as const) {
      const [u, v] = behind(x, y);
      // On the straight way from the eye through that point, inside the frame.
      const [a, b] = [seen([x, y, 0]), seen(worldOf(u, v))];
      expect(b[0]).toBeCloseTo(a[0], 6);
      expect(b[1]).toBeCloseTo(a[1], 6);
      expect(Math.hypot(u, v)).toBeLessThan(toFrame(Math.atan2(v, u)));
    }
  });

  it('keeps the plants close behind the web away from the light and the board', () => {
    const drawn = Object.keys(cells);
    for (const s of [...NEAR, ...FRONT]) {
      expect(drawn).toContain(s.cell);
      expect(Math.abs(s.at)).toBeGreaterThan(12);
      if (Math.abs(s.at - LIGHT_AT.at) < 7) expect(s.top).toBeLessThan(LIGHT_AT.up - 6);
    }
    const { far, mid } = stemsOf(96, 44);
    expect([far.length, mid.length]).toEqual([96, 44]);
    for (const rank of [far, mid]) {
      rank.forEach((s, i) => {
        expect(drawn).toContain(s.cell);
        expect(s.away).toBeLessThanOrEqual(rank[i - 1]?.away ?? Infinity);
        // Behind the board they stay low.
        if (Math.abs(s.at) < 7) expect(s.top).toBeLessThan(0);
      });
    }
    expect(stemsOf(96, 44)).toEqual({ far, mid });
  });
});

describe('the hours', () => {
  it('begin at night with little dew and end in the morning with all of it', () => {
    expect(AT[0]).toBe(0);
    expect(AT.at(-1)).toBe(1);
    expect(along(DEW, 0)).toBeLessThan(0.4);
    expect(along(DEW, 1)).toBe(1);
    expect(along(SUN_UP, 0)).toBeLessThan(0);
    expect(along(SUN_UP, 1)).toBeGreaterThan(8);
    for (const course of [DEW, MIST, SHINE, SUN_UP]) {
      expect(course[0]![0]).toBe(0);
      expect(course.at(-1)![0]).toBe(1);
      for (let i = 1; i < course.length; i++) expect(course[i]![0]).toBeGreaterThan(course[i - 1]![0]);
      expect(along(course, -1)).toBe(course[0]![1]);
      expect(along(course, 2)).toBe(course.at(-1)![1]);
    }
  });
});

describe('the web', () => {
  const threads = threadsOf(web);

  it('is an orb inside its frame', () => {
    expect(web.angles).toHaveLength(RADII);
    FRAME.forEach(([u, v]) => expect(toFrame(Math.atan2(v, u))).toBeCloseTo(Math.hypot(u, v), 6));
    for (let i = 0; i < RADII; i++) {
      if (i > 0) expect(web.angles[i]!).toBeGreaterThan(web.angles[i - 1]!);
      web.rings.forEach((ring, turn) => {
        expect(ring[i]!).toBeLessThan(web.ends[i]!);
        expect(ring[i]!).toBeGreaterThan(INNER - 0.6);
        // Every turn lies inside the one before.
        if (turn > 0) expect(ring[i]!).toBeLessThan(web.rings[turn - 1]![i]!);
      });
    }
  });

  it('is made of short whole pieces', () => {
    expect(threads.length).toBeGreaterThan(5000);
    expect(threads.length).toBeLessThan(12_000);
    for (const s of threads) {
      expect([...s.a, ...s.b, s.nA, s.nB, s.sagA, s.sagB].every(Number.isFinite)).toBe(true);
      if (s.kind !== FRAME_THREAD) {
        for (const p of [s.a, s.b]) expect(Math.hypot(p[0], p[1])).toBeLessThan(toFrame(Math.atan2(p[1], p[0])) + 0.2);
        expect(Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1])).toBeLessThan(3);
      }
    }
    for (const kind of [FRAME_THREAD, STICKY_THREAD, RIBBON_THREAD]) expect(threads.some((s) => s.kind === kind)).toBe(true);
    // The ribbon leaves the middle free, where she sits.
    for (const s of threads) if (s.kind === RIBBON_THREAD) expect(Math.abs(s.a[1])).toBeGreaterThan(INNER * 0.5);
    expect(threadsOf(orbOf())).toEqual(threads);
  });

  it('is hung with drops, few enough to draw', () => {
    const beads = beadsOf(web);
    expect(beads.length).toBeGreaterThan(6000);
    expect(beads.length).toBeLessThan(20_000);
    for (const b of beads) {
      expect(b.size).toBeGreaterThan(0);
      expect(b.size).toBeLessThan(0.2);
      expect(b.sag).toBeGreaterThanOrEqual(0);
      for (const v of [b.chance, b.own]) expect(v >= 0 && v < 1).toBe(true);
    }
    expect(beadsOf(web, 0.45).length).toBeLessThan(beads.length * 0.62);
  });

  it('gives a foot a thread to stand on wherever it looks for one', () => {
    for (let k = 0; k < 400; k++) {
      const [a, r] = [k * 2.4, 0.5 + ((k * 7.7) % 24)];
      const want: P2 = [Math.cos(a) * r, Math.sin(a) * r];
      const [u, v] = foothold(web, want);
      expect(Math.hypot(u - want[0], v - want[1])).toBeLessThan(Math.max(0.5, r * 0.2) + 0.8);
      // It stands on a radius.
      const turn = (Math.atan2(v, u) + 2 * Math.PI) % (2 * Math.PI);
      expect(Math.min(...web.angles.map((b) => Math.abs(Math.sin(b - turn))))).toBeLessThan(1e-9);
    }
  });
});

describe('how the web swings', () => {
  const still: Swinging = { time: 10, belly: 0, aside: 0, bounce: 0, plucks: [] };

  it('stands still where the frame holds it', () => {
    expect(free(0, 0)).toBe(1);
    expect(free(TAUT, 0)).toBe(0);
    expect(free(TAUT * 3, 4)).toBe(0);
    expect(swingAt({ ...still, belly: 2, aside: 1, bounce: 1 }, TAUT, 0)).toEqual([0, 0, 0]);
    expect(swingAt({ ...still, belly: 2 }, 0, 0)).toEqual([0, 0, 2]);
  });

  it('carries a touch outwards, later and weaker the further it goes', () => {
    expect(waveOf(20, 0.1)).toBe(0);
    const highest = (far: number): readonly [number, number] => {
      let [when, most] = [0, 0];
      for (let t = 0; t < 4; t += 0.004) if (Math.abs(waveOf(far, t)) > most) [when, most] = [t, Math.abs(waveOf(far, t))];
      return [when, most];
    };
    const [near, away] = [highest(2), highest(20)];
    expect(away[0]).toBeGreaterThan(near[0]);
    expect(away[0] - near[0]).toBeCloseTo(18 / PLUCK.speed, 2);
    expect(away[1]).toBeLessThan(near[1]);
    expect(Math.abs(waveOf(0, 3.5))).toBeLessThan(0.001);
    // Whatever touches it, it never leaves her by more than a leg's length.
    const wild: Swinging = { ...still, plucks: Array.from({ length: PLUCK.most }, (_, i) => ({ x: i, y: -i, z: 9.8, w: 1.7 })) };
    for (let u = -30; u <= 30; u += 3) expect(Math.hypot(...swingAt(wild, u, 4))).toBeLessThan(PLUCK.most * 1.7 * 1.3);
  });

  it('is shaken for a while by a QUAD and then hangs still again', () => {
    expect(shaking(0)).toBe(0);
    expect(shaking(SHAKE.long)).toBe(0);
    expect(shaking(1e4)).toBe(0);
    let most = 0;
    for (let t = 0; t < SHAKE.long; t += 0.01) most = Math.max(most, shaking(t));
    expect(most).toBeGreaterThan(0.9);
    expect(most).toBeLessThanOrEqual(1);
  });

  it('remembers its last touches and showers, the oldest go first', () => {
    const vector = () => ({ x: 0, y: 0, z: -999, w: 0, set(x: number, y: number, z: number, w: number) { Object.assign(this, { x, y, z, w }); } });
    const g = { time: 5, reduced: false, plucks: Array.from({ length: PLUCK.most }, vector), nextPluck: 0, falls: Array.from({ length: 3 }, vector), nextFall: 0 } as unknown as Meadow;
    const [u, v] = touch(g, 4.5, 0, 1);
    expect([u, v]).toEqual(behind(0, 0));
    expect(g.plucks[0]).toMatchObject({ x: u, y: v, z: 5, w: 1 });
    for (let i = 0; i < PLUCK.most; i++) pluck(g, i, 0, 0.5);
    expect(g.plucks[0]).toMatchObject({ x: PLUCK.most - 1, w: 0.5 });
    letGo(g, 0.3, 1, 0.5);
    expect(g.falls[0]).toMatchObject({ x: 5.5, y: 0.3, z: 1 });
    (g as { reduced: boolean }).reduced = true;
    pluck(g, 0, 0, 1);
    expect(g.plucks[1]!.w).toBeLessThan(0.5);
  });
});

describe('the spider', () => {
  /** Units of the web a millimetre of her, and how long her legs are (`scripts/spider-rig.test.ts` measures them). */
  const mm = 0.225;
  const WHOLE = [39.4, 38, 21.6, 35.5];
  const DOWN = -Math.PI / 2;

  const walk = (to: readonly [number, number, number], from: readonly [number, number, number] = [0, 0, DOWN], seconds = 12) => {
    let seed = 1;
    const chance = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const she = new Walker(web, mm, ...from);
    she.go(...to);
    let [steps, most, longest, cross] = [0, 0, 0, 0];
    for (let t = 0; t < seconds; t += 1 / 60) {
      const before = she.feet.map((f) => ({ ...f }));
      steps += she.step(1 / 60, 20, chance);
      most = Math.max(most, she.feet.filter((f) => f.done < 1).length);
      const [c, s] = [Math.cos(she.turn), Math.sin(she.turn)];
      LEGS.forEach((leg, i) => {
        const foot = she.feet[i]!;
        // A foot that stands does not slide.
        if (before[i]!.done >= 1 && foot.done >= 1) expect(foot.to).toEqual(before[i]!.to);
        const [u, v, high] = she.footAt(i);
        const [du, dv] = [(u - she.u) / mm, (v - she.v) / mm];
        const [ahead, left] = [du * c + dv * s, -du * s + dv * c];
        const reach = Math.hypot(ahead - leg.hip[0], left - leg.hip[1], 4.5 - high);
        longest = Math.max(longest, reach / WHOLE[i % 4]!);
        // The hind legs stay beside her abdomen: how far they come to its other side.
        if (i % 4 === 3) cross = Math.max(cross, -left * Math.sign(leg.home[1]));
      });
    }
    return { she, steps, most, longest, cross };
  };

  it('stands on eight feet, two and two together', () => {
    expect(LEGS.map((l) => l.name)).toEqual(['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4']);
    LEGS.forEach((leg, i) => {
      expect(Math.sign(leg.home[1])).toBe(i < 4 ? 1 : -1);
      expect(Math.hypot(leg.home[0] - leg.hip[0], leg.home[1] - leg.hip[1])).toBeLessThan(WHOLE[i % 4]! * 0.92);
      const other = LEGS[(i + 4) % 8]!;
      expect(other.home).toEqual([leg.home[0], -leg.home[1]]);
      // What one side lifts, the other sets down.
      expect(Math.abs(Math.abs(leg.turn - other.turn) - 0.5)).toBeLessThan(1e-9);
    });
  });

  it('comes where she wants to go and sits as she wants to sit', () => {
    for (const to of [[-4.6, 1.2, DOWN - 0.55], [3, -6, DOWN], [0, 0, DOWN + 2]] as const) {
      const { she, steps, most, longest } = walk(to);
      expect(Math.hypot(she.u - to[0], she.v - to[1])).toBeLessThan(0.5 * mm + 0.02);
      expect(Math.cos(she.turn - to[2])).toBeGreaterThan(0.999);
      expect(she.walks).toBe(false);
      expect(steps).toBeGreaterThan(8);
      // At least three feet always hold her, and none is further away than its leg is long.
      expect(most).toBeLessThanOrEqual(5);
      expect(longest).toBeLessThan(1.02);
    }
  });

  it('turns without putting a hind leg through her abdomen', () => {
    for (const turn of [DOWN + 2.8, DOWN - 1.6]) expect(walk([0, 0, turn]).cross).toBeLessThan(1.5);
  });

  it('feels for a better hold when she sits, and stays where she is', () => {
    const { she, steps, most } = walk([0, 0, DOWN], [0, 0, DOWN], 30);
    expect([she.u, she.v]).toEqual([0, 0]);
    expect(steps).toBeGreaterThan(3);
    expect(steps).toBeLessThan(30);
    expect(most).toBe(1);
    expect(STEP.quick).toBeLessThan(0.3);
  });

  it('bends a leg so that it reaches exactly as far as it should', () => {
    const lengths = [11, 9, 8, 6];
    for (const reach of [14, 22, 29, 33.5]) {
      let [x, y, high] = [0, 0, 0];
      legShape(lengths, reach).forEach((a, i) => {
        x += lengths[i]! * Math.cos(a);
        y += lengths[i]! * Math.sin(a);
        if (i < 3) high = Math.max(high, y);
      });
      expect(x).toBeCloseTo(reach, 2);
      expect(y).toBeCloseTo(0, 6);
      // Its knee is over the straight way, never under it.
      expect(high).toBeGreaterThan(0.2);
    }
  });
});

describe('how the meadow listens', () => {
  it('names only layers it has', () => {
    const ids = stage.environment.layers.map((l) => l.id);
    for (const m of [...living.music, ...living.events]) expect(ids).toContain(m.layer);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
