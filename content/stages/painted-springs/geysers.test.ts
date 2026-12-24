import { describe, expect, it } from 'vitest';
import type { EnvironmentContext } from '@prismfall/sdk';
import { bearing, EYE } from './basin';
import { airTime, carry, rise } from './eruption';
import { answer, FAN, GRAND, seedDroplets, SPOUTER, springsGeysers, SUMMIT, type Play } from './geysers';
import { joinSprings } from './shared';

const p = springsGeysers.schema.parse({});
const springs = joinSprings({ ground: {}, quality: { reducedMotion: false } } as unknown as EnvironmentContext);
const { basin, jets, params } = springs;
const left = (a: Play): boolean => basin.vents[a.geyser]!.x < 0;
/** Height of the tallest column an answer throws up. */
const reach = (plays: readonly Play[]): number => Math.max(0, ...plays.map((a) => a.strength * basin.vents[a.geyser]!.height));

describe('the answer to a clear', () => {
  it('is higher and longer the more lines it takes, on either side and at any time of the run', () => {
    for (const arrival of [0, 0.3, 0.7, 1])
      for (const turn of [0, 1])
        for (let lines = 2; lines <= 4; lines++) {
          const more = answer(p, lines, false, turn, arrival, 1);
          const less = answer(p, lines - 1, false, turn, arrival, 1);
          expect(reach(more), `${lines} lines, turn ${turn}, at ${arrival}`).toBeGreaterThan(reach(less));
          expect(more[0]!.length).toBeGreaterThan(less[0]!.length);
        }
  });

  it('can be seen: a single already sends up a column taller than any animal beside it', () => {
    for (const arrival of [0, 0.3, 0.7]) for (const turn of [0, 1]) expect(reach(answer(p, 1, false, turn, arrival, 1))).toBeGreaterThan(8);
  });

  it('takes the two sides in turn', () => {
    for (const lines of [1, 2, 3])
      for (const arrival of [0, 0.5, 1]) {
        expect(answer(p, lines, false, 0, arrival, 1).every(left)).toBe(true);
        expect(answer(p, lines, false, 1, arrival, 1).some(left)).toBe(false);
        expect(answer(p, lines, false, 2, arrival, 1)).toEqual(answer(p, lines, false, 0, arrival, 1));
      }
  });

  it('is played by those that have woken; three lines wake the summit early', () => {
    const who = (lines: number, turn: number, arrival: number): number[] => answer(p, lines, false, turn, arrival, 1).map((a) => a.geyser);
    expect(who(1, 0, 0)).toEqual([GRAND]);
    expect(who(1, 0, 0.25)).toEqual([FAN]);
    expect(who(3, 0, 0.25)).toEqual([FAN, GRAND]);
    expect(who(2, 1, 0.3)).toEqual([SPOUTER]);
    expect(who(2, 1, 0.7)).toEqual([SPOUTER, SUMMIT]);
    expect(who(3, 1, 0)).toEqual([SPOUTER, SUMMIT]);
  });

  it('is the grand geyser for a QUAD or a perfect clear, eight to ten seconds long, and the summit after it on the other side', () => {
    for (const plays of [answer(p, 4, false, 0, 0, 1), answer(p, 1, true, 1, 0.5, 1)]) {
      const grand = plays.find((a) => a.geyser === GRAND)!;
      const summit = plays.find((a) => a.geyser === SUMMIT)!;
      expect(grand.strength).toBe(1);
      expect(grand.after).toBe(0);
      expect(grand.length).toBeGreaterThanOrEqual(8);
      expect(grand.length).toBeLessThanOrEqual(10);
      expect(left(grand)).toBe(true);
      expect(left(summit)).toBe(false);
      expect(summit.after).toBeGreaterThan(0.5);
      // The two are over at about the same time.
      expect(Math.abs(summit.after + summit.length - grand.length)).toBeLessThan(2);
    }
  });

  it('is smaller when the player wants calm, and nothing when they want none', () => {
    for (const lines of [1, 2, 3, 4]) {
      expect(answer(p, lines, false, 0, 1, 0)).toEqual([]);
      expect(reach(answer(p, lines, false, 0, 1, 0.5))).toBeLessThan(reach(answer(p, lines, false, 0, 1, 1)));
      expect(reach(answer(p, lines, false, 0, 1, 0.5))).toBeGreaterThan(0);
    }
    expect(answer(p, 0, false, 0, 1, 1)).toEqual([]);
  });

  it('never asks a geyser for more than it has', () => {
    for (const lines of [1, 2, 3, 4]) for (const turn of [0, 1]) for (const a of answer(p, lines, false, turn, 1, 1)) expect(a.strength).toBeLessThanOrEqual(1);
  });
});

describe('the droplets', () => {
  const n = 12_000;
  const drops = seedDroplets(basin.vents, { ...p, count: n }, n, params.drag, params.spray, params.gravity, jets.map((j) => j.air));
  const kind = (i: number): 'spray' | 'jet' | 'skirt' => (drops.colors[i * 3 + 2]! > 0.5 ? 'spray' : drops.extraB[i * 4 + 1]! > 1.0001 ? 'skirt' : 'jet');

  it('are all there, each at its vent, in the shares asked for', () => {
    expect(drops.count).toBe(n);
    for (const a of [drops.positions, drops.sizes, drops.colors, drops.extra, drops.extraB]) expect(a.every(Number.isFinite)).toBe(true);
    const at = basin.vents.map(() => 0);
    for (let i = 0; i < n; i++) {
      const v = basin.vents[drops.extra[i * 4]!]!;
      at[drops.extra[i * 4]!]!++;
      expect(drops.positions[i * 3]).toBeCloseTo(v.x, 3);
      expect(drops.positions[i * 3 + 1]).toBeCloseTo(v.y, 3);
      expect(drops.positions[i * 3 + 2]).toBeCloseTo(v.z, 3);
    }
    const all = p.shares.reduce((a, b) => a + b, 0);
    at.forEach((c, g) => expect(c / n).toBeCloseTo(p.shares[g]! / all, 2));
  });

  it('of the jet are back on the ground before they are thrown again', () => {
    for (let i = 0; i < n; i++) {
      if (kind(i) !== 'jet') continue;
      // Each flight is a little quicker or slower than the last (5 % at the most).
      const speed = jets[drops.extra[i * 4]!]!.speed * drops.extraB[i * 4 + 2]! * 1.05;
      expect(rise(speed, drops.colors[i * 3]!, drops.extra[i * 4 + 1]!, drops.extra[i * 4 + 3]!)).toBeLessThan(0);
    }
  });

  it('of the spray fall slower, spread wider and stay up longer than those of the jet', () => {
    const mean = (k: 'spray' | 'jet', of: (i: number) => number): number => {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < n; i++) {
        if (drops.extra[i * 4] !== GRAND || kind(i) !== k) continue;
        sum += of(i);
        count++;
      }
      return sum / count;
    };
    expect(mean('spray', (i) => drops.colors[i * 3]!)).toBeLessThan(mean('jet', (i) => drops.colors[i * 3]!));
    expect(mean('spray', (i) => drops.extraB[i * 4 + 1]!)).toBeGreaterThan(mean('jet', (i) => drops.extraB[i * 4 + 1]!));
    expect(airTime(10, params.gravity * 0.3, params.drag[1])).toBeGreaterThan(airTime(10, params.gravity, params.drag[0]));
  });

  it('are one and a half to four and a half pixels wide where they fly, and larger where there are fewer', () => {
    const widths = (of: typeof drops): number[] =>
      Array.from({ length: n }, (_, i) => {
        const v = basin.vents[of.extra[i * 4]!]!;
        return (of.sizes[i]! / Math.hypot(v.x - EYE.x, v.y + v.height / 2 - EYE.y, v.z - EYE.z)) * 1410;
      });
    const all = widths(drops);
    expect(Math.min(...all)).toBeGreaterThan(1.5);
    expect(Math.max(...all)).toBeLessThan(4.6);
    // At Low there are a third as many: each covers more, but stays a drop.
    const few = widths(seedDroplets(basin.vents, { ...p, count: n / 0.35 }, n, params.drag, params.spray, params.gravity, jets.map((j) => j.air)));
    expect(few[7]! / all[7]!).toBeCloseTo(0.35 ** -0.36, 6);
    expect(Math.max(...few)).toBeLessThan(6.7);
  });

  it('are carried away from the board, never across it', () => {
    basin.vents.forEach((v, g) => {
      const wind = springs.windAt(v.x, v.z);
      const speed = jets[g]!.speed;
      for (const [drag, share, seconds] of [[params.drag[0], 0.25, jets[g]!.air], [params.drag[1], 1, params.spray]] as const) {
        let before = Math.abs(bearing(v.x, v.z).azimuth);
        for (let t = 0; t <= seconds; t += 0.5) {
          const { azimuth } = bearing(v.x + carry(v.lean[0] * speed, wind.x * share, drag, t), v.z + carry(v.lean[1] * speed, wind.z * share, drag, t));
          expect(Math.sign(azimuth)).toBe(Math.sign(v.x));
          expect(Math.abs(azimuth), `${v.id} after ${t} s`).toBeGreaterThan(18);
          expect(Math.abs(azimuth)).toBeGreaterThan(before - 0.5);
          before = Math.abs(azimuth);
        }
      }
    });
  });
});
