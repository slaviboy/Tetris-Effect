import { describe, expect, it } from 'vitest';
import { BLAZE, FORK, STRUCK, blazeAt, placeAt } from './air';
import { LUMPS, lumpBytes } from './clouds';
import { LANTERNS, flames } from './fire';
import { AT, BOW, FIRE, LAMP, LIGHTNING, PASSED, RAIN, REAL, SUN_UP, THICK, along } from './hours';
import living from './living.json';
import { AHEAD, DOWNWIND, DRAWN, EYE, NEAR, OPPOSITE, OVER, SEA, SHIP, SHIP_AT, drawnAt, toward } from './place';
import rig from './rig.json';
import { Sailing, overSea } from './sailing';
import { seaMesh } from './sea';
import { LIGHTS } from './ship';
import stage from './stage.json';
import { CALM, CHOP, GRAVITY, RIPPLES, STORM, greatWaves, lowerAt, met, patchWaves, shareAt, surfaceAt, waterFrom } from './waves';

const DEG = 180 / Math.PI;
/** Degrees to the right of straight ahead, and over level, as the game's camera sees a place. */
const seen = (x: number, y: number, z: number): readonly [side: number, up: number] => [Math.atan2(x - EYE.x, EYE.z - z) * DEG, Math.atan2(y - EYE.y, Math.hypot(x - EYE.x, EYE.z - z)) * DEG];
/** Where a place of the ship is in the world. */
const carried = (m: readonly number[], [x, y, z]: readonly number[]): [number, number, number] => [0, 1, 2].map((k) => m[k]! * x! + m[4 + k]! * y! + m[8 + k]! * z! + m[12 + k]!) as [number, number, number];

describe('the place', () => {
  it('has the whole ship beside the board, on every screen', () => {
    // The board is a good nine degrees wide to each side; a screen of 16:9 shows 34.
    const m = new Sailing(greatWaves()).matrix([]);
    const sides = rig.yards.map((at) => seen(...carried(m, at.map((v) => v / 100)))[0]);
    expect(Math.min(...sides)).toBeGreaterThan(10);
    expect(Math.max(...sides)).toBeLessThan(33);
    // Her masthead stands free under the upper edge of the picture, twenty degrees up.
    const [, up] = seen(...carried(m, LIGHTS[0]!));
    expect(up).toBeGreaterThan(12);
    expect(up).toBeLessThan(17);
  });

  it('gives her the wind from behind, and the viewer sees her bow come towards the board', () => {
    expect(Math.hypot(DOWNWIND.x, DOWNWIND.z)).toBeCloseTo(1, 9);
    expect(Math.hypot(AHEAD.x, AHEAD.z)).toBeCloseTo(1, 9);
    expect(DOWNWIND.x * AHEAD.x + DOWNWIND.z * AHEAD.z).toBeGreaterThan(Math.cos(15 / DEG));
    expect(AHEAD.x).toBeLessThan(0);
    expect(AHEAD.z).toBeGreaterThan(0);
    expect(seen(SHIP_AT.x, SEA, SHIP_AT.z)[0]).toBeCloseTo(SHIP.at, 6);
    // Her left is on the viewer's side of the way she goes.
    const [x, z] = overSea(1, 0);
    expect((x - SHIP_AT.x) * AHEAD.x + (z - SHIP_AT.z) * AHEAD.z).toBeCloseTo(0, 9);
    expect(z).toBeGreaterThan(SHIP_AT.z);
  });

  it('draws what is far away nearer, in its own direction', () => {
    expect(drawnAt(100)).toBe(100);
    expect(drawnAt(NEAR)).toBe(NEAR);
    let last = NEAR;
    for (const far of [501, 700, 1500, 5000, 11_000]) {
      const at = drawnAt(far);
      expect(at).toBeGreaterThan(last);
      expect(at).toBeLessThan(DRAWN.near + DRAWN.more);
      last = at;
    }
    const p = placeAt(-24, 900, 440);
    expect(seen(p.x, p.y, p.z)[0]).toBeCloseTo(-24, 6);
    expect(Math.tan(seen(p.x, p.y, p.z)[1] / DEG)).toBeCloseTo((440 - OVER) / 900, 6);
    expect(Math.hypot(...toward(33, 12))).toBeCloseTo(1, 9);
  });

  it('has its rainbow where it can be seen: one foot free to the left of the board', () => {
    // The bow stands 42 degrees round the point opposite the sun, which is as far under the horizon as the sun is over it.
    const low = along(SUN_UP, 1);
    const foot = Math.acos(Math.cos(42 / DEG) / Math.cos(low / DEG)) * DEG;
    expect(OPPOSITE - foot).toBeLessThan(-14);
    expect(OPPOSITE - foot).toBeGreaterThan(-33);
    // Its top stays in the picture, under twenty degrees.
    expect(42 - low).toBeLessThan(20);
    expect(42 - low).toBeGreaterThan(10);
  });
});

describe('the hours', () => {
  it('go from a black night to a clear morning', () => {
    expect([AT[0], AT.at(-1)]).toEqual([0, 1]);
    for (const course of [SUN_UP, PASSED, RAIN, THICK, LIGHTNING, REAL, FIRE, LAMP, BOW]) {
      expect(course[0]![0]).toBe(0);
      expect(course.at(-1)![0]).toBe(1);
      for (let i = 1; i < course.length; i++) expect(course[i]![0]).toBeGreaterThan(course[i - 1]![0]);
      expect(along(course, -1)).toBe(course[0]![1]);
      expect(along(course, 2)).toBe(course.at(-1)![1]);
    }
    expect(along(SUN_UP, 0)).toBeLessThan(-6);
    expect(along(SUN_UP, 1)).toBeGreaterThan(15);
    for (const over of [RAIN, FIRE, LAMP]) expect([along(over, 0), along(over, 1)]).toEqual([1, 0]);
    // The ship is a ghost by night and as solid as any other by day; the bow needs the sun.
    expect(along(REAL, 0)).toBeLessThan(0.8);
    expect(along(REAL, 0.6)).toBe(1);
    for (let d = 0; d <= 1; d += 0.02) if (along(BOW, d) > 0) expect(along(SUN_UP, d)).toBeGreaterThan(0);
  });
});

describe('the waves', () => {
  const still = greatWaves();
  const great = met(still);

  it('are those of a storm in deep water', () => {
    expect(still).toHaveLength(STORM.waves);
    for (const w of still) {
      expect(w.w ** 2).toBeCloseTo(GRAVITY * Math.hypot(w.kx, w.kz), 9);
      // All of them run with the wind, more or less.
      expect((w.kx * DOWNWIND.x + w.kz * DOWNWIND.z) / Math.hypot(w.kx, w.kz)).toBeGreaterThan(0.7);
    }
    expect(4 * Math.sqrt(still.reduce((s, w) => s + w.a ** 2 / 2, 0))).toBeCloseTo(STORM.high, 6);
    expect(greatWaves()).toEqual(still);
  });

  it('come more slowly to a ship that runs before them, but still overtake her', () => {
    great.forEach((w, i) => {
      expect(w.w).toBeLessThan(still[i]!.w);
      expect(w.w).toBeGreaterThan(0);
      expect([w.kx, w.kz, w.a]).toEqual([still[i]!.kx, still[i]!.kz, still[i]!.a]);
    });
  });

  it('never turn the water inside out, and break in places', () => {
    let [most, breaking, count] = [0, 0, 0];
    for (let i = 0; i < 6000; i++) {
      const s = waterFrom(great, (i * 37.7) % 900, (i * 61.3) % 900, i * 0.21);
      most = Math.max(most, s.pinch);
      if (s.pinch > 0.3) breaking++;
      count++;
      expect(Math.abs(s.high)).toBeLessThan(STORM.high * 1.2);
    }
    expect(most).toBeLessThan(1);
    expect(breaking / count).toBeGreaterThan(0.01);
    expect(breaking / count).toBeLessThan(0.15);
  });

  it('are found where they are: the surface over a place is the water that has been carried there', () => {
    for (let i = 0; i < 300; i++) {
      const [x, z, t] = [(i * 17.3) % 200 - 100, -((i * 29.1) % 260), i * 0.9];
      const s = surfaceAt(great, x, z, t);
      expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(0.25);
    }
  });

  it('stay low under the board, so that no crest stands before the blocks', () => {
    expect(shareAt(20)).toBeCloseTo(CALM.least, 9);
    expect(shareAt(200)).toBe(1);
    expect(lowerAt(20)).toBeCloseTo(CALM.lower, 9);
    expect(lowerAt(200)).toBe(0);
    // The lowest row of the board: ten and a quarter units under its middle, 31 away.
    const under = Math.atan2(-10.25 - EYE.y, 31) * DEG;
    let highest = -90;
    for (let t = 0; t < 240; t += 0.7) for (let far = 16; far <= 31; far += 3) for (const side of [-4, 0, 4]) highest = Math.max(highest, seen(side, SEA + surfaceAt(great, side, EYE.z - far, t).high, EYE.z - far)[1]);
    expect(highest).toBeLessThan(under + 1.5);
  });

  it('carry patches of small waves that can be laid beside each other', () => {
    for (const patch of [CHOP, RIPPLES]) {
      const waves = patchWaves(patch);
      expect(waves).toHaveLength(patch.waves);
      for (const w of waves) for (const k of [w.kx, w.kz]) expect((k * patch.side) / (2 * Math.PI)).toBeCloseTo(Math.round((k * patch.side) / (2 * Math.PI)), 6);
      expect(new Set(waves.map((w) => `${w.kx},${w.kz}`)).size).toBe(waves.length);
      expect(Math.sqrt(waves.reduce((s, w) => s + (w.a * Math.hypot(w.kx, w.kz)) ** 2 / 2, 0))).toBeCloseTo(patch.steep, 6);
    }
  });

  it('have a mesh fine enough for them, from under the board to the horizon', () => {
    const geometry = seaMesh(1);
    const at = geometry.getAttribute('position');
    let [near, far] = [Infinity, 0];
    for (let i = 0; i < at.count; i++) {
      const d = Math.hypot(at.getX(i), at.getZ(i));
      near = Math.min(near, d);
      far = Math.max(far, d);
    }
    expect(near).toBeCloseTo(15, 4);
    expect(far).toBeGreaterThan(9000);
    expect(geometry.index!.count / 3).toBeLessThan(420_000);
    for (const i of geometry.index!.array) expect(i).toBeLessThan(at.count);
    expect(seaMesh(0.5).index!.count).toBeLessThan(geometry.index!.count * 0.35);
  });
});

describe('the ship', () => {
  it('rides the waves like three hundred tons of oak', () => {
    const waves = met(greatWaves());
    const she = new Sailing(waves);
    she.step(0, 0, 1, 0.05);
    let [high, low, up, leans, deepest, dives, under, jump] = [0, 0, 0, 0, 0, 0, false, 0];
    let before = she.matrix([]);
    for (let t = 0; t < 300; t += 1 / 60) {
      she.step(t, 1 / 60, 1, 0.05);
      high = Math.max(high, she.high);
      low = Math.min(low, she.high);
      up = Math.max(up, Math.abs(she.up));
      leans = Math.max(leans, Math.abs(she.leans));
      deepest = Math.max(deepest, she.bury);
      const deep = she.bury > 0.5 && she.plunge > 0.3;
      if (deep && !under) dives++;
      if (deep) under = true;
      else if (she.bury < 0.1) under = false;
      const now = she.matrix([]);
      jump = Math.max(jump, Math.hypot(...carried(now, LIGHTS[0]!).map((v, k) => v - carried(before, LIGHTS[0]!)[k]!)));
      before = now;
    }
    // She goes up and down by metres, and neither flies nor founders.
    expect(high).toBeGreaterThan(1.5);
    expect(low).toBeLessThan(-1.5);
    expect(high - low).toBeLessThan(9);
    expect(up * DEG).toBeGreaterThan(4);
    expect(up * DEG).toBeLessThan(13);
    expect(leans * DEG).toBeLessThan(16);
    expect(deepest).toBeLessThan(2.5);
    // Now and then her bow goes into a wave.
    expect(dives).toBeGreaterThan(4);
    expect(dives).toBeLessThan(60);
    // Even her masthead moves smoothly.
    expect(jump).toBeLessThan(0.2);
  });

  it('lies still on a calm sea, level and heading where she should', () => {
    const she = new Sailing([]);
    for (let t = 0; t < 60; t += 1 / 30) she.step(t, 1 / 30, 1, 0);
    // The water falls away a little towards the viewer: her bow and her near side follow it by a few degrees.
    expect(Math.abs(she.up)).toBeLessThan(0.05);
    expect(Math.abs(she.leans)).toBeLessThan(0.08);
    const m = she.matrix([]);
    expect(m).toHaveLength(16);
    const [stern, bow] = [carried(m, [0, 0, -15]), carried(m, [0, 0, 15])];
    expect(((bow[0] - stern[0]) * AHEAD.x + (bow[2] - stern[2]) * AHEAD.z) / 30).toBeGreaterThan(0.99);
    expect(carried(m, [0, 10, 0])[1] - carried(m, [0, 0, 0])[1]).toBeCloseTo(10, 1);
    // A matrix that only turns and moves: nothing is stretched or mirrored.
    const [a, b, c] = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)] as [number[], number[], number[]];
    expect(a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)).toBeCloseTo(1, 6);
  });

  it('is rigged: ropes along her masts, and tips for the fire to sit on', () => {
    expect(rig.ropes.length).toBeGreaterThan(500);
    for (const rope of rig.ropes) {
      const [thick, loose, ...points] = rope as [number, number, ...number[]];
      expect(thick).toBeGreaterThan(0);
      expect(thick).toBeLessThan(120);
      expect(loose).toBeGreaterThanOrEqual(0);
      expect(points.length % 3).toBe(0);
      expect(points.length).toBeGreaterThanOrEqual(6);
      for (let i = 0; i < points.length; i += 3) {
        // Centimetres of her own: 36 metres long, 31 high.
        expect(Math.abs(points[i]!)).toBeLessThan(700);
        expect(points[i + 1]!).toBeGreaterThan(-300);
        expect(points[i + 1]!).toBeLessThan(3150);
        expect(Math.abs(points[i + 2]!)).toBeLessThan(2400);
      }
    }
    const list = flames();
    expect(list).toHaveLength(rig.masts.length + rig.yards.length + LANTERNS.length);
    // The lights that shine on the water are where the flames are.
    for (const at of LIGHTS.slice(0, 3)) expect(Math.min(...list.map((f) => Math.hypot(f[0] - at[0], f[1] - at[1], f[2] - at[2])))).toBeLessThan(1);
    // Lightning finds the highest place of her.
    expect(STRUCK.y).toBeGreaterThan(Math.max(...list.map((f) => f[1])) - 0.6);
  });
});

describe('the lightning at a QUAD', () => {
  it('forks in view: one arm on the ship, one where nothing stands before it', () => {
    for (const side of [FORK.from, FORK.to]) expect(Math.abs(side)).toBeGreaterThan(18);
    for (const side of [FORK.from, FORK.to]) expect(Math.abs(side)).toBeLessThan(34);
    expect(FORK.near).toBeLessThan(FORK.far);
  });

  it('sets her alight: the fire runs over her, burns a while and goes out', () => {
    expect(blazeAt(-0.1)).toBe(0);
    expect(blazeAt(0)).toBe(0);
    expect(blazeAt(BLAZE.run)).toBe(1);
    expect(blazeAt(BLAZE.run + BLAZE.stay)).toBe(1);
    expect(blazeAt(BLAZE.run + BLAZE.stay + BLAZE.out + 0.01)).toBe(0);
    expect(blazeAt(1e4)).toBe(0);
    for (let t = 0; t < 10; t += 0.05) expect(blazeAt(t)).toBeLessThanOrEqual(1);
  });
});

describe('the clouds', () => {
  it('are built from lumps without a seam', () => {
    const [cells, fine] = [3, 5];
    const n = cells * fine;
    const bytes = lumpBytes(cells, fine);
    expect(bytes).toHaveLength(n ** 3 * 2);
    expect(lumpBytes(cells, fine)).toEqual(bytes);
    expect(LUMPS).toBeGreaterThan(3);
    const at = (x: number, y: number, z: number, c: number): number => bytes[(((z + n) % n) * n * n + ((y + n) % n) * n + ((x + n) % n)) * 2 + c]!;
    // From the last slice to the first it changes no more than from any slice to the next.
    for (const c of [0, 1]) {
      let [inside, over] = [0, 0];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        over = Math.max(over, Math.abs(at(n - 1, i, j, c) - at(0, i, j, c)), Math.abs(at(i, n - 1, j, c) - at(i, 0, j, c)), Math.abs(at(i, j, n - 1, c) - at(i, j, 0, c)));
        for (let k = 0; k < n - 1; k++) inside = Math.max(inside, Math.abs(at(k, i, j, c) - at(k + 1, i, j, c)), Math.abs(at(i, k, j, c) - at(i, k + 1, j, c)), Math.abs(at(i, j, k, c) - at(i, j, k + 1, c)));
      }
      expect(over).toBeLessThanOrEqual(inside * 1.1);
      expect(inside).toBeGreaterThan(10);
    }
  });
});

describe('how the storm listens', () => {
  it('names only layers it has', () => {
    const ids = stage.environment.layers.map((l) => l.id);
    for (const m of [...living.music, ...living.events]) expect(ids).toContain(m.layer);
    for (const name of Object.keys(living.classes)) expect(ids).toContain(name.split('.')[0]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
