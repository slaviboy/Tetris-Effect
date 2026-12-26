import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { byte, coded, floats, halves, packed, shown } from './baked-view.ts';

const REACH = [6, 60_000] as const;
/** Metres out of the two bytes of a map, the way a level's shader reads them. */
const metres = (high: number, low: number): number => REACH[0] * Math.exp((high * 256 + low) / 65535 * Math.log(REACH[1] / REACH[0]));

/** Numbers as half floats, the way Blender writes them; only for those a half float holds exactly. */
const asHalves = (values: readonly number[]): Buffer => {
  const out = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => {
    if (v === 0) return;
    const power = Math.floor(Math.log2(Math.abs(v)));
    out.writeUInt16LE((v < 0 ? 0x8000 : 0) | ((power + 15) << 10) | Math.round((Math.abs(v) / 2 ** power - 1) * 1024), i * 2);
  });
  return out;
};

describe('the numbers of a painted view', () => {
  it('reads half floats', () => {
    const folder = mkdtempSync(join(tmpdir(), 'baked-'));
    try {
      const values = [0, 1, -2, 0.5, 1.5, 0.0625, 40, 2 ** -14];
      writeFileSync(join(folder, 'x.f16'), asHalves(values));
      expect([...halves(join(folder, 'x.f16'))]).toEqual(values);
      writeFileSync(join(folder, 'x.f32'), Buffer.from(Float32Array.from(values).buffer));
      expect([...floats(join(folder, 'x.f32'))]).toEqual(values.map((v) => Math.fround(v)));
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('keeps distances to about a part in a thousand, near and far', () => {
    for (const d of [6, 7.4, 20, 52.3, 900, 12_345, 59_000]) {
      const n = coded(d, REACH);
      expect(Math.abs(metres(n >> 8, n & 255) / d - 1), `${d} m`).toBeLessThan(1.5e-3);
    }
    expect(coded(1, REACH)).toBe(0);
    expect(coded(1e9, REACH)).toBeLessThanOrEqual(65535);
    expect([byte(-1), byte(0.5), byte(7)]).toEqual([0, 128, 255]);
    expect(shown(1)).toBeCloseTo(1, 9);
    expect(shown(0.2140411)).toBeCloseTo(0.5, 4);
  });

  it('packs a view as a level reads it: colour, lights, distance, and a crack that is filled', async () => {
    const [wide, high] = [32, 16];
    const [from, to] = [mkdtempSync(join(tmpdir(), 'baked-')), mkdtempSync(join(tmpdir(), 'baked-'))];
    try {
      const all = Array.from({ length: wide * high }, (_, k) => [k % wide, Math.floor(k / wide)] as const);
      // A wall twenty metres off under a sky without anything, with a black crack in it at the eighth point from the left.
      const wall = (y: number): boolean => y >= 6;
      const crack = (x: number, y: number): boolean => x === 8 && y >= 8 && y < 13;
      const picture = (value: (x: number, y: number) => number): Buffer => asHalves(all.map(([x, y]) => value(x, y)));
      writeFileSync(join(from, 'paint.f16'), asHalves(all.flatMap(([x, y]) => (!wall(y) ? [0, 0, 0, 0] : crack(x, y) ? [0, 0, 0, 1] : [0.5, 0.25, 0.125, 1]))));
      writeFileSync(join(from, 'soft.f16'), picture((x, y) => (wall(y) && x >= 16 ? 1 : 0)));
      writeFileSync(join(from, 'far.f32'), Buffer.from(Float32Array.from(all, ([x, y]) => (!wall(y) ? 1e6 : crack(x, y) ? 40 : 20)).buffer));
      writeFileSync(join(from, 'sky.f16'), picture((x, y) => (wall(y) && !crack(x, y) ? 0.5 : 0)));
      writeFileSync(join(from, 'lamp.f16'), picture((x, y) => (wall(y) && x >= 16 ? 1 : 0)));
      await packed({ from, to, name: 'view', wide, high, reach: REACH, light: { light: { most: 2, of: [[['sky', 1]], [['sky', 1], ['lamp', 0.5]], 'cover'] } }, gaps: 4, beyond: 2, seams: [{ along: [[8, 8], [8, 12]], wide: 1.2 }] });
      const read = async (kind: string): Promise<(x: number, y: number) => readonly number[]> => {
        const { data, info } = await sharp(readFileSync(join(to, `view-${kind}.webp`))).raw().toBuffer({ resolveWithObject: true });
        return (x, y) => [0, 1, 2].map((c) => data[(y * info.width + x) * info.channels + c]!);
      };
      const [paint, light, place, near] = [await read('paint'), await read('light'), await read('place'), await read('near')];
      // The colour is written as a screen shows it; the sky beside the wall has taken it on.
      for (const [x, y] of [[4, 11], [8, 10], [4, 5]] as const) expect(Math.abs(paint(x, y)[0]! - byte(shown(0.5))), `${x}, ${y}`).toBeLessThan(9);
      // Lights are kept as roots: squared and times the most they are what Blender said.
      const lit = (x: number, y: number, c: number): number => (light(x, y)[c]! / 255) ** 2 * 2;
      expect(lit(4, 12, 0)).toBeCloseTo(0.5, 1);
      expect(lit(24, 12, 1)).toBeCloseTo(1, 1);
      expect(Math.abs(lit(8, 10, 0) - 0.5)).toBeLessThan(0.05);
      expect(light(4, 12)[2]).toBeGreaterThan(250);
      expect(light(4, 1)[2]).toBeLessThan(5);
      // How far away, exactly, the crack as far as the wall it is in; and what is leaves.
      for (const [x, y] of [[4, 11], [8, 10], [24, 14]] as const) {
        const [a, b, c] = place(x, y) as [number, number, number];
        expect(Math.abs(metres(a, b) - 20), `${x}, ${y}`).toBeLessThan(0.05);
        expect(c).toBe(x >= 16 ? 255 : 0);
      }
      expect(metres(place(4, 1)[0]!, place(4, 1)[1]!)).toBeGreaterThan(50_000);
      expect(Math.abs(metres(near(6, 6)[0]!, near(6, 6)[1]!) - 20)).toBeLessThan(0.05);
    } finally {
      for (const folder of [from, to]) rmSync(folder, { recursive: true });
    }
  });
});
