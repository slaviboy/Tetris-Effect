import { describe, expect, it } from 'vitest';
import { basinSchema, bearing, createBasin, EYE } from './basin';
import { buildLand, springsGround } from './ground';

const basin = createBasin(basinSchema.parse({}));
const p = springsGround.schema.parse({});
const land = buildLand(basin, p.columns, p.lipColumns);
const vertices = land.positions.length / 3;
const V = land.positions;

/** The drawn ground straight below a place: the highest face over it (−Infinity where none is). */
function drawn(places: readonly { x: number; z: number }[]): number[] {
  const top = places.map(() => -Infinity);
  for (let t = 0; t < land.index.length; t += 3) {
    const [a, b, c] = [land.index[t]! * 3, land.index[t + 1]! * 3, land.index[t + 2]! * 3];
    const [ax, az, bx, bz, cx, cz] = [V[a]!, V[a + 2]!, V[b]!, V[b + 2]!, V[c]!, V[c + 2]!];
    const [x0, x1, z0, z1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(az, bz, cz), Math.max(az, bz, cz)];
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-9) continue;
    places.forEach(({ x, z }, i) => {
      if (x < x0 || x > x1 || z < z0 || z > z1) return;
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
      const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      if (u < 0 || v < 0 || u + v > 1) return;
      top[i] = Math.max(top[i]!, V[a + 1]! * (1 - u - v) + V[b + 1]! * u + V[c + 1]! * v);
    });
  }
  return top;
}

describe('the drawn land', () => {
  it('is one sound mesh of a sensible size', () => {
    for (const a of [land.positions, land.land, land.lip]) expect(a.every(Number.isFinite)).toBe(true);
    expect(land.land.length / 4).toBe(vertices);
    expect(land.lip.length / 2).toBe(vertices);
    expect(land.index.every((i) => i < vertices)).toBe(true);
    expect(land.index.length / 3).toBeLessThan(260_000);
  });

  it('faces the sky: no part of it is seen from behind', () => {
    let down = 0;
    for (let t = 0; t < land.index.length; t += 3) {
      const [a, b, c] = [land.index[t]! * 3, land.index[t + 1]! * 3, land.index[t + 2]! * 3];
      if ((V[b + 2]! - V[a + 2]!) * (V[c]! - V[a]!) - (V[b]! - V[a]!) * (V[c + 2]! - V[a + 2]!) < -1e-4) down++;
    }
    // Where a lip turns back into a cusp a few slivers fold over.
    expect(down / (land.index.length / 3)).toBeLessThan(0.002);
  });

  it('is where the height function says it is, so that what stands on one stands on the other', () => {
    const places: { x: number; z: number }[] = [];
    // The plain where the animals walk and round the pools; the level parts of the steps.
    for (let x = -150; x <= -20; x += 13) for (let z = -48; z >= -210; z -= 23) places.push({ x, z });
    const plain = places.length;
    for (let k = 3; k < basin.mound.steps.length - 2; k++)
      for (const angle of [-0.5, -0.2, 0.05, 0.4]) {
        const inner = basin.mound.lip(k - 1, angle) + basin.mound.riser;
        const outer = basin.mound.lip(k, angle) - 1.2;
        if (outer - inner > 2.5) places.push(basin.mound.world((inner + outer) / 2, angle));
      }
    expect(places.length - plain).toBeGreaterThan(20);
    drawn(places).forEach((y, i) => {
      const { x, z } = places[i]!;
      expect(Math.abs(y - basin.height(x, z)), `at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(i < plain ? 0.25 : 0.1);
    });
  });

  it('has no ditch where the plain meets the travertine', () => {
    const last = basin.mound.steps.length - 1;
    const foot: { x: number; z: number }[] = [];
    for (let angle = -1.2; angle <= 1.2; angle += 0.06) for (const out of [0.3, 1.2, 2.6]) foot.push(basin.mound.world(basin.mound.lip(last, angle) + basin.mound.riser + out, angle));
    // Only where the picture shows ground: not under the viewer's feet nor behind them.
    const places = foot.filter(({ x, z }) => Math.hypot(x - EYE.x, z - EYE.z) > 40 && Math.abs(bearing(x, z).azimuth) < 48);
    expect(places.length).toBeGreaterThan(30);
    drawn(places).forEach((y, i) => {
      const { x, z } = places[i]!;
      expect(y, `at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(basin.height(x, z) - 0.35);
    });
  });

  it('marks what is stone, what is water and how warm it is', () => {
    let warmest = 0;
    for (let i = 0; i < vertices; i++) {
      const [kind, a, b, c] = [land.land[i * 4]!, land.land[i * 4 + 1]!, land.land[i * 4 + 2]!, land.land[i * 4 + 3]!];
      expect(kind === 0 || kind === 1).toBe(true);
      for (const v of [a, b, c]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      if (kind === 1) warmest = Math.max(warmest, b);
    }
    expect(warmest).toBeCloseTo(basin.mound.heat(0), 5);
  });
});
