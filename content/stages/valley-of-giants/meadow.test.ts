import { describe, expect, it } from 'vitest';
import { Noise2 } from '@prismfall/sdk';
import { ferns, layFerns } from './ferns';
import { land } from './land';
import { layMist, mist } from './mist';
import type { Track } from './shared';
import { layStars, milkyWayAt, sky } from './sky';
import { frontArrives, laySpores, riseAt, spores } from './spores';
import { azimuthOf, createValley, direction, distanceOf, mirroredOn, spotAt } from './valley';
import stage from './stage.json';

/** Where the dots of the meadow, of its mist and of the sky lie. */
const of = (type: string): Record<string, unknown> => (stage.environment.layers.find((l) => l.type === type)?.params ?? {}) as Record<string, unknown>;
const ground = land.schema.parse(of('giantsLand'));
const valley = createValley(ground.river, ground.land, ground.volcanoes, new Noise2(ground.seed));
const finite = (a: Float32Array): boolean => a.every((v) => Number.isFinite(v));
const track: Track = { first: 3, height: 7, radius: 3, points: Float32Array.from(Array.from({ length: 40 }, (_, i) => [-60 - 20 * Math.cos(i / 6.4), -60 - 30 * Math.sin(i / 6.4)]).flat()) };

describe('the ferns', () => {
  const p = ferns.schema.parse(of('giantsFerns'));
  const laid = layFerns(p, valley, p.seed, 1, () => 0);

  it('are dots along arcs, laid down from the far ones to the near ones', () => {
    expect(laid.count).toBeGreaterThan(40_000);
    for (const a of [laid.home, laid.size, laid.a, laid.b]) expect(finite(a)).toBe(true);
    let last = Infinity;
    for (let i = 0; i < laid.count; i++) {
      const d = distanceOf(laid.home[i * 3]!, laid.home[i * 3 + 2]!);
      expect(d).toBeLessThanOrEqual(last + 1e-3);
      last = d;
      expect(laid.a[i * 4]!).toBeGreaterThanOrEqual(0);
      expect(laid.a[i * 4]!).toBeLessThanOrEqual(1);
      expect(laid.a[i * 4 + 1]!).toBeGreaterThanOrEqual(0);
      expect(laid.a[i * 4 + 1]!).toBeLessThanOrEqual(1);
    }
  });

  it('grow on dry ground beside the board, never in the river', () => {
    for (let i = 0; i < laid.count; i += 7) {
      const x = laid.b[i * 4]!;
      const z = laid.b[i * 4 + 1]!;
      expect(valley.shore(x, z)).toBeGreaterThan(0.3);
    }
  });

  it('are low and stay in the shade where the board stands, with nothing bright on them', () => {
    let low = 0;
    for (let i = 0; i < laid.count; i++) {
      const [x, z] = [laid.b[i * 4]!, laid.b[i * 4 + 1]!];
      // The plant's foot; its longest fronds reach a little further in.
      if (Math.abs(azimuthOf(x, z)) > (distanceOf(x, z) < 60 ? 12 : 11)) continue;
      low++;
      expect(laid.home[i * 3 + 1]! - valley.height(x, z)).toBeLessThan(2.3);
      expect(laid.a[i * 4 + 1]!).toBeLessThan(0.7);
      expect(laid.b[i * 4 + 3]!).toBe(0);
    }
    // A cover, not a second meadow.
    expect(low).toBeGreaterThan(2000);
    expect(low).toBeLessThan(6000);
    for (const t of laid.tips) expect(Math.abs(azimuthOf(...t.foot))).toBeGreaterThan(11);
  });

  it('stand on the ground: the foot low, the tips free', () => {
    for (let i = 0; i < laid.count; i += 11) {
      const over = laid.home[i * 3 + 1]! - valley.height(laid.b[i * 4]!, laid.b[i * 4 + 1]!);
      expect(over).toBeGreaterThan(-1.5);
      expect(over).toBeLessThan(6.8);
    }
    expect(laid.tips.length).toBeGreaterThan(1000);
    expect(laid.tips.every((t) => t.reach > 1 && Number.isFinite(t.x + t.y + t.z))).toBe(true);
  });

  it('are fewer on a slower machine', () => {
    const low = layFerns(p, valley, p.seed, 0.35, () => 0);
    expect(low.count).toBeLessThan(laid.count * 0.42);
    expect(low.count).toBeGreaterThan(laid.count * 0.2);
  });
});

describe('the mist', () => {
  const p = mist.schema.parse(of('giantsMist'));
  const laid = layMist(p, valley, [track], 9000, p.seed, () => 2);

  it('lies over the ground and thins away towards the board', () => {
    for (const a of [laid.home, laid.size, laid.a, laid.b]) expect(finite(a)).toBe(true);
    let onPath = 0;
    for (let i = 0; i < laid.count; i++) {
      if (laid.a[i * 4] === 1) {
        // Over the river: in the river's own measure.
        expect(laid.home[i * 3 + 2]!).toBeGreaterThanOrEqual(0);
        expect(laid.home[i * 3 + 2]!).toBeLessThan(1);
        expect(laid.home[i * 3 + 1]!).toBeGreaterThanOrEqual(0);
        continue;
      }
      const [x, y, z] = [laid.home[i * 3]!, laid.home[i * 3 + 1]!, laid.home[i * 3 + 2]!];
      expect(y).toBeGreaterThan(Math.max(valley.height(x, z), valley.river.level) + 0.2);
      if (Math.abs(azimuthOf(x, z)) < 11) expect(laid.b[i * 4]).toBe(0);
      if (laid.b[i * 4 + 3] === 1) {
        onPath++;
        expect(laid.a[i * 4 + 1]).toBe(track.first);
      }
    }
    expect(onPath).toBeGreaterThan(laid.count * p.shares.tracks * 0.6);
  });

  it('needs no herd to be there', () => {
    const alone = layMist(p, valley, [], 2000, p.seed, () => 2);
    expect(alone.count).toBe(2000);
    for (let i = 0; i < alone.count; i++) expect(alone.b[i * 4 + 3]).toBe(0);
  });
});

describe('spores and dew', () => {
  const p = spores.schema.parse(of('giantsSpores'));
  const f = ferns.schema.parse(of('giantsFerns'));
  const { tips } = layFerns(f, valley, f.seed, 0.5, () => 0);
  const laid = laySpores(p, tips, valley, 2000, 600, p.seed);

  it('rest on the tips of the ferns or lie in the meadow, and glints only on the water', () => {
    for (const a of [laid.home, laid.size, laid.a, laid.b]) expect(finite(a)).toBe(true);
    let resting = 0;
    let glints = 0;
    for (let i = 0; i < laid.count; i++) {
      const [x, y, z] = [laid.home[i * 3]!, laid.home[i * 3 + 1]!, laid.home[i * 3 + 2]!];
      const kind = laid.a[i * 4]!;
      if (kind > 0) {
        resting++;
        expect(tips.some((t) => Math.hypot(t.x - x, t.y + 0.05 - y, t.z - z) < 1e-3)).toBe(true);
      } else if (kind < 0) {
        if (laid.b[i * 4 + 3]! > 0) {
          glints++;
          expect(valley.shore(x, z)).toBeLessThan(0);
        }
      } else if (laid.b[i * 4 + 3]! > 0) expect(Math.abs(azimuthOf(x, z))).toBeGreaterThan(12);
    }
    expect(resting).toBeGreaterThan(700);
    expect(glints).toBeGreaterThan(300);
  });

  it('go up after the front has reached them, softly, and sink again', () => {
    expect(riseAt(-1, 1.5)).toBe(0);
    expect(riseAt(0, 1.5)).toBe(0);
    expect(riseAt(1.5, 1.5)).toBeCloseTo(1, 9);
    expect(riseAt(9, 1.5)).toBeLessThan(0.01);
    let last = 0;
    for (let t = 0; t < 8; t += 1 / 60) {
      const h = riseAt(t, 1.5);
      expect(Math.abs(h - last)).toBeLessThan(0.02);
      last = h;
    }
  });

  it('one after the other, as the front goes out', () => {
    const shape = { x: 6, y: 0.2, z: 0.27 };
    const times = [6, 20, 60, 200].map((d) => frontArrives(10, d, shape));
    expect(times[0]).toBe(10);
    for (let i = 1; i < times.length; i++) expect(times[i]!).toBeGreaterThan(times[i - 1]!);
  });
});

describe('the stars', () => {
  const p = sky.schema.parse(of('giantsSky'));
  const level = valley.river.level;
  const onRiver = (x: number, z: number): boolean => valley.shore(x, z) < -0.6;
  const laid = layStars(p, p.seed, level, onRiver, (n) => Math.round(n * 0.5));

  it('stand over the horizon, a few bright ones among many faint', () => {
    for (const a of [laid.home, laid.size, laid.color, laid.extra]) expect(finite(a)).toBe(true);
    let bright = 0;
    let faint = 0;
    for (let i = 0; i < laid.count; i++) {
      expect(Math.hypot(laid.home[i * 3]!, laid.home[i * 3 + 1]!, laid.home[i * 3 + 2]!)).toBeCloseTo(1, 4);
      expect(laid.home[i * 3 + 1]!).toBeGreaterThan(0);
      if (laid.color[i * 3 + 1]! > 1) bright++;
      if (laid.color[i * 3 + 1]! < 0.3) faint++;
    }
    expect(bright).toBeGreaterThan(20);
    expect(faint).toBeGreaterThan(bright * 12);
  });

  it('are mirrored where the river is, and nowhere else', () => {
    let below = 0;
    for (let i = 0; i < laid.count; i++) {
      if (laid.extra[i * 4] !== 1) continue;
      below++;
      const [x, y, z] = [laid.home[i * 3]!, laid.home[i * 3 + 1]!, laid.home[i * 3 + 2]!];
      const at = mirroredOn(level, (Math.atan2(x, -z) * 180) / Math.PI, (Math.asin(y) * 180) / Math.PI)!;
      expect(onRiver(at.x, at.z)).toBe(true);
    }
    expect(below).toBeGreaterThan(60);
  });

  it('go out as the day comes, the bright ones last', () => {
    for (let i = 0; i < laid.count; i++) expect(laid.extra[i * 4 + 1]!).toBeLessThan(0.62);
  });

  it('crowd in the Milky Way, which leans over the great volcano and keeps clear of the board', () => {
    for (let e = 0; e <= 19; e++) expect(milkyWayAt(p.milkyWay, e)).toBeLessThan(-20);
    const near = (az: number): number => {
      let n = 0;
      for (let i = 0; i < laid.count; i++) {
        if (laid.extra[i * 4] === 1) continue;
        const e = (Math.asin(laid.home[i * 3 + 1]!) * 180) / Math.PI;
        const a = (Math.atan2(laid.home[i * 3]!, -laid.home[i * 3 + 2]!) * 180) / Math.PI;
        if (Math.abs(e - 12) < 4 && Math.abs(a - az) < 3) n++;
      }
      return n;
    };
    expect(near(milkyWayAt(p.milkyWay, 12))).toBeGreaterThan(near(20) * 2);
  });

  it('are where the sums say', () => {
    const [x, y, z] = direction(20, 9);
    const at = mirroredOn(level, 20, 9)!;
    const ground = spotAt(20, (1.1 - level) / Math.tan((9 * Math.PI) / 180));
    expect(at.x).toBeCloseTo(ground.x, 6);
    expect(at.z).toBeCloseTo(ground.z, 6);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9);
  });
});
