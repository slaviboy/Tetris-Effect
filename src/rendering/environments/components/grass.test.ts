import { describe, expect, it } from 'vitest';
import { Scene, type Mesh } from 'three/webgpu';
import type { EnvironmentContext } from '../../../sdk/types';
import { frameUniforms } from '../../shaders/uniforms';
import { DRY_STEPS, bladeGeometry, grassComponent, plantGrass } from './grass';

const flat = { height: () => -15, surface: () => -15 };
const params = (over: Record<string, unknown> = {}) => grassComponent.schema.parse(over);

function context(detail: 'low' | 'high', reducedMotion = false): EnvironmentContext {
  return {
    stageId: 'test',
    scene: new Scene(),
    quality: { detail, particles: 1, reflections: 'off', reducedMotion, objects: 'dots' },
    uniforms: frameUniforms,
    assets: {} as EnvironmentContext['assets'],
    bursts: {} as EnvironmentContext['bursts'],
    palette: {} as EnvironmentContext['palette'],
    ground: { ...flat, provide: () => undefined, setWaterLevel: () => undefined },
    sounds: { emit: () => undefined },
  };
}

describe('grass planting', () => {
  const p = params({ count: 20000 });
  const { A, B, count } = plantGrass(p, flat, 20000);

  it('plants every blade it was asked for on open ground, each on the ground under it', () => {
    expect(count).toBe(20000);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) {
        expect(Number.isFinite(A[i * 4 + k])).toBe(true);
        expect(Number.isFinite(B[i * 4 + k])).toBe(true);
      }
      // A little into the ground, so no root hangs in the air.
      expect(A[i * 4 + 1]).toBeCloseTo(-15.04, 4);
      // Height and width are real sizes; the last value packs the plume flag and the lean.
      expect(B[i * 4]).toBeGreaterThan(0);
      expect(B[i * 4 + 1]).toBeGreaterThan(0);
      const packed = B[i * 4 + 3]!;
      expect([0, 1]).toContain(Math.floor(packed));
      expect(packed - Math.floor(packed)).toBeLessThan(0.99);
      expect(packed - Math.floor(packed)).toBeGreaterThan(0.05);
    }
  });

  it('keeps to the fan in front of the viewer and clear of the playfield', () => {
    const fan = (p.fan * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const dx = A[i * 4]! - p.viewer[0];
      const dz = A[i * 4 + 2]! - p.viewer[1];
      const d = Math.hypot(dx, dz);
      // A tussock's blades stand within its radius of the centre that was drawn.
      const slack = p.tuftRadius * Math.pow(p.far / p.near, 0.9) + 0.01;
      expect(d).toBeGreaterThan(p.near - slack);
      expect(d).toBeLessThan(p.far + slack);
      // In front of the viewer (towards -z), inside the fan.
      expect(Math.abs(Math.atan2(dx, -dz))).toBeLessThan(fan + slack / d + 1e-6);
    }
  });

  it('is dense and fine near the viewer, sparse and broad far away', () => {
    const mid = Math.sqrt(p.near * p.far);
    let nearCount = 0;
    let farCount = 0;
    let nearWidth = 0;
    let farWidth = 0;
    for (let i = 0; i < count; i++) {
      const d = Math.hypot(A[i * 4]! - p.viewer[0], A[i * 4 + 2]! - p.viewer[1]);
      if (d < mid) {
        nearCount++;
        nearWidth += B[i * 4 + 1]!;
      } else {
        farCount++;
        farWidth += B[i * 4 + 1]!;
      }
    }
    // Blades per area: the near ring is far smaller than the far one and still holds its share.
    const nearArea = mid * mid - p.near * p.near;
    const farArea = p.far * p.far - mid * mid;
    expect(nearCount / nearArea).toBeGreaterThan((farCount / farArea) * 4);
    expect(farCount).toBeGreaterThan(count * 0.25);
    expect(farWidth / farCount).toBeGreaterThan((nearWidth / nearCount) * 2);
  });

  it('is planted nearest first, and every blade carries how dry it is beside its tone', () => {
    // Tussock by tussock the distance only grows (a tussock's own blades lie within its radius).
    const slack = p.tuftRadius * Math.pow(p.far / p.near, 0.9) * 2 + 0.01;
    let furthest = 0;
    for (let i = 0; i < count; i += p.tuft) {
      const d = Math.hypot(A[i * 4]! - p.viewer[0], A[i * 4 + 2]! - p.viewer[1]);
      expect(d).toBeGreaterThan(furthest - slack);
      furthest = Math.max(furthest, d);
    }
    let straw = 0;
    let green = 0;
    for (let i = 0; i < count; i++) {
      const packed = B[i * 4 + 2]!;
      const dry = Math.floor(packed) / DRY_STEPS;
      const tone = (packed - Math.floor(packed)) / 0.98;
      expect(dry).toBeGreaterThanOrEqual(0);
      expect(dry).toBeLessThanOrEqual(1);
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThan(1.001);
      if (dry > 0.8) straw++;
      if (dry < 0.2) green++;
    }
    // The field has both, in patches: neither all straw nor all green.
    expect(straw).toBeGreaterThan(count * 0.12);
    expect(green).toBeGreaterThan(count * 0.12);
  });

  it('leaves water and steep ground bare', () => {
    // A lake to the left of the viewer's line, a cliff band far out.
    const ground = {
      height: (_x: number, z: number) => (z < -200 && z > -230 ? (z + 200) * -3 : 0),
      surface: (x: number) => (x < -20 ? 1 : 0),
    };
    const lake = plantGrass(params({ count: 6000 }), ground, 6000);
    expect(lake.count).toBeGreaterThan(1000);
    for (let i = 0; i < lake.count; i++) {
      // (a tussock's centre decides: its outer blades may reach a little over the shore)
      expect(lake.A[i * 4]).toBeGreaterThan(-20 - 4);
      const z = lake.A[i * 4 + 2]!;
      expect(z > -203 || z < -227).toBe(true);
    }
  });

  it('is the same field every time for the same seed, another for another', () => {
    const again = plantGrass(p, flat, 20000);
    expect(Array.from(again.A.subarray(0, 400))).toEqual(Array.from(A.subarray(0, 400)));
    const other = plantGrass(params({ count: 20000, seed: 9 }), flat, 20000);
    expect(Array.from(other.A.subarray(0, 40))).not.toEqual(Array.from(A.subarray(0, 40)));
  });
});

describe('grass blade', () => {
  it('is one strip from root to a pointed tip, a few triangles', () => {
    const g = bladeGeometry();
    const blade = g.getAttribute('blade');
    expect(blade.count).toBe(12);
    expect(g.getIndex()!.count).toBe(30);
    let top = 0;
    for (let i = 0; i < blade.count; i++) {
      expect(Math.abs(blade.getX(i))).toBe(1);
      expect(blade.getY(i)).toBeGreaterThanOrEqual(0);
      expect(blade.getY(i)).toBeLessThanOrEqual(1);
      top = Math.max(top, blade.getY(i));
    }
    expect(top).toBe(1);
  });
});

describe('grass layer', () => {
  it('draws the planted blades in one mesh, fewer at low detail, and offers its wind to the music', async () => {
    const high = await grassComponent.create(context('high'), params({ count: 8000 }));
    const low = await grassComponent.create(context('low', true), params({ count: 8000, haze: { color: '#ffe0a4', density: 0.001 } }));
    const hm = high.object as Mesh;
    const lm = low.object as Mesh;
    expect(hm.count).toBe(8000);
    expect(lm.count).toBeLessThan(hm.count * 0.5);
    expect(lm.count).toBeGreaterThan(1000);
    expect(Object.keys(high.reactive ?? {})).toEqual(['wind', 'sheen', 'light']);
    expect(high.reactive?.wind?.value).toBeCloseTo(0.42);
    high.setPresence?.(0.5);
    high.dispose();
    low.dispose();
  });
});
