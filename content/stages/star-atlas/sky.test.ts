import { describe, expect, it } from 'vitest';
import { scaledCount } from '@prismfall/sdk';
import { placeFigures } from './atlas';
import { beastsSchema } from './beasts';
import { angleBetween, direction, dot3, length3, offAxis, seen, type Vec3 } from './celestial';
import { engravingSchema, hatching } from './engraving';
import { fieldSchema, galaxyDust, starField } from './field';
import { atlasSchema } from './figures';
import { Galaxy, colorIndexAt, fromGalactic, galactic, galaxyFrame, magnitudeAt, starsBrighterThan } from './galaxy';
import { eclipticAxis, gridDots, gridLines, gridSchema } from './grid';
import { leafSchema } from './leaf';
import stage from './stage.json';
import { turnedBy } from './shared';

/** What fills the sky and the land: counts, places and the space left free for the board. */
const layers = (stage as unknown as { environment: { layers: { id: string; params: unknown }[] } }).environment.layers;
const params = (id: string): unknown => layers.find((l) => l.id === id)?.params ?? {};
const field = fieldSchema.parse(params('field'));
const place = (a: Float32Array, i: number): Vec3 => [a[i * 3] as number, a[i * 3 + 1] as number, a[i * 3 + 2] as number];

describe('the random stars', () => {
  const stars = starField(field, 12000);

  it('are three times as many for every step in magnitude, as in the sky', () => {
    const brighter = (m: number): number => stars.magnitudes.filter((x) => x <= m).length;
    for (const m of [5.5, 6.5, 7.5]) expect(brighter(m + 1) / brighter(m)).toBeGreaterThan(2.5);
    for (const m of [6.5, 7.5]) expect(brighter(m + 1) / brighter(m)).toBeLessThan(3.6);
    expect(starsBrighterThan(field.stars.limit - 2, 9000, field.stars.limit)).toBeCloseTo(1000, 6);
    expect(magnitudeAt(1 / 9, field.stars.limit)).toBeCloseTo(field.stars.limit - 2, 6);
    expect(Math.min(...stars.magnitudes)).toBeGreaterThanOrEqual(field.stars.brightest);
  });

  it('leave the sky behind the board to a few faint ones', () => {
    let inside = 0;
    let all = 0;
    for (let i = 0; i < stars.sizes.length; i++) {
      const off = offAxis(place(stars.positions, i));
      if (off < 12) {
        inside++;
        expect(stars.magnitudes[i] as number).toBeGreaterThanOrEqual(field.calm.faintest);
      }
      if (off > 24 && off < 36) all++;
    }
    // Per area of sky, far fewer than beside the board.
    const area = (a: number, b: number): number => Math.cos((a * Math.PI) / 180) - Math.cos((b * Math.PI) / 180);
    expect(inside / area(0, 12)).toBeLessThan((all / area(24, 36)) * 0.75);
    expect(inside).toBeGreaterThan(10);
  });

  it('have the colours of real stars: some blue, most white to yellow, few red', () => {
    let blue = 0;
    let red = 0;
    for (let i = 0; i < 2000; i++) {
      const c = colorIndexAt((i + 0.5) / 2000, (i * 0.618) % 1, 7);
      if (c < 0) blue++;
      if (c > 1.35) red++;
      expect(c).toBeGreaterThan(-0.35);
      expect(c).toBeLessThan(1.8);
    }
    expect(blue / 2000).toBeGreaterThan(0.1);
    expect(red / 2000).toBeLessThan(0.08);
  });

  it('are the same in every world built', () => {
    expect(starField(field, 300).positions).toEqual(starField(field, 300).positions);
  });
});

describe('the Milky Way', () => {
  const frame = galaxyFrame(field.galaxy);
  const galaxy = new Galaxy(field.galaxy.seed);

  it('is a band through two places of the picture, brightest at its middle', () => {
    expect(galactic(frame, direction(...field.galaxy.centre)).b).toBeCloseTo(0, 6);
    expect(galactic(frame, direction(...field.galaxy.through)).b).toBeCloseTo(0, 6);
    expect(angleBetween(fromGalactic(frame, 0, 0), direction(...field.galaxy.centre))).toBeCloseTo(0, 5);
    for (const [l, b] of [[12, 3], [-40, -6], [70, 1]] as const) {
      const back = galactic(frame, fromGalactic(frame, l, b));
      expect(back.l).toBeCloseTo(l, 6);
      expect(back.b).toBeCloseTo(b, 6);
    }
    expect(galaxy.glow(0, 0)).toBeGreaterThan(galaxy.glow(60, 0) * 1.4);
    expect(galaxy.glow(0, 22)).toBeLessThan(0.02);
  });

  it('is split by dark lanes', () => {
    let dark = 0;
    let bright = 0;
    for (let l = 0; l < 40; l += 0.5) {
      const across = Array.from({ length: 33 }, (_, i) => galaxy.at(l, (i - 16) * 0.4));
      const deepest = Math.min(...across.slice(8, 25));
      const best = Math.max(...across);
      bright += best;
      dark += deepest;
    }
    expect(dark).toBeLessThan(bright * 0.3);
    for (let i = 0; i < 500; i++) {
      const v = galaxy.at((i % 50) * 3 - 75, (i % 23) - 11);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('is laid as dust where it is thick, and thinned behind the board', () => {
    const dust = galaxyDust(field, 6000);
    expect(dust.sizes.length).toBe(6000);
    let near = 0;
    let behind = 0;
    for (let i = 0; i < dust.sizes.length; i++) {
      const at = place(dust.positions, i);
      if (Math.abs(galactic(frame, at).b) < 9) near++;
      if (offAxis(at) < 10) behind++;
      expect(length3(at)).toBeGreaterThan(400);
    }
    expect(near / 6000).toBeGreaterThan(0.85);
    expect(behind / 6000).toBeLessThan(0.05);
  });
});

describe('the grid', () => {
  const p = gridSchema.parse(params('grid'));
  const atlas = atlasSchema.parse(params('figures'));
  const figures = placeFigures(atlas.figures, atlas.distance, atlas.front);
  const axis = eclipticAxis({ figures }, p.ecliptic.figure, p.ecliptic.star);

  it("runs the ecliptic through the Lion's heart, at its true slope there", () => {
    const leo = figures.find((f) => f.plan.id === 'leo');
    const i = leo?.constellation.stars.findIndex((s) => s.name === 'Regulus') ?? -1;
    const regulus = leo?.stars[i] as Vec3;
    expect(Math.abs(90 - angleBetween(axis, regulus))).toBeLessThan(0.01);
    // In Leo it climbs towards the right by some twenty degrees (and the figure itself is turned a little).
    const slope = Math.atan2(Math.hypot(axis[0], axis[2]), axis[1]) * (180 / Math.PI);
    expect(slope).toBeGreaterThan(8);
    expect(slope).toBeLessThan(40);
  });

  it('leaves the board free, and engraves everything between the first stroke and the last', () => {
    const dots = gridDots(p, gridLines(p, direction(6, 58), axis, 0.4));
    expect(dots.count).toBeGreaterThan(500);
    for (let i = 0; i < dots.count; i++) {
      expect(offAxis(place(dots.positions, i))).toBeGreaterThan(p.calm[0] - 0.1);
      expect(dots.extra[i * 4] as number).toBeGreaterThanOrEqual(0);
      expect(dots.extra[i * 4] as number).toBeLessThanOrEqual(1);
    }
  });
});

describe('the engraved land', () => {
  const p = engravingSchema.parse(params('engraving'));
  const hills = (x: number, z: number): number => -13 + 3 * Math.sin(x * 0.05) * Math.cos(z * 0.04);

  it('lies on the ground, bends with it, and swells on the lit slopes', () => {
    const e = hatching(p, 6000, hills);
    let lit = 0;
    let shade = 0;
    let n = 0;
    for (let i = 0; i < e.sizes.length; i++) {
      const [x, y, z] = place(e.positions, i);
      expect(y - hills(x, z)).toBeGreaterThan(0);
      expect(y - hills(x, z)).toBeLessThan(1.2);
      expect(Number.isFinite(e.sizes[i])).toBe(true);
      const press = e.extra[i * 4] as number;
      const slope = dot3(place(e.normals, i), direction(p.lightFrom, 0));
      if (slope > 0.08) lit += press;
      else if (slope < -0.08) shade += press;
      n++;
    }
    expect(n).toBeGreaterThan(5000);
    expect(lit).toBeGreaterThan(shade * 1.5);
  });

  it('is fainter in front of the board', () => {
    const e = hatching(p, 6000, hills);
    for (let i = 0; i < e.sizes.length; i++) {
      const [x, y, z] = place(e.positions, i);
      const off = offAxis([x, y + 1.59, z - 30.33]);
      if (off < p.calm.degrees[0]) expect(e.extra[i * 4 + 1] as number).toBeCloseTo(p.calm.share, 5);
      if (off > p.calm.degrees[1]) expect(e.extra[i * 4 + 1] as number).toBeCloseTo(1, 5);
    }
  });
});

describe('the budget', () => {
  it('stays within 160,000 dots at High, bodies and leaf included', () => {
    const beasts = beastsSchema.parse(params('beasts'));
    const atlas = atlasSchema.parse(params('figures'));
    const leaf = leafSchema.parse(params('leaf'));
    const grid = gridSchema.parse(params('grid'));
    const land = engravingSchema.parse(params('engraving'));
    const stars = atlas.figures.length * 12;
    const at = (detail: 'high' | 'low'): number =>
      [field.stars.count, field.dust.count, grid.count, atlas.line.count, stars * (2 + atlas.star.rays), beasts.dots * 2, beasts.dots * 2 * beasts.bole.share, beasts.stream.count, land.count, leaf.count, leaf.motes.count * 5].reduce((n, c) => n + scaledCount(c, detail, 1), 0);
    expect(at('high')).toBeLessThan(160_000);
    expect(at('low')).toBeLessThan(60_000);
  });
});

describe('the turning of the sky', () => {
  it('is a slow swing without a jump that stays within its range', () => {
    const t = { pole: [6, 58] as const, range: 1.2, period: 260 };
    let last = turnedBy(t, 0);
    for (let s = 0.1; s < 600; s += 0.1) {
      const now = turnedBy(t, s);
      expect(Math.abs(now - last)).toBeLessThan(0.0001);
      expect(Math.abs(now)).toBeLessThanOrEqual((1.2 * Math.PI) / 180 + 1e-9);
      last = now;
    }
    expect(seen(direction(0, 10)).elevation).toBeCloseTo(10, 6);
  });
});
