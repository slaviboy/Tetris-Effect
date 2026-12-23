import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3, type Node } from 'three/webgpu';
import { seenAlong, WIDEST } from './stroke';

/** Numbers that answer to the few node methods `seenAlong` uses: what is tested is the shader's own formula. */
class Numbers {
  constructor(readonly v: readonly number[]) {}
  get xy(): Numbers {
    return new Numbers(this.v.slice(0, 2));
  }
  get z(): Numbers {
    return new Numbers([this.v[2]!]);
  }
  private with(o: Numbers | number, f: (a: number, b: number) => number): Numbers {
    const b = typeof o === 'number' ? [o] : o.v;
    return new Numbers(this.v.map((x, i) => f(x, b[b.length === 1 ? 0 : i]!)));
  }
  min = (o: Numbers | number): Numbers => this.with(o, Math.min);
  div = (o: Numbers | number): Numbers => this.with(o, (a, b) => a / b);
  mul = (o: Numbers | number): Numbers => this.with(o, (a, b) => a * b);
  sub = (o: Numbers | number): Numbers => this.with(o, (a, b) => a - b);
  clamp = (lo: number, hi: number): Numbers => new Numbers(this.v.map((x) => Math.min(Math.max(x, lo), hi)));
}
const seen = (at: Vector3, along: Vector3): [number, number] => {
  const r = seenAlong(new Numbers(at.toArray()) as unknown as Node<'vec3'>, new Numbers(along.toArray()) as unknown as Node<'vec3'>) as unknown as Numbers;
  return [r.v[0]!, r.v[1]!];
};

/** The game's camera on a 21:9 screen, a little turned. */
const camera = new PerspectiveCamera(42, 2560 / 1080, 0.1, 2000);
camera.position.set(3, 2, 31);
camera.lookAt(0, -4, -20);
camera.updateMatrixWorld();
const view = (p: Vector3): Vector3 => p.clone().applyMatrix4(camera.matrixWorldInverse);
/** Where the picture shows a point, as a place in the plane that faces the camera `depth` ahead of it. */
const pictured = (p: Vector3, depth: number): [number, number] => {
  const q = p.clone().project(camera);
  const h = Math.tan((camera.fov / 2) * (Math.PI / 180)) * depth;
  return [q.x * h * camera.aspect, q.y * h];
};

describe('a short line as the camera sees it', () => {
  it('runs and measures as its two ends do in the picture', () => {
    let into = 0;
    for (let i = 0; i < 400; i++) {
      const r = (k: number): number => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
      const middle = new Vector3((r(1) - 0.5) * 60, (r(2) - 0.5) * 30, -90 * r(3) + 5);
      const along = new Vector3(r(4) - 0.5, r(5) - 0.5, r(6) - 0.5).multiplyScalar(0.02);
      const at = view(middle);
      const [ax, ay] = pictured(middle.clone().addScaledVector(along, -0.5), -at.z);
      const [bx, by] = pictured(middle.clone().addScaledVector(along, 0.5), -at.z);
      const turned = along.clone().transformDirection(camera.matrixWorldInverse).multiplyScalar(along.length());
      const [x, y] = seen(at, turned);
      expect(x).toBeCloseTo(bx - ax, 6);
      expect(y).toBeCloseTo(by - ay, 6);
      if (Math.hypot(x - turned.x, y - turned.y) > 0.1 * along.length()) into++;
    }
    // The part that was missing once: for most of them it matters.
    expect(into).toBeGreaterThan(200);
  });

  it('keeps what lies across the view, and draws a line on the ground towards the eye upright', () => {
    expect(seen(new Vector3(8, -3, -20), new Vector3(1, 0.5, 0))).toEqual([1, 0.5]);
    // Straight ahead and below the eye, pointing away: up the picture, and shortened.
    const [x, y] = seen(new Vector3(0, -5, -20), new Vector3(0, 0, -2));
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(0.5, 9);
    // In the very middle of the view it is seen end on.
    expect(Math.hypot(...seen(new Vector3(0, 0, -20), new Vector3(0, 0, 3)))).toBe(0);
  });

  it('throws nothing across the picture from beside or behind the camera', () => {
    for (const at of [new Vector3(3, 1, -0.001), new Vector3(3, -2, 0), new Vector3(-4, 1, 6), new Vector3(0, 0, 0)]) {
      const [x, y] = seen(at, new Vector3(0.3, -0.2, 1));
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(Math.abs(x)).toBeLessThanOrEqual(0.3 + WIDEST + 1e-9);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.2 + WIDEST + 1e-9);
    }
  });
});
