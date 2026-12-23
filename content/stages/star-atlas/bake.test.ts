import { AnimationClip, BoxGeometry, Group, Mesh, MeshBasicMaterial, NumberKeyframeTrack, VectorKeyframeTrack } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { bakeBody, type BodySpec } from './bake';
import { FACE_STEPS, packNormal, unpackNormal } from './beastTable';
import { angleBetween, normalize3, type Vec3 } from './celestial';

/**
 * A stand-in for an animal: a long box that faces +z in its file (as most models do), with a small
 * box for its head, 2 units ahead. Its walk carries it 3 units along z in 2 seconds and bobs.
 */
function animal(): { root: Group; clips: AnimationClip[] } {
  const root = new Group();
  const body = new Mesh(new BoxGeometry(1, 1.5, 4), new MeshBasicMaterial({ name: 'hide' }));
  body.name = 'body';
  body.position.set(0, 1.25, 0);
  const head = new Mesh(new BoxGeometry(0.6, 0.6, 0.6), new MeshBasicMaterial({ name: 'mane' }));
  head.name = 'head';
  head.position.set(0, 2.4, 2);
  const hips = new Group();
  hips.name = 'hips';
  hips.add(body, head);
  root.add(hips);
  return {
    root,
    clips: [
      new AnimationClip('Stand', 2, [new NumberKeyframeTrack('hips.position[y]', [0, 1, 2], [0, 0.1, 0])]),
      new AnimationClip('Walk', 2, [new VectorKeyframeTrack('hips.position', [0, 1, 2], [0, 0, 0, 0, 0.1, 1.5, 0, 0, 3])]),
      // Four steps in one clip, that end a little beside where they began.
      new AnimationClip('Trot', 4, [new NumberKeyframeTrack('hips.position[y]', [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], [0, 0.2, 0.05, 0.2, 0, 0.2, 0, 0.2, 0])]),
    ],
  };
}

const SPEC: BodySpec = { dots: 900, seed: 5, yaw: 90, clips: [{ clip: 'Stand', frames: 4 }, { clip: 'Walk', frames: 8 }, { clip: 'Trot', frames: 5, cycles: 4 }] };
const extent = (p: Float32Array, frame: number, dots: number, axis: number): [number, number] => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < dots; i++) {
    const v = p[(frame * dots + i) * 3 + axis] as number;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
};

describe('an animal as dots', () => {
  it('comes out facing forward, its feet on the ground, the middle of its length at nought', () => {
    const { root, clips } = animal();
    const b = bakeBody(root, clips, SPEC);
    expect(b.frames).toBe(17);
    const [back, front] = extent(b.positions, 0, b.dots, 0);
    expect(front - back).toBeGreaterThan(4);
    expect((front + back) / 2).toBeCloseTo(0, 1);
    expect(extent(b.positions, 0, b.dots, 1)[0]).toBeCloseTo(0, 1);
    // The head is in front, and high.
    let head = 0;
    for (let i = 0; i < b.dots; i++) if ((b.positions[i * 3 + 1] as number) > 1.7) head = Math.max(head, b.positions[i * 3] as number);
    expect(head).toBeGreaterThan(1.7);
    for (const v of b.positions) expect(Number.isFinite(v)).toBe(true);
  });

  it('gives up the travel of a walk and says how fast it was', () => {
    const { root, clips } = animal();
    const b = bakeBody(root, clips, SPEC);
    const walk = b.clips[1];
    expect(walk?.pace).toBeCloseTo(1.5, 1);
    expect(b.clips[0]?.pace ?? 0).toBeLessThan(0.05);
    for (let k = 0; k < (walk?.frames ?? 0); k++) {
      const [back, front] = extent(b.positions, (walk?.first ?? 0) + k, b.dots, 0);
      expect(Math.abs((front + back) / 2)).toBeLessThan(0.25);
    }
  });

  it('keeps one step of a clip that holds several, and closes it into a loop', () => {
    const { root, clips } = animal();
    const b = bakeBody(root, clips, SPEC);
    const trot = b.clips[2];
    expect(trot?.seconds).toBeCloseTo(1, 6);
    const height = (k: number): number => extent(b.positions, (trot?.first ?? 0) + k, b.dots, 1)[0];
    // From the last moment back to the first is no larger a step than any other.
    const steps = [0, 1, 2, 3, 4].map((k) => Math.abs(height((k + 1) % 5) - height(k)));
    expect(steps[4] as number).toBeLessThanOrEqual(Math.max(...steps.slice(0, 4)) + 1e-6);
  });

  it('knows when the feet strike, those in front and those behind; a body held still strikes nothing', () => {
    // A trunk that keeps its height, and two pairs of legs that stand in turn: in front around a quarter of the loop, behind around seven tenths.
    const root = new Group();
    const trunk = new Mesh(new BoxGeometry(1, 0.8, 4), new MeshBasicMaterial());
    trunk.position.y = 2;
    root.add(trunk);
    const times = Array.from({ length: 25 }, (_, i) => i / 24);
    const tracks = ([['fore', 1.6, 0.25], ['hind', -1.6, 0.7]] as const).map(([name, z, when]) => {
      const leg = new Mesh(new BoxGeometry(0.3, 1.2, 0.3), new MeshBasicMaterial());
      leg.name = name;
      leg.position.set(0, 1, z);
      root.add(leg);
      return new NumberKeyframeTrack(`${name}.position[y]`, times, times.map((t) => 0.6 + 0.7 * Math.max(0, -Math.cos((t - when) * Math.PI * 2) + 0.4)));
    });
    const gallop = bakeBody(root, [new AnimationClip('Gallop', 1, tracks)], { dots: 900, seed: 3, yaw: 90, clips: [{ clip: 'Gallop', frames: 12 }] }).clips[0];
    expect(gallop?.strikes[0]).toBeCloseTo(0.25, 1);
    expect(gallop?.strikes[1]).toBeCloseTo(0.7, 1);
    const whale = bakeBody(new Group().add(new Mesh(new BoxGeometry(1, 1, 5), new MeshBasicMaterial())), [], { dots: 400, seed: 3, yaw: 90, clips: [] });
    expect(whale.clips[0]?.strikes).toEqual([-1, -1]);
  });

  it('leaves the model as it found it', () => {
    const { root, clips } = animal();
    const hips = root.children[0];
    bakeBody(root, clips, SPEC);
    expect(hips?.position.length()).toBeCloseTo(0, 9);
    expect(hips?.rotation.x).toBeCloseTo(0, 9);
  });

  it('thins the parts it is told to, leaves others out, and spares the side nobody sees', () => {
    const above = (spec: Partial<BodySpec>): number => {
      const { root, clips } = animal();
      const b = bakeBody(root, clips, { ...SPEC, ...spec });
      let n = 0;
      for (let i = 0; i < b.dots; i++) if ((b.positions[i * 3 + 1] as number) > 2.05) n++;
      return n / b.dots;
    };
    expect(above({ thin: [{ part: 'mane', share: 0.2 }] })).toBeLessThan(above({}) * 0.45);
    expect(above({ exclude: '^head$' })).toBe(0);
    const { root, clips } = animal();
    const b = bakeBody(root, clips, { ...SPEC, seen: { from: [0, 0, 1], share: 0.2 } });
    let near = 0;
    let far = 0;
    for (let i = 0; i < b.dots; i++) {
      const z = b.normals[i * 3 + 2] as number;
      if (z > 0.9) near++;
      if (z < -0.9) far++;
    }
    expect(near).toBeGreaterThan(far * 3);
    expect(far).toBeGreaterThan(0);
  });

  it('is the same every time', () => {
    const one = animal();
    const two = animal();
    expect(bakeBody(one.root, one.clips, SPEC).positions).toEqual(bakeBody(two.root, two.clips, SPEC).positions);
  });
});

describe('a direction in one number', () => {
  it('survives being packed, to about two degrees', () => {
    const seen = new Set<number>();
    let off = 0;
    for (let i = 0; i < 400; i++) {
      const a = i * 2.399963;
      const y = 1 - (2 * (i + 0.5)) / 400;
      const r = Math.sqrt(1 - y * y);
      const v: Vec3 = normalize3([Math.cos(a) * r, y, Math.sin(a) * r]);
      const n = packNormal(...v);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(FACE_STEPS * FACE_STEPS);
      const miss = angleBetween(unpackNormal(n), v);
      expect(miss).toBeLessThan(5.5);
      off += miss / 400;
      seen.add(n);
    }
    expect(off).toBeLessThan(2.2);
    expect(seen.size).toBeGreaterThan(350);
  });
});
