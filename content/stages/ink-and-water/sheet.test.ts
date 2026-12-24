import { describe, expect, it } from 'vitest';
import { Color, DataUtils } from 'three/webgpu';
import { Noise2 } from '@prismfall/sdk';
import { arrivalAt, bakeField, bakeGrain, BRUSH, colouredBy, DEG, EYE, FIELD, followLight, frontFor, glassAt, GRAIN, lagAt, paintedBy, pointAt, restOf, seenAt, shoreAt, turned, valleyAt, washShare, WATER, wetAt, zInk, zSheet } from './sheet';
import stage from './stage.json';

const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const paper = layers.find((l) => l.id === 'paper')!.params;
const sheet = zSheet.parse(paper.sheet);
const inks = zInk.parse(paper.ink);
const noise = new Noise2(sheet.seed);
const { turning, valley } = sheet;
/** Every light the run passes through, in small steps. */
const lights = Array.from({ length: 201 }, (_, i) => i / 200);
/** Places all over the picture outside the valley, on both sides. */
const places: [number, number][] = [];
for (let az = 22; az <= 44; az += 2) for (let el = -18; el <= 18; el += 4) places.push([az, el], [-az, el]);
const at = (light: number, az: number, el: number, lag = 0): ReturnType<typeof turned> => turned((frontFor(turning, light) - arrivalAt(turning, noise, az, el) - lag) / turning.width);

type Rgb = [number, number, number];
const linear = (hex: string): Rgb => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
/** What the eye sees of a colour's light. */
const lightOf = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
const GOLD = linear(inks.paper);
const INDIGO = linear(inks.stone);
const SILVER = linear(inks.moonlit).map((v) => v * 0.45) as Rgb;
/** The bare silk and a strong mark on it, a place's turning as it stands (`turningNode` and the mountains' skin, in short). */
const silk = (t: ReturnType<typeof turned>): Rgb => {
  const wash = washShare(valley, 0.9 * (1 - t.paper));
  return [0, 1, 2].map((c) => INDIGO[c]! * 0.95 * t.night + GOLD[c]! * wash[c]! * t.ink) as Rgb;
};
const mark = (t: ReturnType<typeof turned>): Rgb => silk(t).map((v, c) => v * (1 - 0.92 * t.ink) + SILVER[c]! * t.night) as Rgb;

describe('the turning from silver on indigo to ink on gold', () => {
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
      const [ground, drawn] = [lightOf(silk(t)), lightOf(mark(t))];
      if (ground > 0.05) expect(drawn / ground, `at ${phi.toFixed(2)}`).toBeLessThan(0.5);
      else if (drawn > 0.05) expect(ground / drawn, `at ${phi.toFixed(2)}`).toBeLessThan(0.5);
    }
  });

  it('comes up as gold through a blue-green wash: every shade on the way has a colour of its own', () => {
    let last = 0;
    for (let wash = 1; wash >= 0; wash -= 0.02) {
      const c = GOLD.map((v, i) => v * washShare(valley, wash)[i]!);
      const [low, high] = [Math.min(...c), Math.max(...c)];
      expect(1 - low / high, `wash ${wash.toFixed(2)}`).toBeGreaterThan(0.4);
      // Green goes first, red comes last: nothing on the way is brown like something burnt.
      if (wash > 0.35) expect(c[1]!, `wash ${wash.toFixed(2)}`).toBeGreaterThan(c[0]!);
      expect(lightOf(c)).toBeGreaterThan(last);
      last = lightOf(c);
    }
  });

  it('travels as a front from the outer edges inwards: half-way, one part is painted and the other still in its night', () => {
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

  it('turns far ridges before the silk around them and near ones after it', () => {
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

describe('how far the painting has come', () => {
  it('is the progress of the run, the light where there is no progress, and everything in the menus', () => {
    expect(paintedBy(0, 0)).toBe(0);
    expect(paintedBy(0.7, 0.99)).toBe(0.7);
    expect(paintedBy(0, 1)).toBe(1);
    for (let i = 1; i < lights.length; i++) expect(paintedBy(0, lights[i]!)).toBeGreaterThanOrEqual(paintedBy(0, lights[i - 1]!));
    // Zen has no progress: by its light most of the picture is painted, but not all at once.
    expect(paintedBy(0, 0.9)).toBeGreaterThan(0.5);
    expect(paintedBy(0, 0.9)).toBeLessThan(0.7);
  });

  it('lays the mineral colours after the ink, and all of them well before the end', () => {
    expect(colouredBy(0, 0)).toBe(0);
    expect(colouredBy(0.2, 0.2)).toBeLessThan(0.05);
    expect(colouredBy(0.3, 0.5)).toBeGreaterThan(0.2);
    expect(colouredBy(0.3, 0.5)).toBeLessThan(0.45);
    expect(colouredBy(0.5, 0.95)).toBeLessThan(0.8);
    expect(colouredBy(0.8, 1)).toBe(1);
    expect(colouredBy(0, 1)).toBe(1);
  });
});

describe('the pool of night behind the board', () => {
  /** Most light the silk has at an azimuth, anywhere from the top to the bottom, on either side: when all of it has turned and dried. */
  const lightAt = (az: number): number => {
    let most = 0;
    for (const side of [-1, 1]) for (let el = -23; el <= 20; el += 1) most = Math.max(most, lightOf(GOLD.map((v, c) => v * washShare(valley, valleyAt(valley, noise, side * az, el))[c]!)));
    return most;
  };

  it('keeps the silk dark behind the well, and behind the boxes beside it', () => {
    // The well reaches 9.2 degrees from the middle, the held piece and the next ones 15.4.
    for (let az = 0; az <= 9.5; az += 0.5) expect(lightAt(az)).toBeLessThan(0.05);
    for (let az = 10; az <= 15.4; az += 0.6) expect(lightAt(az)).toBeLessThan(0.08);
  });

  it('is not black: a deep blue-green', () => {
    const c = GOLD.map((v, i) => v * washShare(valley, 1)[i]!);
    expect(lightOf(c)).toBeGreaterThan(0.025);
    expect(c[2]!).toBeGreaterThan(c[1]!);
    expect(c[1]!).toBeGreaterThan(c[0]! * 4);
  });

  it('gives the gold back towards the edges of the picture', () => {
    for (let az = 27; az <= 44; az += 1) expect(lightAt(az)).toBeGreaterThan(lightOf(GOLD) * 0.98);
  });

  it('goes when there is no board, and is back before the first piece has fallen', () => {
    const menu = { daylight: 1, progress: 0, stackHeight: 0 };
    const game = { daylight: 1, progress: 0.4, stackHeight: 0.2 };
    let rest = 0;
    for (let t = 0; t < 3.1; t += 1 / 60) {
      const next = restOf(rest, 1 / 60, menu);
      expect(next).toBeGreaterThanOrEqual(rest);
      rest = next;
    }
    expect(rest).toBe(1);
    for (let t = 0; t < 0.75; t += 1 / 60) rest = restOf(rest, 1 / 60, game);
    expect(rest).toBe(0);
    // A new run begins in the dark; a run late in the day with an empty board has progress.
    expect(restOf(0, 1, { daylight: 0, progress: 0, stackHeight: 0 })).toBe(0);
    expect(restOf(0, 1, { daylight: 1, progress: 0.9, stackHeight: 0 })).toBe(0);
  });
});

describe('the wet brush of a clear', () => {
  const seconds = Array.from({ length: 300 }, (_, i) => i / 30);

  it('is at the edges of the picture within a second or so, the foot of a mountain after its summit', () => {
    const when = (az: number, down: number): number => seconds.find((t) => wetAt(t, 1, az, down, sheet.drying) > 0.5)!;
    expect(when(12, 0)).toBeLessThan(0.4);
    expect(when(40, 0)).toBeLessThan(1.3);
    expect(when(40, 1)).toBeLessThan(1.9);
    for (const az of [12, 24, 40]) expect(when(az, 1) - when(az, 0)).toBeCloseTo(BRUSH.fall, 1);
    for (let az = 12; az < 44; az += 4) expect(when(az + 4, 0)).toBeGreaterThanOrEqual(when(az, 0));
  });

  it('comes softly and dries slowly, without a jump', () => {
    for (const az of [12, 24, 40]) {
      let last = 0;
      for (const t of seconds) {
        const wet = wetAt(t, 1, az, 0.5, sheet.drying);
        expect(Math.abs(wet - last)).toBeLessThan(0.18);
        last = wet;
      }
      expect(wetAt(9.9, 1, az, 0.5, sheet.drying)).toBeLessThan(0.08);
      expect(wetAt(3, 1, az, 0.5, sheet.drying)).toBeGreaterThan(0.4);
    }
    expect(wetAt(1, 0, 20, 0.5, sheet.drying)).toBe(0);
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

describe('what is baked', () => {
  it('says of every place when it turns and how deep it lies in the pool', () => {
    const data = bakeField(sheet);
    const { width, height, az, el } = FIELD;
    expect(data.length).toBe(width * height * 4);
    const read = (x: number, y: number, channel: number): number => {
      const i = Math.round(((x + az) / (2 * az)) * width - 0.5);
      const j = Math.round(((y - el[0]) / (el[1] - el[0])) * height - 0.5);
      return DataUtils.fromHalfFloat(data[(j * width + i) * 4 + channel]!);
    };
    for (let i = 0; i < data.length; i += 7) {
      const v = DataUtils.fromHalfFloat(data[i]!);
      expect(v >= 0 && v <= 1).toBe(true);
    }
    for (const [x, y] of places) {
      expect(read(x, y, 0)).toBeCloseTo(arrivalAt(turning, noise, x, y), 1);
      expect(read(x, y, 1)).toBeCloseTo(valleyAt(valley, noise, x, y), 1);
    }
    expect(read(0, 0, 1)).toBeCloseTo(1, 3);
    expect(read(60, 0, 0)).toBe(0);
  });

  it('is a grain that tiles without a seam and is grey on the whole', () => {
    const data = bakeGrain(sheet.seed + 100);
    expect(data.length).toBe(GRAIN * GRAIN * 4);
    const at1 = (i: number, j: number, c: number): number => data[((j % GRAIN) * GRAIN + (i % GRAIN)) * 4 + c]!;
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      let seam = 0;
      let inside = 0;
      for (let j = 0; j < GRAIN; j++) {
        for (let i = 0; i < GRAIN; i++) sum += at1(i, j, c);
        seam += Math.abs(at1(GRAIN - 1, j, c) - at1(GRAIN, j, c)) + Math.abs(at1(j, GRAIN - 1, c) - at1(j, GRAIN, c));
        inside += Math.abs(at1(100, j, c) - at1(101, j, c)) + Math.abs(at1(j, 100, c) - at1(j, 101, c));
      }
      expect(Math.abs(sum / GRAIN ** 2 / 255 - 0.5), `channel ${c}`).toBeLessThan(0.04);
      expect(seam, `channel ${c}`).toBeLessThan(inside * 1.6 + 60);
    }
  });
});
