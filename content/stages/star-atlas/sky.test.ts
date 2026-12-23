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
import { asSeen, frontDistance, fullness, linearOf, turnedBy } from './shared';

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

  it('stand above the edge of the world, every one of them', () => {
    for (let i = 0; i < stars.sizes.length; i++) {
      const { elevation, azimuth } = seen(place(stars.positions, i));
      expect(elevation).toBeGreaterThan(field.height[0] - 2);
      expect(Math.abs(azimuth)).toBeLessThan(field.width + 6);
    }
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

  it('is drawn evenly close on the sheet: a slope turned to the viewer gets more lines, flat ground no thicker ones', () => {
    const steep = (x: number, z: number): number => -13 + 5 * Math.sin(x * 0.03) * Math.cos(z * 0.05);
    const e = hatching(p, 30_000, steep);
    /** Angles at which lines cross a strip of the picture one degree wide, from its foot up. */
    const gaps: number[] = [];
    for (let strip = -40; strip <= 40; strip += 8) {
      if (Math.abs(strip) < 20) continue;
      const at: number[] = [];
      for (let i = 0; i < e.sizes.length; i++) {
        const [x, y, z] = place(e.positions, i);
        const s = seen([x, y + 1.59, z - 30.33]);
        if (Math.abs(s.azimuth - strip) < 0.4 && (e.extra[i * 4] as number) > 0.45) at.push(s.elevation);
      }
      at.sort((a, b) => a - b);
      for (let i = 1; i < at.length; i++) if ((at[i] as number) - (at[i - 1] as number) > 0.06) gaps.push((at[i] as number) - (at[i - 1] as number));
    }
    gaps.sort((a, b) => a - b);
    expect(gaps.length).toBeGreaterThan(80);
    // On flat ground two lines lie between 0.3 and 0.72 degrees apart: hardly anywhere is there three times as much.
    expect(gaps[Math.floor(gaps.length * 0.5)]).toBeLessThan(p.spacing[1] * 1.15);
    expect(gaps[Math.floor(gaps.length * 0.9)]).toBeLessThan(p.spacing[1] * 3);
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

describe('the light the layers share', () => {
  /** What the picture does to a colour on its way to the screen: the stage's contrast, then the foot of the neutral tone curve. */
  const shown = (c: Vec3, contrast: number): Vec3 => {
    const [r, g, b] = c.map((v) => (v - 0.18) * contrast + 0.18) as [number, number, number];
    const least = Math.min(r, g, b);
    const off = least < 0.08 ? least - 6.25 * least * least : 0.04;
    return [r - off, g - off, b - off];
  };

  it('gives a colour so that it comes out of the tone curve as it was meant', () => {
    const { contrast } = (stage as unknown as { grade: { contrast: number } }).grade;
    for (const hex of ['#0a1728', '#123a5c', '#5c3218', '#b98a4a', '#23506e', '#8a7a5c']) {
      const wanted = linearOf(hex);
      shown(asSeen(hex, contrast), contrast).forEach((v, i) => expect(v, `${hex} ${i}`).toBeCloseTo(wanted[i] as number, 5));
    }
  });

  it("runs a clear's front over the sky as it runs over the land: outward from the board, at an even pace as one sees it", () => {
    let last = 0;
    for (let degrees = 0; degrees <= 45; degrees += 2.5) {
      const d = frontDistance(degrees);
      expect(d).toBeGreaterThan(last);
      if (last > 0) expect(d / last).toBeCloseTo(Math.exp(2.5 / 12.5), 6);
      last = d;
    }
    // Beside the board it is as near as the ground there; at the edge of the picture not as far as the hills are.
    expect(frontDistance(12)).toBeLessThan(15);
    expect(frontDistance(42)).toBeLessThan(150);
  });

  it('draws fewer dots wider and more dots finer, within reason', () => {
    expect(fullness(11_000, 11_000)).toBe(1);
    expect(fullness(11_000, 5_500)).toBeCloseTo(1.34, 2);
    expect(fullness(11_000, 3_850)).toBe(1.5);
    expect(fullness(11_000, 22_000)).toBe(0.8);
    for (const share of [0.5, 0.6, 0.8, 1]) {
      const covered = share * fullness(1000, 1000 * share) ** 2;
      expect(covered).toBeGreaterThan(0.85);
      expect(covered).toBeLessThanOrEqual(1.0001);
    }
    expect(fullness(100, 0)).toBe(1.5);
  });
});
