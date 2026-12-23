import { beforeAll, describe, expect, it } from 'vitest';
import {
  EDGE,
  FAR_TRACK,
  FIELD,
  FRONT,
  FRONTS,
  GORGE,
  ICE,
  LAND_FAR,
  LEDGE,
  MARGIN,
  PERIOD,
  PLAIN,
  REGION_COUNT,
  RIVER,
  ROW_SHOWN,
  SEA,
  SWELLS,
  VIEW,
  Country,
  brow,
  farTrack,
  frontPassed,
  groundAt,
  regionAtNumber,
  regionHeights,
  rowsAt,
  seenAt,
  shares,
  swellAt,
  toContour,
  toCrack,
  toRow,
  wallAway,
  wrapLength,
  wrapShare,
} from './country';
import { Num, blend, clamp01, hash2, mod, num, ramp, smooth, tent, unramp, valueOf, type Real } from './maths';
import { TILE, buildLandTile, tileReader, type TileReader } from './tile';

const v = (r: Real): number => valueOf(r);
/** Places all over the country: along the line, and away from it. */
const PLACES: [number, number][] = [];
for (let s = 13; s < PERIOD; s += 611) for (const a of [2, 9, 17, 30, 46, 62, 90, 130, 150, 185, 240, 330, 460, 620]) PLACES.push([s, a]);

let tile: TileReader;
let country: Country;
beforeAll(async () => {
  tile = tileReader(await buildLandTile(7, 256));
  country = new Country(tile);
});

describe('the arithmetic', () => {
  it('means the same for numbers as it does in a shader', () => {
    expect(v(num(-1.25).fract())).toBeCloseTo(0.75, 12);
    expect(v(num(-1.25).floor())).toBe(-2);
    expect(v(num(8).log2().exp2())).toBeCloseTo(8, 12);
    expect(v(blend(num(2), 6, num(0.25)))).toBe(3);
    expect([-2, -0.5, 0, 0.5, 2].map((x) => v(tent(num(x))))).toEqual([0, 0.5, 1, 0.5, 0]);
    for (const [from, to] of [[2, 5], [5, 2]] as const) for (let x = 0; x < 7; x += 0.3) expect(v(ramp(num(x), from, to))).toBeCloseTo(smooth(from, to, x), 12);
  });

  it('finds the way back through a ramp', () => {
    for (let t = 0; t <= 1; t += 0.05) expect(v(unramp(ramp(num(t), 0, 1)))).toBeCloseTo(t, 6);
  });

  it('throws even dice', () => {
    const throws = Array.from({ length: 2000 }, (_, i) => v(hash2(num(i % 53), num(Math.floor(i / 53)))));
    expect(throws.every((x) => x >= 0 && x < 1)).toBe(true);
    for (let k = 0; k < 10; k++) expect(throws.filter((x) => Math.floor(x * 10) === k).length).toBeGreaterThan(140);
  });
});

describe('the land', () => {
  it('comes round after the period, and is a number everywhere', () => {
    expect(PERIOD % TILE).toBe(0);
    for (const [s, a] of PLACES) {
      for (let k = 0; k < REGION_COUNT; k++) {
        const h = country.heightIn(k, s, a);
        expect(Number.isFinite(h)).toBe(true);
        expect(h).toBeGreaterThan(RIVER - 3);
        expect(h).toBeLessThan(140);
        expect(country.heightIn(k, s + PERIOD, a)).toBeCloseTo(h, 4);
      }
    }
  });

  it('is low beside the line: nothing stands between the window and the country', () => {
    for (let s = 0; s < PERIOD; s += 97) for (let k = 0; k < REGION_COUNT; k++) for (const a of [0, 4, 9, 15]) expect(country.heightIn(k, s, a)).toBeLessThan(-7);
  });

  it('carries the far track on a level bed in every region', () => {
    for (let k = 0; k < REGION_COUNT; k++) {
      const { away, bed } = farTrack(num(k));
      expect([v(away), v(bed)]).toEqual([FAR_TRACK.away[k], FAR_TRACK.bed[k]]);
      for (let s = 0; s < PERIOD; s += 173) for (const off of [-3.5, 0, 3.5]) expect(country.heightIn(k, s, v(away) + off)).toBeCloseTo(v(bed), 5);
    }
  });

  it('is ice on the lake, water in the gorge and at the coast, and sinks to the sea at the horizon', () => {
    let ice = 0;
    for (let s = 0; s < PERIOD; s += 211) {
      for (const a of [30, 90, 130, 200]) if (Math.abs(country.heightIn(2, s, a) - ICE) < 0.3) ice++;
      expect(country.heightIn(4, s, 80)).toBeLessThan(RIVER + 2);
      expect(country.heightIn(5, s, 300)).toBeCloseTo(SEA, 1);
      for (let k = 0; k < REGION_COUNT; k++) expect(country.heightIn(k, s, 900)).toBeCloseTo(SEA, 5);
    }
    expect(ice / (4 * Math.ceil(PERIOD / 211))).toBeGreaterThan(0.95);
    expect(PLAIN).toBeGreaterThan(SEA);
  });

  it('keeps the rock of the gorge behind the line that runs before it', () => {
    for (let s = 0; s < PERIOD; s += 7) {
      const stands = v(brow(num(s)));
      expect(GORGE.rock[0] + stands).toBeGreaterThan(FAR_TRACK.away[4] + 6);
      expect(v(brow(num(s + PERIOD)))).toBeCloseTo(stands, 6);
    }
  });

  it('finds the place on the wall for a share of its height', () => {
    for (let s = 5; s < PERIOD; s += 397) {
      let last = 0;
      for (let up = 0.02; up < 1; up += 0.02) {
        const away = v(wallAway(num(s), num(up)));
        expect(away).toBeGreaterThanOrEqual(last - 1e-6);
        last = away;
        // The apron lies before the ledge, the rock behind it.
        if (up < LEDGE - 0.01) expect(away).toBeLessThanOrEqual(GORGE.apron[1]);
        if (up > LEDGE + 0.01) expect(away).toBeGreaterThan(FAR_TRACK.away[4] + 6);
      }
      // Up there the ground is as high as was asked for (the ledges and the hills on top are not counted in).
      const half = LEDGE + (1 - LEDGE) * 0.5;
      const h = country.heightIn(4, s, v(wallAway(num(s), num(half))));
      expect(Math.abs(h - (RIVER + GORGE.ledge + GORGE.height * 0.5))).toBeLessThan(7);
    }
  });
});

describe('coming by', () => {
  it('brings something round again only outside the picture', () => {
    for (let d = VIEW; d < LAND_FAR + VIEW; d += 9) {
      const length = wrapLength(d);
      expect(PERIOD / length).toBe(wrapShare(d));
      expect(length / 2).toBeGreaterThanOrEqual(EDGE * d + MARGIN - 1e-9);
      // 21:9 shows 0.91 to either side.
      expect(length / 2).toBeGreaterThan(0.91 * d + 4);
    }
  });

  it('carries everything past at the speed of the train, and the near faster than the far', () => {
    const [near, far] = [40, 400];
    for (const d of [near, far]) {
      const length = num(wrapLength(d));
      const a = v(seenAt(num(0.4), num(100), length));
      const b = v(seenAt(num(0.4), num(103), length));
      expect(a - b).toBeCloseTo(3, 6);
    }
    // The same three units are ten times the angle close by.
    expect(3 / near / (3 / far)).toBe(10);
  });

  it('knows each region by its share', () => {
    // The region before the oldest border, and six borders at most.
    for (let r = 0; r <= REGION_COUNT - 1 + FRONTS + 1e-6; r += 0.1) {
      const w = shares(num(r)).map(v);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(w.filter((x) => x > 1e-6).length).toBeLessThanOrEqual(2);
      if (Math.abs(r - Math.round(r)) < 1e-9) expect(w[mod(Math.round(r), REGION_COUNT)]).toBeCloseTo(1, 6);
    }
  });

  it('draws a border across the land that reaches the middle after it has come in from the right', () => {
    const at = (x: number, d: number, front: number): number => regionAtNumber(x, d, 2, [front]);
    for (const d of [VIEW, 90, 400, LAND_FAR + VIEW]) {
      // Laid ahead: the whole picture is still the old country.
      for (let i = -8; i <= 8; i++) expect(at((i / 8) * EDGE * d, d, FRONT.lead)).toBeLessThan(2.02);
      // Passed: the whole picture is the new one.
      const gone = -((FRONT.slant + FRONT.spread + EDGE) * (LAND_FAR + VIEW) + FRONT.near + MARGIN) - 1;
      expect(frontPassed(gone)).toBe(true);
      for (let i = -8; i <= 8; i++) expect(at((i / 8) * EDGE * d, d, gone)).toBe(3);
    }
    expect(frontPassed(0)).toBe(false);
  });
});

describe('the rows the dots lie in', () => {
  it('are never closer on the screen than the picture can show', () => {
    for (const [s, a] of PLACES) {
      if (a > 420) continue;
      for (let k = 0; k < REGION_COUNT; k++) {
        const { across, gap } = rowsAt(num(s), num(a), num(k));
        const d = a + VIEW;
        const [cs, ca] = across.map(v) as [number, number];
        expect(Math.hypot(cs, ca)).toBeCloseTo(1, 6);
        // One row to the next, as the picture shows it: a step along the line, or one away from it on ground 13 units under the eye.
        const seen = v(gap) / Math.hypot(cs, (ca * d) / 13.3) / d;
        // Which of two spacings a dot takes is blurred by up to half a doubling.
        expect(seen).toBeGreaterThan(ROW_SHOWN * 0.7);
      }
    }
  });

  it('are where a dot is moved to', () => {
    for (const [s, a] of PLACES) {
      const rows = rowsAt(num(s), num(a), num(0));
      const [ds, da] = toRow(num(s), num(a), rows).map(v) as [number, number];
      expect(Math.hypot(ds, da)).toBeLessThanOrEqual(v(rows.gap) / 2 + 1e-6);
      const [again, away] = toRow(num(s + ds), num(a + da), rows).map(v) as [number, number];
      expect(Math.hypot(again, away)).toBeLessThan(1e-6);
    }
    expect(PERIOD % FIELD).toBe(0);
  });

  it('are lines of one height on a slope', () => {
    // A plane: the step leads exactly to the next contour.
    const [hs, ha] = [0.3, -0.5];
    for (let y = 0; y < 3; y += 0.13) {
      const [ds, da] = toContour(num(y), num(hs), num(ha), num(0.8), 50).map(v) as [number, number];
      const there = y + ds * hs + da * ha;
      expect(Math.abs(there / 0.8 - Math.round(there / 0.8))).toBeLessThan(1e-9);
      const short = toContour(num(y), num(hs), num(ha), num(0.8), 0.2).map(v) as [number, number];
      expect(Math.hypot(...short)).toBeLessThanOrEqual(0.2 + 1e-9);
    }
  });

  it('lead to a crack in the ice, or nowhere', () => {
    let near = 0;
    let before = 0;
    let after = 0;
    for (let s = 0; s < 2000; s += 23) {
      for (const a of [40, 75, 110]) {
        const e = 0.8;
        const c = (x: number, y: number): number => v(groundAt(num(x), num(y), num(2), tile).crack);
        const here = c(s, a);
        const { step, near: found } = toCrack(num(here), num((c(s + e, a) - here) / e), num((c(s, a + e) - here) / e), 5.5);
        const [ds, da] = step.map(v) as [number, number];
        if (v(found) < 0.5) {
          expect([ds, da].map(Math.abs)).toEqual([0, 0]);
          continue;
        }
        near++;
        expect(Math.hypot(ds, da)).toBeLessThanOrEqual(5.5 + 1e-6);
        before += here;
        after += c(s + ds, a + da);
      }
    }
    expect(near).toBeGreaterThan(30);
    // One step along the slope: about two thirds of the way on the whole, for it is less where three cracks meet.
    expect(after / before).toBeLessThan(0.4);
  });
});

describe('the sea', () => {
  it('swells without a seam, and its slope is the slope of what is drawn', () => {
    const most = SWELLS.reduce((sum, w) => sum + w.height, 0);
    for (let i = 0; i < 60; i++) {
      const [s, a, t] = [i * 131.7, 30 + i * 9.1, i * 0.77];
      const at = (x: number, y: number): number => v(swellAt(num(x), num(y), num(t)).dy);
      const w = swellAt(num(s), num(a), num(t));
      expect(Math.abs(v(w.dy))).toBeLessThanOrEqual(most);
      expect(at(s + PERIOD, a)).toBeCloseTo(v(w.dy), 6);
      expect(v(w.hs)).toBeCloseTo((at(s + 0.01, a) - at(s - 0.01, a)) / 0.02, 4);
      expect(v(w.ha)).toBeCloseTo((at(s, a + 0.01) - at(s, a - 0.01)) / 0.02, 4);
    }
  });

  it('is under the line at every moment', () => {
    for (let t = 0; t < 40; t += 0.5) expect(SEA + v(swellAt(num(t * 31), num(34), num(t)).dy)).toBeLessThan(PLAIN);
  });
});

describe('the relief as a tile', () => {
  it('has no seam and stays within its bounds', () => {
    for (let i = 0; i < 40; i++) {
      const [s, a] = [i * 27.3, i * 61.1];
      const here = tile(num(s), num(a));
      const there = tile(num(s + TILE), num(a - TILE));
      for (const key of ['hills', 'ridge', 'crack', 'drift'] as const) {
        expect(v(there[key])).toBeCloseTo(v(here[key]), 5);
        expect(v(here[key])).toBeGreaterThanOrEqual(key === 'ridge' || key === 'crack' ? 0 : -1);
        expect(v(here[key])).toBeLessThanOrEqual(1);
      }
      // Over the edge it goes on as smoothly as elsewhere.
      const [left, right] = [tile(num(-0.5), num(a)), tile(num(0.5), num(a))];
      expect(Math.abs(v(left.hills) - v(right.hills))).toBeLessThan(0.05);
    }
  });

  it('gives the same heights to a lamp and to the hill under it', () => {
    // One formula, read twice: by region and through a border.
    for (const [s, a] of PLACES.slice(0, 60)) {
      const both = [0, 1].map((k) => v(regionHeights(num(s), num(a), tile)[k]!));
      expect(country.height(s, a, 0.25)).toBeCloseTo(both[0]! * 0.75 + both[1]! * 0.25, 5);
    }
    expect(clamp01(2)).toBe(1);
    expect(new Num(3).value).toBe(3);
  });
});
