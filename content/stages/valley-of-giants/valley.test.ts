import { describe, expect, it } from 'vitest';
import { Noise2 } from '@prismfall/sdk';
import { comet, cometFrame } from './comet';
import { land, skyline, SKYLINE } from './land';
import { EYE, azimuthOf, createValley, direction, distanceOf, mirroredOn, offAxis, spotAt } from './valley';
import stage from './stage.json';

/** The place itself: one river, one plain, and everybody who asks is told the same. */
const params = land.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsLand')?.params);
const valley = createValley(params.river, params.land, params.volcanoes, new Noise2(params.seed));
const { river } = valley;

describe('the river', () => {
  it('runs through ground that lies lower than its surface, and only there', () => {
    let wet = 0;
    let dry = 0;
    for (let d = 20; d < 340; d += 7) {
      for (let az = -50; az <= 50; az += 2.5) {
        const { x, z } = spotAt(az, d);
        const shore = valley.shore(x, z);
        const above = valley.height(x, z) - river.level;
        if (shore < -0.5) {
          wet++;
          expect(above, `${az} degrees, ${d} units`).toBeLessThan(0);
          expect(above).toBeGreaterThanOrEqual(-river.depth - 1e-9);
        } else if (shore > 0.5) {
          dry++;
          expect(above, `${az} degrees, ${d} units`).toBeGreaterThan(0);
        }
      }
    }
    expect(wet).toBeGreaterThan(120);
    expect(dry).toBeGreaterThan(wet);
  });

  it('turns as steeply as its middle does', () => {
    for (let z = 40; z > -400; z -= 13) expect(valley.slope(z)).toBeCloseTo((valley.centre(z + 0.01) - valley.centre(z - 0.01)) / 0.02, 3);
  });

  it('measures its shore across the current, not across the map', () => {
    // From a point on the edge straight out from the bank: as many units on land as were walked.
    for (let z = 20; z > -300; z -= 21) {
      const s = valley.slope(z);
      const l = Math.sqrt(1 + s * s);
      const x = valley.centre(z) + valley.half(z) * l;
      expect(Math.abs(valley.shore(x, z))).toBeLessThan(1e-6);
      expect(valley.shore(x + 3 / l, z - (3 * s) / l), `z ${z}`).toBeGreaterThan(2);
      expect(valley.shore(x + 3 / l, z - (3 * s) / l), `z ${z}`).toBeLessThan(4);
    }
  });

  it('lies where the comet’s picture falls', () => {
    const c = comet.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsComet')?.params);
    const at = mirroredOn(river.level, c.azimuth, c.elevation)!;
    expect(valley.shore(at.x, at.z)).toBeLessThan(-3);
    // And the first nine degrees of the ion tail as well, nearer and nearer to the player.
    const { nucleus, away } = cometFrame(c.azimuth, c.elevation, c.tilt);
    for (let k = 1; k <= 9; k++) {
      const d = nucleus.clone().addScaledVector(away, Math.tan((k * Math.PI) / 180)).normalize();
      const p = mirroredOn(river.level, Math.atan2(d.x, -d.z) / (Math.PI / 180), Math.asin(d.y) / (Math.PI / 180))!;
      expect(valley.shore(p.x, p.z), `${k} degrees up the tail`).toBeLessThan(0);
    }
  });
});

describe('the plain', () => {
  it('is dry and even under the board and in front of it', () => {
    const heights: number[] = [];
    for (let x = -7; x <= 7; x += 2) for (let z = -6; z <= 12; z += 3) heights.push(valley.height(x, z));
    expect(Math.min(...heights)).toBeGreaterThan(river.level);
    // Below the board's foot, and never in it.
    expect(Math.max(...heights)).toBeLessThan(-10.6);
  });

  it('has no steps in it: the land’s mesh and every foot can follow it', () => {
    for (let az = -45; az <= 45; az += 3) {
      // As far as anybody walks: beyond that the river ends in the haze, behind a bank of its own.
      for (let d = 12; d < 350; d += 1.5) {
        const a = spotAt(az, d);
        const b = spotAt(az, d + 0.5);
        expect(Math.abs(valley.height(a.x, a.z) - valley.height(b.x, b.z)), `${az} degrees, ${d} units`).toBeLessThan(0.75);
      }
    }
  });

  it('is the same without noise, but for its unevenness', () => {
    const bare = createValley(params.river, params.land, params.volcanoes);
    for (const [az, d] of [[-30, 60], [25, 140], [-12, 220]] as const) {
      const { x, z } = spotAt(az, d);
      expect(Math.abs(bare.height(x, z) - valley.height(x, z))).toBeLessThan(params.land.relief[0] + params.land.relief[1]);
      expect(bare.shore(x, z)).toBeCloseTo(valley.shore(x, z), 9);
    }
  });
});

describe('the mountains', () => {
  const ridge = skyline(valley);
  const top = (azimuth: number): number => (ridge[Math.round(((azimuth + SKYLINE.half) / (2 * SKYLINE.half)) * (SKYLINE.steps - 1))] as number) * (180 / Math.PI);

  it('stand far off, below the comet and out of the board’s way', () => {
    for (const v of params.volcanoes) expect(v.distance).toBeGreaterThan(600);
    expect(Math.max(...ridge) * (180 / Math.PI)).toBeLessThan(9);
    const c = comet.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsComet')?.params);
    expect(top(c.azimuth) + 4).toBeLessThan(c.elevation);
    // Behind the board only low hills.
    for (let az = -10; az <= 10; az += 2) expect(top(az), `${az} degrees`).toBeLessThan(4);
  });

  it('are what the plain is not', () => {
    const v = params.volcanoes[0]!;
    const summit = spotAt(v.azimuth, v.distance);
    expect(valley.mountain(summit.x, summit.z)).toBe(1);
    expect(valley.mountain(20, -60)).toBe(0);
  });
});

describe('view angles', () => {
  it('and places turn into one another', () => {
    for (const [az, d] of [[-41, 37], [0, 90], [28, 512]] as const) {
      const p = spotAt(az, d);
      expect(azimuthOf(p.x, p.z)).toBeCloseTo(az, 9);
      expect(distanceOf(p.x, p.z)).toBeCloseTo(d, 9);
    }
    const [x, y, z] = direction(26.5, 10.5);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9);
    expect(offAxis(EYE.x + x * 100, EYE.y + y * 100, EYE.z + z * 100)).toBeCloseTo((Math.acos(-z) * 180) / Math.PI, 9);
  });
});
