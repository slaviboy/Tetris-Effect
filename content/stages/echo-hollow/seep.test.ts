import { describe, expect, it } from 'vitest';
import { Cave, EYE } from './field';
import { fullness, heldLight, rockParams } from './rock';
import { surveyNow } from './scan';
import { OWN_WAY, seepAt, SPELL, threadOf } from './seep';
import stage from './stage.json';

/** The water that runs down the rock, which keeps the cave alive when nothing sounds. */
const layer = stage.environment.layers.find((l) => l.id === 'cave')!;
const p = rockParams(layer.params as unknown as Parameters<typeof rockParams>[0]);
const s = p.seep;
/** The brightest a place on a wall gets in some while. */
const most = (x: number, y: number, z: number, from: number, seconds: number): number => {
  let light = 0;
  for (let t = from; t < from + seconds; t += 0.05) light = Math.max(light, seepAt(x, y, z, 0, t, s));
  return light;
};

describe('the water on the rock', () => {
  it('runs down, never up', () => {
    // Along one thread: the light found at a height now is found lower a moment later.
    let checked = 0;
    for (let x = -60; x < 60 && checked < 12; x += 0.37) {
      const at = 40;
      const heights = Array.from({ length: 160 }, (_, i) => -8 + i * 0.1);
      const light = heights.map((y) => seepAt(x, y, -50, 0, at, s));
      const top = light.indexOf(Math.max(...light));
      if (light[top]! < 0.5 || top < 30 || top > 150) continue;
      // The front of a bead is its lower end; its tail hangs above it.
      expect(light[top]!, `at ${x}`).toBeGreaterThan(seepAt(x, heights[top]! - 0.8, -50, 0, at, s));
      // Each thread has its own pace, and wanders a little to the side on its way.
      let found = 0;
      for (let v = 0.65; v <= 1.35; v += 0.05) for (const aside of [-0.2, -0.1, 0, 0.1, 0.2]) found = Math.max(found, seepAt(x + aside, heights[top]! - v * s.speed * 0.1, -50, 0, at + 0.1, s));
      expect(found, `at ${x}`).toBeGreaterThan(light[top]! * 0.85);
      checked++;
    }
    expect(checked).toBe(12);
  });

  it('stays in its thread, and leaves the rock between them dry', () => {
    const wander = OWN_WAY.reduce((n, [much]) => n + much, 0);
    expect(wander + s.half).toBeLessThanOrEqual(0.5);
    let wet = 0;
    let dry = 0;
    for (let x = -40; x < 40; x += 0.05) {
      const u = threadOf(x, 3, -60, s);
      const inside = Math.abs(u - Math.floor(u) - 0.5);
      const light = most(x, 3, -60, 100, 3);
      if (light > 0) wet++;
      else dry++;
      if (inside > wander + s.half) expect(light).toBe(0);
    }
    expect(wet / (wet + dry)).toBeGreaterThan(0.02);
    expect(wet / (wet + dry)).toBeLessThan(0.3);
  });

  it('never lies on level rock', () => {
    for (let x = -40; x < 40; x += 0.21) {
      expect(seepAt(x, -8, -40, 0.95, 12, s)).toBe(0);
      expect(seepAt(x, 20, -40, -0.95, 12, s)).toBe(0);
    }
  });

  it('comes and goes: a thread runs for a while and dries up again', () => {
    let changed = 0;
    let threads = 0;
    const turn = (Math.PI * 2) / SPELL.rate;
    for (let x = -60; x < 60; x += 0.11) {
      const quarters = [0, 1, 2, 3].map((q) => most(x, 2, -70, (q * turn) / 4, 3));
      if (Math.max(...quarters) < 0.4) continue;
      threads++;
      if (Math.min(...quarters) < 0.2 * Math.max(...quarters)) changed++;
    }
    expect(threads).toBeGreaterThan(10);
    expect(changed / threads).toBeGreaterThan(0.6);
  });

  it('comes up at each point softly, as every light here does', () => {
    // The front passes a point in about the time a landing's swell takes.
    const rise = (0.035 * s.gap) / s.speed;
    expect(rise).toBeGreaterThan(0.045);
    let steepest = 0;
    for (let x = -30; x < 30; x += 0.31) {
      let last = seepAt(x, 1, -45, 0, 20, s);
      for (let t = 20; t < 24; t += 1 / 60) {
        const now = seepAt(x, 1, -45, 0, t, s);
        steepest = Math.max(steepest, now - last);
        last = now;
      }
    }
    expect(steepest).toBeLessThan(0.75);
  });

  it('is always somewhere to be seen, a few hundred points of the rock at a time', () => {
    const cave = Cave.now({ seed: p.seed, lake: p.lake });
    const scan = surveyNow(cave, { count: 26_000, seed: p.seed, side: p.picture.side, down: p.picture.down, up: p.picture.up, calm: p.calm, thin: p.calmShare, deep: p.deepShare, outlines: p.outlines, ridges: p.ridges });
    for (const time of [3, 20, 47, 95, 160]) {
      let lit = 0;
      const sides = [0, 0];
      for (let i = 0; i < scan.count; i++) {
        const [x, y, z] = [scan.place[i * 3]!, cave.real(scan.place[i * 3 + 1]!), scan.place[i * 3 + 2]!];
        if (Math.hypot(x - EYE.x, y - EYE.y, z - EYE.z) > s.seen[1]) continue;
        if (seepAt(x, y, z, scan.facing[i * 3 + 1]!, time, s) < 0.25) continue;
        lit++;
        sides[x < 0 ? 0 : 1]!++;
      }
      // A quarter of the points of the real survey: four times as many there.
      expect(lit, `at ${time}`).toBeGreaterThan(90);
      expect(lit, `at ${time}`).toBeLessThan(900);
      expect(Math.min(...sides), `at ${time}`).toBeGreaterThan(15);
    }
  });
});

describe('light that is too much', () => {
  it('is itself up to full, and then grows ever less, so that a crest keeps its colour', () => {
    for (const light of [0, 0.2, 0.7, 1]) expect(heldLight(light, p.hold)).toBeCloseTo(light, 6);
    let last = 1;
    let step = Number.POSITIVE_INFINITY;
    for (let light = 1.1; light < 8; light += 0.1) {
      const now = heldLight(light, p.hold);
      expect(now).toBeGreaterThan(last);
      expect(now - last).toBeLessThan(step + 1e-9);
      step = now - last;
      last = now;
    }
    expect(last).toBeLessThan(1 + p.hold);
    // The knee has no corner: just above full the light still follows.
    expect(heldLight(1.02, p.hold)).toBeCloseTo(1.02, 2);
  });
});

describe('fewer points', () => {
  it('are larger, so that the rock keeps its body at every detail level', () => {
    expect(fullness(104_000, 104_000)).toBe(1);
    const low = fullness(104_000, 104_000 * 0.35);
    expect(low).toBeGreaterThan(1.3);
    expect(low).toBeLessThanOrEqual(1.5);
    // More of them are finer, never so fine that they fall apart.
    expect(fullness(104_000, 208_000)).toBeLessThan(0.85);
    expect(fullness(104_000, 208_000)).toBeGreaterThanOrEqual(0.8);
    expect(fullness(104_000, 1)).toBe(1.5);
    // The share of the picture they cover changes far less than their number.
    for (const share of [0.35, 0.6, 1, 1.6]) {
      const covered = share * fullness(100_000, 100_000 * share) ** 2;
      expect(covered, `${share}`).toBeGreaterThan(0.75);
      expect(covered, `${share}`).toBeLessThan(1.15);
    }
  });
});
