import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { SHARES, crystals, spectrum } from './crystals';
import { dust, placeDust } from './dust';
import { display } from './glints';
import { IceField } from './iceField';
import { ARCS, DEG, EYE, altitudeOf, azimuthFrom, bend, direction, dot3, iceIndex, inPicture, makeLens, minDeviation, openness, trace, type Arc, type Vec } from './optics';
import { smoke, placeSmoke } from './smoke';
import { placeDrift, spindrift, waterOn } from './spindrift';
import { placeStars } from './sky';
import { frameOf, intoBody, placeRipples, shows, whale } from './whale';
import { zWorld } from './shared';

const world = zWorld.parse({});
const lens = makeLens(world.outerRing);
const field = new IceField({ spread: world.wind.spread });
const [low, high] = [world.light.moon, world.light.sun];
const noon = direction(0, (low + high) / 2);

/** The direction of a place from the player's eye. */
function seen(x: number, y: number, z: number): Vec {
  const d = [x - EYE[0], y - EYE[1], z - EYE[2]] as const;
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
}
const share = (n: number, of: number): number => n / Math.max(1, of);

describe('the crystals of the display', () => {
  const p = display.schema.parse({});
  const cloud = crystals({
    count: 9000,
    seed: p.seed,
    altitudes: [low, high],
    lens,
    calm: world.calm,
    shares: p.shares,
    wobble: p.wobble,
    beyond: p.beyond,
    stray: p.stray,
    distance: p.distance,
    pixels: p.pixels,
    period: p.period,
    aspect: 2560 / 1080,
  });
  /** Every crystal: its arc and the ice's index for its colour, and where it flashes with the light at `altitude` (true angles, and as shown). */
  const flashes = (altitude: number): { arc: Arc; index: number; v: Vec; shown: Vec }[] => {
    const light = direction(0, altitude);
    const out: { arc: Arc; index: number; v: Vec; shown: Vec }[] = [];
    for (let i = 0; i < cloud.count; i++) {
      const v: [number, number, number] = [0, 0, 0];
      const shown: [number, number, number] = [0, 0, 0];
      const face = (a: Float32Array): Vec => [a[i * 4]!, a[i * 4 + 1]!, a[i * 4 + 2]!];
      const index = iceIndex(cloud.extraB[i * 4 + 3]!);
      expect(trace(light, face(cloud.extra), face(cloud.extraB), index, v)).toBe(true);
      bend(v, light, lens, shown);
      out.push({ arc: ARCS[Math.floor(cloud.extra[i * 4 + 3]!)]!, index, v, shown });
    }
    return out;
  };
  const all = flashes((low + high) / 2);
  const of = (arc: Arc): typeof all => all.filter((c) => c.arc === arc);
  const apart = (v: Vec): number => Math.acos(Math.min(1, dot3(v, noon))) / DEG;

  it('are all found, and shared out as asked', () => {
    expect(cloud.count).toBe(9000);
    for (const a of ARCS) expect(share(of(a).length, cloud.count)).toBeCloseTo(SHARES[a], 2);
  });

  it('draw the two rings where ice draws them: nothing inside, densest at the edge', () => {
    for (const [arc, wedge] of [['halo22', 60], ['halo46', 90]] as const) {
      // How far outside the edge of its own colour each crystal flashes: red stands innermost.
      const beyond = of(arc).map((c) => apart(c.v) - minDeviation(wedge, c.index));
      expect(Math.min(...beyond)).toBeGreaterThan(-0.01);
      const within = (a: number, b: number): number => beyond.filter((x) => x >= a && x < b).length;
      expect(within(0, 3)).toBeGreaterThan(beyond.length * 0.5);
      expect(within(0, 2)).toBeGreaterThan(within(4, 6) * 2.5);
    }
  });

  it('draw the sundogs at the height of the light, left and right alike', () => {
    const dogs = of('dogs');
    const left = dogs.filter((c) => c.v[0] < 0);
    expect(share(left.length, dogs.length)).toBeGreaterThan(0.45);
    expect(share(left.length, dogs.length)).toBeLessThan(0.55);
    const height = dogs.map((c) => altitudeOf(c.v) - (low + high) / 2);
    expect(Math.abs(height.reduce((s, x) => s + x, 0) / height.length)).toBeLessThan(0.2);
    expect(share(height.filter((x) => Math.abs(x) < 3).length, height.length)).toBeGreaterThan(0.85);
    for (const c of dogs) expect(Math.abs(azimuthFrom(c.v, noon))).toBeGreaterThan(20.5);
  });

  it('follow the light when it climbs: the same crystals, further up', () => {
    const mean = (altitude: number): number => {
      const dogs = flashes(altitude).filter((c) => c.arc === 'dogs');
      return dogs.reduce((s, c) => s + altitudeOf(c.v), 0) / dogs.length;
    };
    expect(mean(high) - mean(low)).toBeCloseTo(high - low, 0);
  });

  it('leave the middle of the picture quiet and fill what is beside it, at 21:9 and at 16:9', () => {
    for (const c of all) expect(openness(c.shown, world.calm)).toBeGreaterThan(0);
    const open = all.filter((c) => openness(c.shown, world.calm) > 0.4).length;
    expect(share(open, all.length)).toBeGreaterThan(0.8);
    expect(share(all.filter((c) => inPicture(c.shown, 2560 / 1080)).length, all.length)).toBeGreaterThan(0.6);
    expect(share(all.filter((c) => inPicture(c.shown, 16 / 9)).length, all.length)).toBeGreaterThan(0.45);
  });

  it('are white all together, though each has one colour', () => {
    const c: [number, number, number] = [0, 0, 0];
    const sum = [0, 0, 0];
    for (let i = 0; i < 256; i++) {
      spectrum((i + 0.5) / 256, c);
      for (let k = 0; k < 3; k++) sum[k]! += c[k]! / 256;
    }
    for (const x of sum) expect(x).toBeCloseTo(1, 1);
    expect(spectrum(0)[0]).toBeGreaterThan(spectrum(0)[2] * 8);
    expect(spectrum(0.75)[2]).toBeGreaterThan(spectrum(0.75)[0] * 3);
  });
});

describe('the sea smoke', () => {
  const p = smoke.schema.parse({});
  const placed = placeSmoke(field, 6000, world.calm, p);

  it('rises from open water only, beside the board', () => {
    expect(placed.count).toBe(6000);
    for (let i = 0; i < placed.count; i++) {
      const [x, z] = [placed.positions[i * 3]!, placed.positions[i * 3 + 2]!];
      expect(field.lead(x, z)).toBeLessThanOrEqual(0);
      expect(openness(seen(x, field.o.base + 3, z), world.calm)).toBeGreaterThanOrEqual(0.2);
    }
  });

  it('stands in plumes near by as well as far out', () => {
    const plumes = new Map<number, number>();
    for (let i = 0; i < placed.count; i++) if (placed.extraB[i * 4 + 3] === 0) plumes.set(placed.extraB[i * 4 + 2]!, Math.hypot(placed.positions[i * 3]! - EYE[0], placed.positions[i * 3 + 2]! - EYE[2]));
    const far = [...plumes.values()];
    expect(far.length).toBeGreaterThan(20);
    expect(far.filter((d) => d < 90).length).toBeGreaterThan(5);
    expect(far.filter((d) => d > 140).length).toBeGreaterThan(5);
  });
});

describe('the spindrift', () => {
  const p = spindrift.schema.parse({});
  const placed = placeDrift(field, world.wind.spread, 6000, p);

  it('streams past the board on both sides and never across it', () => {
    const aside = Math.sin(world.wind.spread * DEG);
    const ahead = Math.cos(world.wind.spread * DEG);
    let open = 0;
    let n = 0;
    const sides = new Set<number>();
    for (let i = 0; i < placed.count; i++) {
      const side = Math.sign(placed.extra[i * 4 + 3]!);
      sides.add(side);
      const length = placed.extra[i * 4 + 2]!;
      for (const q of [0.2, 0.5, 0.8]) {
        const x = placed.positions[i * 3]! + side * aside * length * q;
        const z = placed.positions[i * 3 + 2]! + ahead * length * q;
        // Nearer than the board it has long turned aside.
        if (z > -20) expect(x * side).toBeGreaterThan(9);
        n++;
        if (openness(seen(x, placed.positions[i * 3 + 1]!, z), world.calm) > 0.5) open++;
      }
    }
    expect(sides).toEqual(new Set([-1, 1]));
    expect(share(open, n)).toBeGreaterThan(0.6);
  });

  it('knows where a ribbon crosses open water, so that its snow can fall into it', () => {
    // Straight across the left lead, and along the ice beside it.
    const [from, to, none] = waterOn(field, -45, -24, 1, 0, 40);
    expect(field.lead(-45 + 40 * (from + 0.02), -24)).toBeLessThan(0.3);
    expect(field.lead(-45 + 40 * (to + 0.04), -24)).toBeGreaterThan(0);
    expect((to - from) * 40).toBeGreaterThan(5);
    expect(none).toBeGreaterThan(1);
    expect(waterOn(field, -12, -60, 0, 1, 40)).toEqual([2, 2, 2, 2]);
    for (let i = 0; i < placed.count; i += 97) {
      const [a, b, c, d] = placed.extraB.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
      expect(b).toBeGreaterThanOrEqual(a);
      expect(b - a).toBeGreaterThanOrEqual(d - c);
    }
  });
});

describe('the diamond dust', () => {
  const p = dust.schema.parse({});
  const placed = placeDust(field, { snow: 5000, air: 800 }, { calm: world.calm, lens, altitude: (low + high) / 2 }, p);

  it('lies on the snow, not on the water and not under the board', () => {
    expect(placed.count).toBe(5800);
    for (let i = 0; i < placed.count; i++) {
      if (placed.extraB[i * 4 + 3] === 1) continue;
      const [x, y, z] = [placed.positions[i * 3]!, placed.positions[i * 3 + 1]!, placed.positions[i * 3 + 2]!];
      expect(field.lead(x, z)).toBeGreaterThan(0.3);
      expect(y).toBeCloseTo(field.height(x, z) + 0.05, 4);
      expect(openness(seen(x, field.o.base, z), world.calm)).toBeGreaterThan(0);
    }
  });

  it('hangs no crystal in the lens', () => {
    for (let i = 5000; i < placed.count; i++) expect(Math.hypot(placed.positions[i * 3]! - EYE[0], placed.positions[i * 3 + 1]! - EYE[1], placed.positions[i * 3 + 2]! - EYE[2])).toBeGreaterThan(7);
  });
});

describe('the stars', () => {
  it('stand above the horizon, most of them in the strip of sky the game shows', () => {
    const s = placeStars(2000, 300, 23);
    let shown = 0;
    for (let i = 0; i < 2300; i++) {
      const v = [s.positions[i * 3]!, s.positions[i * 3 + 1]!, s.positions[i * 3 + 2]!] as const;
      const l = Math.hypot(...v);
      expect(v[1]).toBeGreaterThanOrEqual(0);
      if (inPicture([v[0] / l, v[1] / l, v[2] / l], 2560 / 1080)) shown++;
    }
    expect(shown).toBeGreaterThan(900);
  });
});

describe('the whale', () => {
  it('is found by its shape, whichever way the model lies', () => {
    // A body: narrow nose, deep middle, broad flukes.
    const make = (sign: 1 | -1): Float32Array => {
      const out: number[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const wide = t > 0.94 ? 4.5 : 0.8 + 2.4 * Math.sin(Math.min(1, t * 1.6) * Math.PI);
        const deep = 0.4 + 2.4 * Math.sin(Math.min(1, t * 1.6) * Math.PI);
        for (const s of [-1, 1]) out.push(sign * (t * 28 - 9), 3 + s * deep, s * wide);
      }
      return Float32Array.from(out);
    };
    for (const sign of [1, -1] as const) {
      const p = make(sign);
      const f = frameOf(p);
      expect(f.head).toBe(-sign);
      expect(f.length).toBeCloseTo(28, 5);
      expect(f.y).toBeCloseTo(3, 1);
      const body = intoBody(p, f);
      const along = Array.from({ length: body.length / 3 }, (_, i) => body[i * 3 + 2]!);
      // The nose ahead, the flukes behind, one length in all.
      expect(Math.max(...along)).toBeCloseTo(0.32, 5);
      expect(Math.min(...along)).toBeCloseTo(-0.68, 5);
    }
  });

  it('keeps the dots that ever come out of the water: back and tail, not belly and flippers', () => {
    expect(shows(0.08, 0.1)).toBe(true);
    expect(shows(-0.07, -0.6)).toBe(true);
    expect(shows(-0.07, 0.1)).toBe(false);
  });

  it('breathes in open water, clear of the board and inside a 16:9 picture', () => {
    const p = whale.schema.parse({});
    expect(p.places.length).toBe(2);
    for (const place of p.places) {
      const run = Math.hypot(place.to[0] - place.at[0], place.to[1] - place.at[1]);
      const [dx, dz] = [(place.to[0] - place.at[0]) / run, (place.to[1] - place.at[1]) / run];
      for (let along = 0; along <= 1; along += 0.05) {
        const x = place.at[0] + dx * along * p.length;
        const z = place.at[1] + dz * along * p.length;
        // Room for its body on both sides.
        expect(field.lead(x, z)).toBeLessThan(-1.2);
        for (const y of [0, 5, p.blow.height]) {
          const v = seen(x, field.o.base + y, z);
          expect(openness(v, world.calm)).toBeGreaterThan(0.95);
          expect(inPicture(v, 16 / 9)).toBe(true);
        }
      }
      const ripples = placeRipples(field, 300, p.length, place, seeded(4));
      let wet = 0;
      for (let i = 0; i < 300; i++) if (field.lead(ripples[i * 2]!, ripples[i * 2 + 1]!) < 0) wet++;
      expect(wet).toBe(300);
    }
  });
});
