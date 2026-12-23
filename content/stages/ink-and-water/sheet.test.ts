import { describe, expect, it } from 'vitest';
import { Noise2 } from '@prismfall/sdk';
import { arrivalAt, DEG, EYE, followLight, frontFor, glassAt, lagAt, pointAt, seenAt, shoreAt, turned, valleyAt, WATER, washShare, zSheet } from './sheet';
import stage from './stage.json';

const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const sheet = zSheet.parse(layers.find((l) => l.id === 'paper')!.params.sheet);
const noise = new Noise2(sheet.seed);
const { turning, valley } = sheet;
/** Every light the run passes through, in small steps. */
const lights = Array.from({ length: 201 }, (_, i) => i / 200);
/** Places all over the picture outside the valley, on both sides. */
const places: [number, number][] = [];
for (let az = 22; az <= 44; az += 2) for (let el = -18; el <= 18; el += 4) places.push([az, el], [-az, el]);
const at = (light: number, az: number, el: number, lag = 0): ReturnType<typeof turned> => turned((frontFor(turning, light) - arrivalAt(turning, noise, az, el) - lag) / turning.width);

/** Light of the bare ground and of a middling mark on it, linear: what the eye compares. */
const PAPER = 0.78;
const ground = (t: ReturnType<typeof turned>): number => 0.011 * t.night + PAPER * t.paper;
const mark = (t: ReturnType<typeof turned>): number => ground(t) * (1 - 0.85 * t.ink) + 0.4 * t.night;

describe('the turning from rubbing to painting', () => {
  it('begins untouched and ends dry, for the nearest and the farthest things', () => {
    for (const lag of [lagAt(turning, 40), 0, lagAt(turning, 440)]) {
      for (const [az, el] of places) {
        expect(at(0, az, el, lag)).toMatchObject({ night: 1, ink: 0, paper: 0 });
        const end = at(1, az, el, lag);
        expect(end.night).toBe(0);
        expect(end.ink).toBe(1);
        expect(end.paper).toBeGreaterThan(0.99);
      }
    }
  });

  it('only ever goes forward with the light of the run', () => {
    let front = -Infinity;
    for (const light of lights) {
      expect(frontFor(turning, light)).toBeGreaterThan(front);
      front = frontFor(turning, light);
    }
    for (const [az, el] of places) {
      let before = at(0, az, el);
      for (const light of lights) {
        const now = at(light, az, el);
        expect(now.night).toBeLessThanOrEqual(before.night);
        expect(now.ink).toBeGreaterThanOrEqual(before.ink);
        expect(now.paper).toBeGreaterThanOrEqual(before.paper - 1e-9);
        before = now;
      }
    }
  });

  it('is never grey soup: marks are light on dark or dark on light, and pass from one to the other in the dark', () => {
    for (let phi = -1; phi < 7; phi += 0.02) {
      const t = turned(phi);
      if (ground(t) > 0.05) expect(mark(t) / ground(t)).toBeLessThan(0.5);
      else if (mark(t) > 0.05) expect(ground(t) / mark(t)).toBeLessThan(0.5);
    }
  });

  it('travels as a front from the outer edges inwards: half-way, one part is painted and the other still a rubbing', () => {
    for (const light of [0.25, 0.4, 0.55]) {
      const states = places.map(([az, el]) => at(light, az, el));
      const between = states.filter((t) => t.night < 0.98 && t.paper < 0.4).length / states.length;
      expect(between).toBeLessThan(0.34);
      const share = (from: number, to: number): number => {
        const some = places.filter(([az]) => Math.abs(az) >= from && Math.abs(az) <= to).map(([az, el]) => at(light, az, el).paper);
        return some.reduce((a, b) => a + b, 0) / some.length;
      };
      expect(share(38, 44)).toBeGreaterThan(share(22, 28));
    }
    expect(places.some(([az, el]) => at(0.4, az, el).night === 1)).toBe(true);
    expect(places.some(([az, el]) => at(0.4, az, el).paper > 0.6)).toBe(true);
  });

  it('turns far ridges before the paper around them and near ones after it', () => {
    let last = Infinity;
    for (let d = 20; d < 600; d += 20) {
      expect(lagAt(turning, d)).toBeLessThanOrEqual(last);
      last = lagAt(turning, d);
    }
    expect(lagAt(turning, 440)).toBeLessThan(0);
    expect(lagAt(turning, 40)).toBeGreaterThan(0);
  });

  it('follows the light of the run without a jump', () => {
    // The first frame takes it as it is; from then on the front walks.
    expect(followLight(-1, 0.7, 0.016, turning.follow)).toBe(0.7);
    let light = 0;
    for (let i = 0; i < 600; i++) {
      const next = followLight(light, 1, 1 / 60, turning.follow);
      expect(next - light).toBeLessThan(0.02);
      expect(next).toBeGreaterThanOrEqual(light);
      light = next;
    }
    expect(light).toBeGreaterThan(0.99);
  });
});

describe('the valley behind the board', () => {
  it('leaves hardly any of the paper\'s light behind the well and the boxes beside it, in every state', () => {
    // The paper is at its brightest when all of it has turned and dried: less light is darker still.
    for (let az = -19; az <= 19; az += 0.5) {
      for (let el = -23; el <= 20; el += 1) expect(PAPER * washShare(valley, valleyAt(valley, noise, az, el))).toBeLessThan(0.035);
    }
  });

  it('gives the paper back towards the edges of the picture', () => {
    for (const side of [-1, 1]) {
      let sum = 0;
      for (let el = -20; el <= 18; el += 1) sum += washShare(valley, valleyAt(valley, noise, side * 38, el));
      expect(sum / 39).toBeGreaterThan(0.9);
    }
  });
});

describe('places in the picture', () => {
  it('go there and back', () => {
    for (const [az, el] of places) {
      const seen = seenAt(...pointAt(az, el, 170));
      expect(seen.az).toBeCloseTo(az, 6);
      expect(seen.el).toBeCloseTo(el, 6);
      expect(seen.distance).toBeCloseTo(170, 6);
    }
    expect(pointAt(12, shoreAt(200), 200)[1]).toBeCloseTo(WATER, 6);
  });

  it('are measured on the glass as the lens of the game shows them, so that the moon is round', () => {
    // The camera looks down by two degrees.
    const c = Math.cos(2 * DEG);
    const s = Math.sin(2 * DEG);
    for (const [az, el] of places) {
      const [x, y, z] = pointAt(az, el, 100);
      const ahead = (EYE.z - z) * c - (y - EYE.y) * s;
      const up = (y - EYE.y) * c + (EYE.z - z) * s;
      const g = glassAt(az, el);
      expect(g.x * DEG).toBeCloseTo((x - EYE.x) / ahead, 6);
      expect(g.y * DEG).toBeCloseTo(up / ahead, 6);
    }
  });
});
