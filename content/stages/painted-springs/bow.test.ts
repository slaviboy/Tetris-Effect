import { describe, expect, it } from 'vitest';
import { basinSchema, bearing, createBasin, DEG, EYE, skyDirection } from './basin';
import { bowAngle, bowAngleAt, bowColor, bowElevation, PRIMARY, SECONDARY, WATER } from './bow';
import { carry, rise } from './eruption';
import { GRAND, seedDroplets, springsGeysers, SUMMIT } from './geysers';
import { joinSprings, leaveSprings, springsSchema } from './shared';
import type { EnvironmentContext } from '@prismfall/sdk';

const params = springsSchema.parse({});
const basin = createBasin(basinSchema.parse({}));
/** Which of the three colours a drop shows most at an angle. */
const leads = (angle: number): 'red' | 'green' | 'blue' | 'none' => {
  const [r, g, b] = bowColor(angle);
  if (Math.max(r, g, b) < 0.1) return 'none';
  return r >= g && r >= b ? 'red' : g >= b ? 'green' : 'blue';
};

describe('the rainbow of a water drop', () => {
  it('stands 42 degrees from the point opposite the sun, red outside and violet inside', () => {
    expect(PRIMARY.red).toBeGreaterThan(42);
    expect(PRIMARY.red).toBeLessThan(42.6);
    expect(PRIMARY.violet).toBeGreaterThan(40.2);
    expect(PRIMARY.violet).toBeLessThan(41);
    expect(PRIMARY.red).toBeGreaterThan(PRIMARY.green);
    expect(PRIMARY.green).toBeGreaterThan(PRIMARY.blue);
    expect(PRIMARY.blue).toBeGreaterThan(PRIMARY.violet);
  });

  it('has a second one outside it with the colours the other way round', () => {
    expect(SECONDARY.red).toBeGreaterThan(49.5);
    expect(SECONDARY.red).toBeLessThan(51);
    expect(SECONDARY.violet).toBeGreaterThan(52);
    expect(SECONDARY.violet).toBeLessThan(54.5);
    expect(SECONDARY.red).toBeLessThan(SECONDARY.green);
    expect(SECONDARY.green).toBeLessThan(SECONDARY.violet);
  });

  it('is wider spread the more the water parts the colours', () => {
    expect(bowAngle(1.33) - bowAngle(1.34)).toBeGreaterThan(1);
    expect(bowAngle(WATER.green)).toBeCloseTo(PRIMARY.green, 9);
  });

  it('shows its colours in order, crossing it from outside', () => {
    const order: string[] = [];
    for (let a = 45; a > 38; a -= 0.02) {
      const c = leads(a);
      if (order[order.length - 1] !== c) order.push(c);
    }
    expect(order).toEqual(['none', 'red', 'green', 'blue', 'none']);
    const second: string[] = [];
    for (let a = 57; a > 47; a -= 0.02) {
      const c = leads(a);
      if (c !== 'none' && second[second.length - 1] !== c) second.push(c);
    }
    expect(second).toEqual(['blue', 'green', 'red']);
  });

  it('leaves the sky dark between the two, and shows nothing far from them', () => {
    for (const a of [0, 20, 36, 46.5, 60, 90, 170]) expect(Math.max(...bowColor(a)), `${a}`).toBeLessThan(0.02);
    expect(Math.max(...bowColor(SECONDARY.green))).toBeLessThan(Math.max(...bowColor(PRIMARY.green)) * 0.5);
  });

  it('measures its angle from the eye: 0 opposite the sun, 180 towards it', () => {
    const sun = skyDirection(...params.sun);
    expect(bowAngleAt(EYE.x - sun.x * 90, EYE.y - sun.y * 90, EYE.z - sun.z * 90, sun)).toBeCloseTo(0, 1);
    expect(bowAngleAt(EYE.x + sun.x * 90, EYE.y + sun.y * 90, EYE.z + sun.z * 90, sun)).toBeCloseTo(180, 1);
  });
});

describe('where it stands in the picture', () => {
  const grand = basin.vents[GRAND]!;
  const { azimuth } = bearing(grand.x, grand.z);
  const away = Math.hypot(grand.x - EYE.x, grand.z - EYE.z);
  const elevationOf = (y: number): number => Math.atan2(y - EYE.y, away) / DEG;

  for (const [name, at] of [['sun', params.sun], ['moon', params.moon]] as const) {
    it(`crosses the grand geyser's column with the ${name} behind the viewer`, () => {
      // Behind the viewer: more than a right angle from the way the camera looks.
      expect(Math.abs(at[0])).toBeGreaterThan(90);
      const e = bowElevation(azimuth, at)!;
      expect(e).not.toBeNull();
      // In the upper half of the column, where it has opened into spray, and below its top.
      expect(e).toBeGreaterThan(elevationOf(grand.y + grand.height * 0.4));
      expect(e).toBeLessThan(elevationOf(grand.y + grand.height));
    });
  }

  it('never comes near the board, by sun or moon', () => {
    for (const at of [params.sun, params.moon])
      for (let a = -17; a <= 30; a++) {
        const e = bowElevation(a, at);
        // No bow there at all, or only below the ground.
        if (e !== null) expect(e, `azimuth ${a}`).toBeLessThan(-7);
      }
  });

  it('is made of the drops at its angle: a good number in the grand geyser’s spray, none in the summit’s', () => {
    const ctx = { ground: {}, quality: { reducedMotion: false } } as unknown as EnvironmentContext;
    const springs = joinSprings(ctx);
    const p = springsGeysers.schema.parse({});
    const drops = seedDroplets(springs.basin.vents, p, p.count, params.drag, params.spray, params.gravity, springs.jets.map((j) => j.air));
    const sun = skyDirection(...params.sun);
    const shining = [0, 0, 0, 0];
    const red: number[] = [];
    const blue: number[] = [];
    for (let i = 0; i < drops.count; i++) {
      const g = drops.extra[i * 4]!;
      const v = springs.basin.vents[g]!;
      const wind = springs.windAt(v.x, v.z);
      // Each at a moment of its own flight, in an eruption at full strength.
      const t = drops.extra[i * 4 + 2]! * drops.extra[i * 4 + 3]!;
      const speed = springs.jets[g]!.speed * drops.extraB[i * 4 + 2]!;
      const open = v.spread * drops.extraB[i * 4 + 1]!;
      const round = drops.extraB[i * 4]!;
      const k = drops.extra[i * 4 + 1]!;
      const share = drops.colors[i * 3 + 2]! * 0.75 + 0.25;
      const x = v.x + carry((v.lean[0] + Math.cos(round) * open) * speed, wind.x * share, k, t);
      const y = v.y + rise(speed, drops.colors[i * 3]!, k, t);
      const z = v.z + carry((v.lean[1] + Math.sin(round) * open) * speed, wind.z * share, k, t);
      if (y < v.y) continue;
      const angle = bowAngleAt(x, y, z, sun);
      if (Math.max(...bowColor(angle)) < 0.4 || angle > 46) continue;
      shining[g]!++;
      if (g === GRAND) (leads(angle) === 'red' ? red : leads(angle) === 'blue' ? blue : []).push(x);
    }
    expect(shining[GRAND]).toBeGreaterThan(400);
    expect(shining[SUMMIT]).toBe(0);
    // Seen from the eye the red lies on the board's side of the violet: the outside of the bow.
    const mean = (of: number[]): number => of.reduce((a, b) => a + b, 0) / of.length;
    expect(mean(red)).toBeGreaterThan(mean(blue));
    leaveSprings(ctx);
  });
});
