import { describe, expect, it, vi } from 'vitest';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Box3,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  QuaternionKeyframeTrack,
  Scene,
  Skeleton,
  SkinnedMesh,
  Texture,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
  type MeshBasicNodeMaterial,
  type Object3D,
} from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { CallInfo, EnvFrame, EnvironmentContext, ViewInfo } from '../../../sdk/types';
import { NEUTRAL_LEVELS } from '../living/intensity';
import { createMusicDrive } from '../living/musicDirector';
import { frameUniforms } from '../../shaders/uniforms';
import { createSurfaceParticles } from '../../particles/surfaceParticles';
import type * as SurfaceParticlesModule from '../../particles/surfaceParticles';
import { asSolid, modelComponent } from './model';
import { passWaypoints } from './modelMotion';

vi.mock('../../particles/surfaceParticles', async (importOriginal) => {
  const mod = await importOriginal<typeof SurfaceParticlesModule>();
  return { ...mod, createSurfaceParticles: vi.fn(mod.createSurfaceParticles) };
});

const Q_HOWL = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 1.2);

/**
 * A rigged box creature: hips carrying a head bone, skinned (all vertices on the hips), with a
 * Walk clip that moves the hips forward 1.5 units/s (root motion) and swings the head, and a Howl
 * clip that tips the head to a fixed pose. With `neck` its front half hangs on the head.
 */
function creature(neck = false): GLTF {
  const scene = new Group();
  const hips = new Bone();
  hips.name = 'Hips';
  hips.position.set(0, 1, 0);
  const head = new Bone();
  head.name = 'Head';
  head.position.set(0, 0.5, 0.5);
  hips.add(head);
  const g = new BoxGeometry(1, 1, 2);
  const n = g.getAttribute('position').count;
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  if (neck) for (let i = 0; i < n; i++) if (g.getAttribute('position').getZ(i) > 0) g.getAttribute('skinIndex').setX(i, 1);
  g.translate(0, 1, 0);
  const body = new SkinnedMesh(g, new MeshStandardMaterial());
  body.name = 'Body';
  scene.add(hips, body);
  scene.updateMatrixWorld(true);
  body.bind(new Skeleton([hips, head]));
  const times = [0, 0.25, 0.5, 0.75, 1];
  const walk = new AnimationClip('Walk', 1, [
    new VectorKeyframeTrack('Hips.position', times, times.flatMap((t) => [0, 1, 1.5 * t])),
    new QuaternionKeyframeTrack('Head.quaternion', times, times.flatMap((t) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.sin(t * Math.PI * 2) * 0.5).toArray())),
  ]);
  const howl = new AnimationClip('Howl', 2, [new QuaternionKeyframeTrack('Head.quaternion', [0, 2], [...Q_HOWL.toArray(), ...Q_HOWL.toArray()])]);
  return { scene, scenes: [scene], animations: [walk, howl], cameras: [], asset: {}, parser: null as never, userData: {} } as unknown as GLTF;
}

function context(gltf: GLTF): EnvironmentContext {
  return {
    stageId: 'test',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, objects: 'dots' },
    uniforms: frameUniforms,
    assets: { url: () => null, loadGLTF: async () => gltf, release: () => undefined } as unknown as EnvironmentContext['assets'],
    bursts: {} as EnvironmentContext['bursts'],
    palette: {} as EnvironmentContext['palette'],
    ground: { height: () => 0, provide: () => undefined, surface: () => 0, setWaterLevel: () => undefined },
    sounds: { emit: () => undefined },
  };
}

const frame = (time: number, dt = 1 / 60): EnvFrame => ({ time, dt, audio: {} as EnvFrame['audio'], game: {} as EnvFrame['game'], presence: 1, music: createMusicDrive(), levels: NEUTRAL_LEVELS });

const bone = (root: Object3D, name: string): Bone => {
  let found: Bone | null = null;
  root.traverse((o) => {
    if (!found && o.name === name && (o as Bone).isBone) found = o as Bone;
  });
  return found!;
};

async function build(params: unknown, gltf = creature(), ctx: Partial<EnvironmentContext> = {}) {
  const component = await modelComponent.create({ ...context(gltf), ...ctx }, modelComponent.schema.parse(params));
  const roots = component.object.children;
  return { component, roots };
}

describe('model component', () => {
  it('gives particles their size, jitter and spread in world units at any instance scale', async () => {
    const make = vi.mocked(createSurfaceParticles);
    make.mockClear();
    await build({
      src: 'x.glb',
      render: 'particles',
      instances: [{ position: [0, 0, 0], scale: 0.05 }, { position: [5, 0, 0], scale: 1 }],
      particles: { count: 200, size: 0.3, jitter: 0.04, spread: 7 },
    });
    expect(make).toHaveBeenCalledTimes(2);
    const [small, unit] = make.mock.calls.map((c) => c[1]);
    for (const opts of [small!, unit!]) {
      expect(opts.size).toBe(0.3);
      expect(opts.jitter).toBe(0.04);
      expect(opts.spread).toBe(7);
      expect(opts.saturation).toBe(1);
    }
  });

  it('thins the dots of the parts it is told to, by mesh or material name', async () => {
    const make = vi.mocked(createSurfaceParticles);
    const withTuft = (): GLTF => {
      const g = creature();
      const tuft = new Mesh(new BoxGeometry(1, 1, 2), new MeshStandardMaterial());
      (tuft.material as MeshStandardMaterial).name = 'TailHair_Mat';
      g.scene.add(tuft);
      return g;
    };
    const dots = async (particles: object): Promise<number[]> => {
      make.mockClear();
      await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 400, ...particles } }, withTuft());
      return make.mock.calls[0]![0].map((s) => s.count);
    };
    expect(await dots({})).toEqual([200, 200]);
    expect(await dots({ thin: { parts: 'tailhair', share: 0.25 } })).toEqual([320, 80]);
    expect(await dots({ exclude: 'tailhair' })).toEqual([400]);
    // Left out is left out, whatever else is said about it.
    expect(await dots({ exclude: 'tailhair', thin: { parts: 'tailhair', share: 0.5 } })).toEqual([400]);
  });

  it('sits a skinned model on the ground from its posed bounds', async () => {
    const { roots } = await build({ src: 'x.glb', instances: [{ position: [0, 0, 0], scale: 2 }] });
    const root = roots[0]!;
    root.updateMatrixWorld(true);
    const body = root.getObjectByName('Body') as SkinnedMesh;
    body.skeleton.update();
    body.computeBoundingBox();
    expect(new Box3().setFromObject(root).min.y).toBeCloseTo(0, 4);
  });

  it('walks its path, faces the way it goes, and plays a stop clip while it stands', async () => {
    const { component, roots } = await build({
      src: 'x.glb',
      animation: { clip: 'Walk', inPlace: true },
      instances: [{ position: [0, 0, 0], walk: { to: [20, 0, 0], speed: 2, fade: 0.01, ease: 1, stops: [{ at: 0.5, for: 4, clip: 'Howl' }] } }],
    });
    const root = roots[0]!;
    const head = bone(root, 'Head');
    // Cruising: heading +x (yaw 90 degrees), halfway to the stop after 2.5 s.
    component.update!(frame(2.5));
    expect(root.position.x).toBeCloseTo(5, 4);
    const forward = new Vector3(0, 0, 1).applyQuaternion(root.quaternion);
    expect(forward.x).toBeCloseTo(1, 4);
    expect(head.quaternion.angleTo(Q_HOWL)).toBeGreaterThan(0.3);
    // 10 units of walking at 2 u/s plus half a second for easing in: standing at the stop, howling.
    component.update!(frame(7.5));
    expect(root.position.x).toBeCloseTo(10, 4);
    expect(head.quaternion.angleTo(Q_HOWL)).toBeLessThan(1e-3);
    // Back on the move afterwards.
    component.update!(frame(13));
    expect(root.position.x).toBeGreaterThan(11);
    expect(head.quaternion.angleTo(Q_HOWL)).toBeGreaterThan(0.3);
  });

  it('keeps the feet on the ground: the walk clip follows the distance covered', async () => {
    // Root motion 1.5 units/s at scale 2 is 3 world units per clip second: walking 3 u/s, one
    // clip cycle every second, so the pose repeats every second and the hips never drift.
    const { component, roots } = await build({
      src: 'x.glb',
      animation: { clip: 'Walk', inPlace: true },
      instances: [{ position: [0, 0, 0], scale: 2, walk: { to: [0, 0, 300], speed: 3, fade: 0.01 } }],
    });
    const root = roots[0]!;
    const head = bone(root, 'Head');
    const hips = bone(root, 'Hips');
    const at = (t: number) => {
      component.update!(frame(t));
      return { head: head.quaternion.clone(), hips: hips.position.clone() };
    };
    const a = at(10.2);
    const b = at(11.2);
    const c = at(10.45);
    expect(a.head.angleTo(b.head)).toBeLessThan(1e-3);
    expect(a.head.angleTo(c.head)).toBeGreaterThan(0.1);
    expect(a.hips.z).toBeCloseTo(0, 6);
    expect(b.hips.z).toBeCloseTo(0, 6);
  });

  it('swings flexed bones about their own axis on top of the rest pose', async () => {
    const { component, roots } = await build({
      src: 'x.glb',
      flex: [{ match: '^Head$', axis: [1, 0, 0], degrees: 30, period: 2 }],
      instances: [{ position: [0, 0, 0] }],
    });
    const head = bone(roots[0]!, 'Head');
    const angles = [0, 0.25, 0.5, 0.75, 1, 1.5].map((t) => {
      component.update!(frame(t));
      return head.quaternion.angleTo(new Quaternion());
    });
    // Each instance has its own phase, but the swing never exceeds the amplitude and does move.
    expect(Math.max(...angles)).toBeLessThanOrEqual((30 * Math.PI) / 180 + 1e-6);
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(0.1);
  });
});

describe('model component glow and reveal', () => {
  it('passes the glow to the particles, calmer under reduced motion, and adds an overlay for glowEdges', async () => {
    const make = vi.mocked(createSurfaceParticles);
    make.mockClear();
    const ctx = context(creature());
    await modelComponent.create(
      { ...ctx, quality: { ...ctx.quality, reducedMotion: true } },
      modelComponent.schema.parse({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 300, style: 'glow', glow: { shed: 0.2, flow: 1, color: '#ff0000' } } }),
    );
    const glow = make.mock.calls[0]![1].glow!;
    expect(glow.shed).toBeCloseTo(0.06, 6);
    expect(glow.flow).toBeCloseTo(0.3, 6);
    expect(glow.color[0]).toBeCloseTo(1, 6);
    make.mockClear();
    await modelComponent.create(context(creature()), modelComponent.schema.parse({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 300, style: 'glowEdges', glow: { overlay: 0.25 } } }));
    expect(make).toHaveBeenCalledTimes(2);
    expect(make.mock.calls[0]![1].glow).toBeUndefined();
    const count = (call: number) => make.mock.calls[call]![0].reduce((n, s) => n + s.count, 0);
    expect(count(1)).toBeCloseTo(count(0) * 0.25, -1);
    expect(make.mock.calls[1]![1].glow).toBeDefined();
  });

  it('sorts the glowEdges overlay with its dots, so it draws on top of them from every side', async () => {
    // A lopsided blob: a random quarter of its samples has a bounding centre of its own.
    const g = new IcosahedronGeometry(1, 3);
    g.scale(3, 1, 0.5);
    const scene = new Group();
    scene.add(new Mesh(g, new MeshStandardMaterial()));
    scene.updateMatrixWorld(true);
    const blob = { scene, scenes: [scene], animations: [], cameras: [], asset: {}, parser: null as never, userData: {} } as unknown as GLTF;
    const make = vi.mocked(createSurfaceParticles);
    make.mockClear();
    await modelComponent.create(context(blob), modelComponent.schema.parse({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 400, style: 'glowEdges', glow: { overlay: 0.2 } } }));
    const objects = (i: number) => (make.mock.results[i]!.value as ReturnType<typeof createSurfaceParticles>).objects;
    const [dots] = objects(0);
    const [overlay] = objects(1);
    // Transparent objects sort by their geometry's centre (then by id): equal centres, overlay created last.
    dots!.geometry.computeBoundingSphere();
    expect(overlay!.geometry.boundingSphere!.center.distanceTo(dots!.geometry.boundingSphere!.center)).toBe(0);
    expect(overlay!.parent).toBe(dots!.parent);
    expect(overlay!.id).toBeGreaterThan(dots!.id);
  });

  it('keeps creatures that arrive with the run hidden until their progress', async () => {
    const make = vi.mocked(createSurfaceParticles);
    make.mockClear();
    const { component } = await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 100 }, reveal: { from: 0.5, to: 0.6 } });
    const particles = make.mock.results[0]!.value as ReturnType<typeof createSurfaceParticles>;
    const at = (time: number, progress: number) => component.update!({ ...frame(time, 0.1), game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress } } as EnvFrame);
    for (let t = 0; t < 10; t += 0.1) at(t, 0.2);
    expect(particles.uniforms.presence.value).toBe(0);
    expect(particles.uniforms.dissolve.value).toBe(1);
    for (let t = 10; t < 30; t += 0.1) at(t, 0.8);
    expect(particles.uniforms.presence.value).toBeCloseTo(1, 3);
    expect(particles.uniforms.dissolve.value).toBeLessThan(0.01);
  });
});

describe('model component call-ins and reactive targets (SDK 1.5)', () => {
  const call = (action: CallInfo['action'], params: Record<string, unknown> = {}): CallInfo => ({ action, params, trigger: 'test', strength: 1, time: 0 });

  it('pace speeds the walk up and 0 stands it still', async () => {
    const { component, roots } = await build({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true }, instances: [{ position: [0, 0, 0], walk: { to: [100, 0, 0], speed: 2, fade: 0.01 } }] });
    const root = roots[0]!;
    const pace = component.reactive!.pace!;
    for (let t = 0; t <= 2; t += 0.1) component.update!(frame(t, 0.1));
    const x1 = root.position.x;
    pace.value = 2;
    for (let t = 2.1; t <= 4.05; t += 0.1) component.update!(frame(t, 0.1));
    expect(root.position.x - x1).toBeCloseTo(8, 0);
    pace.value = 0;
    const x2 = root.position.x;
    for (let t = 4.1; t <= 6; t += 0.1) component.update!(frame(t, 0.1));
    expect(root.position.x).toBeCloseTo(x2, 6);
  });

  it('the visible share fades instances out in order and back in', async () => {
    const { component, roots } = await build({ src: 'x.glb', instances: [{ position: [0, 0, 0] }, { position: [5, 0, 0] }, { position: [10, 0, 0] }, { position: [15, 0, 0] }] });
    component.reactive!.visible!.value = 0.5;
    for (let t = 0; t < 6; t += 0.1) component.update!(frame(t, 0.1));
    expect(roots.map((r) => r.visible)).toEqual([true, true, false, false]);
    component.reactive!.visible!.value = 1;
    for (let t = 6; t < 12; t += 0.1) component.update!(frame(t, 0.1));
    expect(roots.every((r) => r.visible)).toBe(true);
  });

  it('show and hide override the share, for a while with `hold`', async () => {
    const { component, roots } = await build({ src: 'x.glb', instances: [{ position: [0, 0, 0] }, { position: [5, 0, 0] }] });
    component.onCall!(call('hide', { instances: [1], seconds: 0.5, hold: 4 }));
    for (let t = 0; t < 3; t += 0.1) component.update!(frame(t, 0.1));
    expect(roots[1]!.visible).toBe(false);
    expect(roots[0]!.visible).toBe(true);
    for (let t = 3; t < 10; t += 0.1) component.update!(frame(t, 0.1));
    expect(roots[1]!.visible).toBe(true);
  });

  it('plays a named clip once over the base clip, then returns to it', async () => {
    const { component, roots } = await build({ src: 'x.glb', animation: { clip: 'Walk' }, instances: [{ position: [0, 0, 0] }] });
    const head = bone(roots[0]!, 'Head');
    component.update!(frame(0, 1 / 60));
    component.onCall!(call('clip', { clip: 'Howl', fade: 0.1, stagger: 0 }));
    for (let t = 1 / 60; t < 1; t += 1 / 60) component.update!(frame(t));
    expect(head.quaternion.angleTo(Q_HOWL)).toBeLessThan(0.05);
    for (let t = 1; t < 3; t += 1 / 60) component.update!(frame(t));
    expect(head.quaternion.angleTo(Q_HOWL)).toBeGreaterThan(0.3);
    // Unknown clips are ignored.
    expect(() => component.onCall!(call('clip', { clip: 'Nope' }))).not.toThrow();
  });

  it('sends a pass instance by the camera, clear of the board on screen, and hides it after', async () => {
    const gltf = creature();
    const camera = new PerspectiveCamera(42, 16 / 9, 0.1, 2000);
    camera.position.set(0, 2, 30);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const board = { x0: -0.16, y0: -0.8, x1: 0.16, y1: 0.8 };
    const view: ViewInfo = {
      boardRect: (m = 0) => ({ x0: board.x0 - m, y0: board.y0 - m, x1: board.x1 + m, y1: board.y1 + m }),
      toWorld: (x, y, d, out) => out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(d).add(camera.position),
      cameraPosition: (out) => out.copy(camera.position),
    };
    const component = await modelComponent.create({ ...context(gltf), view }, modelComponent.schema.parse({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true }, instances: [{ position: [0, 0, -50] }, { position: [0, -20, -400], pass: true }], pass: { duration: 5, side: 'right', ground: false } }));
    const passer = component.object.children[1]!;
    component.update!(frame(0, 0.1));
    expect(passer.visible).toBe(false);
    component.onCall!(call('pass'));
    const ndc = new Vector3();
    let seen = 0;
    for (let t = 0.1; t < 5.05; t += 0.1) {
      component.update!(frame(t, 0.1));
      if (!passer.visible) continue;
      seen++;
      ndc.copy(passer.position).project(camera);
      // Never in front of the board on screen, always on the right of it.
      expect(ndc.x).toBeGreaterThan(board.x1 + 0.1);
    }
    expect(seen).toBeGreaterThan(30);
    for (let t = 5.1; t < 6; t += 0.1) component.update!(frame(t, 0.1));
    expect(passer.visible).toBe(false);
  });

  it('lays a creature that moves by changing its shape on the ground, not above it', async () => {
    // It lies half a unit deep under its own middle, and can lift its head by two units or press it down by one.
    const body = new BoxGeometry(4, 1, 1);
    const at = body.getAttribute('position');
    const lifted = Float32Array.from({ length: at.count * 3 }, (_, i) => (i % 3 === 1 && at.getX((i / 3) | 0) > 0 ? 2 : 0));
    const pressed = lifted.map((v) => -v / 2);
    body.morphAttributes.position = [new Float32BufferAttribute(lifted, 3), new Float32BufferAttribute(pressed, 3)];
    body.morphTargetsRelative = true;
    const seal = new Mesh(body, new MeshStandardMaterial());
    seal.updateMorphTargets();
    const scene = new Group();
    scene.add(seal);
    const { roots } = await build({ src: 'seal.glb', instances: [{ position: [3, 0, -8] }] }, { scene, animations: [] } as unknown as GLTF);
    roots[0]!.updateMatrixWorld(true);
    expect(new Box3().setFromObject(roots[0]!, true).min.y).toBeCloseTo(0, 5);
  });

  it('sends it along a way of its own where the world has laid one, there and back', async () => {
    const view: ViewInfo = { boardRect: () => ({ x0: -0.2, y0: -0.8, x1: 0.2, y1: 0.8 }), toWorld: (_x, _y, _d, out) => out.set(999, 999, 999), cameraPosition: (out) => out.set(0, 2, 30) };
    const ground = { height: (x: number) => 0.1 * x };
    const way = [[-30, 0, -50], [-20, 2, -20], [-15, 0, 20]];
    for (const direction of ['in', 'out'] as const) {
      const component = await modelComponent.create({ ...context(creature()), view, ground } as unknown as EnvironmentContext, modelComponent.schema.parse({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true }, instances: [{ position: [0, 0, 0], pass: true }], pass: { duration: 5, direction, way } }));
      const passer = component.object.children[0]!;
      component.update!(frame(0, 0.1));
      component.onCall!(call('pass'));
      const been: Vector3[] = [];
      for (let t = 0.1; t < 5; t += 0.1) {
        component.update!(frame(t, 0.1));
        if (passer.visible) been.push(passer.position.clone());
      }
      expect(been.length).toBeGreaterThan(30);
      const [first, last] = direction === 'in' ? [been[0]!, been.at(-1)!] : [been.at(-1)!, been[0]!];
      expect(first.z).toBeLessThan(-40);
      expect(last.z).toBeGreaterThan(10);
      // Through the points, on the ground between them.
      expect(Math.min(...been.map((at) => Math.hypot(at.x + 20, at.z + 20)))).toBeLessThan(1);
      for (const at of been) expect(at.x).toBeLessThan(-14);
      expect(first.y).toBeCloseTo(0.1 * first.x, 0);
      component.dispose();
    }
  });

  it('reveal call-ins call creatures in whatever the progress', async () => {
    const make = vi.mocked(createSurfaceParticles);
    make.mockClear();
    const { component } = await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 100 }, reveal: { from: 0.5, to: 0.6, hold: 10 } });
    const particles = make.mock.results[0]!.value as ReturnType<typeof createSurfaceParticles>;
    const at = (time: number) => component.update!({ ...frame(time, 0.1), game: { progress: 0 } } as EnvFrame);
    at(0);
    component.onCall!(call('reveal', { hold: 8 }));
    for (let t = 0.1; t < 7; t += 0.1) at(t);
    expect(particles.uniforms.presence.value).toBeGreaterThan(0.9);
    for (let t = 7; t < 30; t += 0.1) at(t);
    expect(particles.uniforms.presence.value).toBeLessThan(0.05);
  });
});

describe('what a solid model takes from its world', () => {
  const materialsOf = (root: Object3D): (MeshStandardMaterial & { outputNode?: unknown })[] => {
    const found: (MeshStandardMaterial & { outputNode?: unknown })[] = [];
    root.traverse((o) => {
      const m = (o as SkinnedMesh).material;
      if (m) found.push(m as MeshStandardMaterial & { outputNode?: unknown });
    });
    return found;
  };

  it('leaves the materials a model came with alone unless asked', async () => {
    const { roots } = await build({ src: 'x.glb', instances: [{ position: [0, 0, 0] }] });
    for (const m of materialsOf(roots[0]!)) {
      expect(m.outputNode).toBeUndefined();
      expect(m.fog).toBe(true);
    }
  });

  it('offers the light of what its material rules make shine, and only then', async () => {
    const rule = [{ match: 'window', preset: 'emissive', color: '#3a2412', emissive: '#ffb45e', emissiveIntensity: 3 }];
    const lamp = (await build({ src: 'x.glb', materials: rule, instances: [{ position: [0, 0, 0] }] })).component;
    expect(lamp.reactive!.emissive!.value).toBe(1);
    const plain = (await build({ src: 'x.glb', instances: [{ position: [0, 0, 0] }] })).component;
    expect(plain.reactive!.emissive).toBeUndefined();
  });

  it('writes the haze, the light of the water and the blend into the ground into the output, per instance', async () => {
    const { roots } = await build({
      src: 'x.glb',
      haze: { color: '#2aaac6', density: 0.005 },
      ground: { color: '#9fb0a0', height: 1 },
      caustics: { strength: 0.4, scale: 0.3, speed: 0.5 },
      instances: [{ position: [0, 0, 0] }, { position: [9, -0.5, 0] }],
    });
    const a = materialsOf(roots[0]!);
    const b = materialsOf(roots[1]!);
    expect(a.length).toBeGreaterThan(0);
    for (const m of [...a, ...b]) {
      // The world's own haze replaces the scene fog; the rest rides in the same output node, which
      // the renderer copies from a classic material into the node material it builds.
      expect(m.outputNode).toBeTruthy();
      expect(Object.keys(m)).toContain('outputNode');
      expect(m.fog).toBe(false);
    }
    // Each instance has its own material: its foot blends at its own ground level.
    expect(a[0]).not.toBe(b[0]);
    expect(a[0]!.outputNode).not.toBe(b[0]!.outputNode);
  });
});

describe('near-field pass waypoints', () => {
  it('stay on one side, outside the widened board, and run in or out', () => {
    const rect = { x0: -0.2, y0: -0.9, x1: 0.18, y1: 0.9 };
    for (const side of [1, -1] as const) {
      const pts = passWaypoints(rect, side, 'in', -0.2, 18, 140, 0.15);
      for (const p of pts) expect(p.x * side).toBeGreaterThan((side > 0 ? rect.x1 : -rect.x0) + 0.15);
      expect(pts[0]!.distance).toBe(140);
      expect(pts[pts.length - 1]!.distance).toBe(18);
      for (let i = 1; i < pts.length; i++) expect(Math.abs(pts[i]!.x)).toBeGreaterThan(Math.abs(pts[i - 1]!.x));
    }
    const out = passWaypoints(rect, 1, 'out', 0, 18, 140, 0.15);
    expect(out[0]!.distance).toBe(18);
  });
});

describe('dotted creatures (SDK 1.10)', () => {
  const call = (action: CallInfo['action'], params: Record<string, unknown> = {}): CallInfo => ({ action, params, trigger: 'test', strength: 1, time: 0 });
  const make = vi.mocked(createSurfaceParticles);
  type Made = ReturnType<typeof createSurfaceParticles>;
  const made = (i: number): Made => make.mock.results[i]!.value as Made;
  const dotsIn = (i: number): number => make.mock.calls[i]![0].reduce((n, set) => n + set.count, 0);
  const walk = { to: [40, 0, 0], speed: 2 };

  it('gives a calf its share of the dots, as close together as on its mother', async () => {
    make.mockClear();
    const instances = [{ position: [0, 0, 0], scale: 4 }, { position: [9, 0, 0], scale: 2 }, { position: [18, 0, 0], scale: 2 }];
    const particles = { count: 1600, style: 'glowEdges', glow: { overlay: 0.5 } };
    await build({ src: 'x.glb', render: 'particles', instances, particles });
    expect([0, 1, 2, 3, 4, 5].map(dotsIn)).toEqual([1600, 800, 1600, 800, 1600, 800]);
    make.mockClear();
    await build({ src: 'x.glb', render: 'particles', instances, particles: { ...particles, even: true } });
    // Half as long is a quarter of the skin.
    expect([0, 1, 2, 3, 4, 5].map(dotsIn)).toEqual([1600, 800, 400, 200, 400, 200]);
    // The two calves draw the same quads, each on its own body.
    expect(made(4).objects[0]!.geometry).toBe(made(2).objects[0]!.geometry);
    expect(made(5).objects[0]!.geometry).toBe(made(3).objects[0]!.geometry);
    expect(made(4).objects[0]!.parent).not.toBe(made(2).objects[0]!.parent);
    expect(made(0).objects[0]!.geometry).not.toBe(made(2).objects[0]!.geometry);
  });

  it('puts a body under the dots that hides what is behind it, until the creature disperses', async () => {
    make.mockClear();
    const { component, roots } = await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 200, crisp: 0.8, occlude: { fill: 0.7, color: '#201008' } } });
    expect(make.mock.calls[0]![1]).toMatchObject({ standOff: 1.1, crisp: 0.8 });
    let body: Mesh | null = null;
    roots[0]!.traverse((o) => {
      if (o instanceof Mesh && !o.name.endsWith(':particles')) body = o;
    });
    const mesh = body as unknown as Mesh;
    const material = mesh.material as MeshStandardMaterial;
    expect(material.visible).toBe(true);
    expect(material.depthWrite).toBe(true);
    // Solid things first, then the bodies, then all dots.
    expect(mesh.renderOrder).toBeGreaterThan(0);
    expect(mesh.renderOrder).toBeLessThan(made(0).objects[0]!.renderOrder);
    component.update!(frame(0));
    expect(mesh.layers.mask).toBe(1);
    component.onCall!(call('hide', { seconds: 0.2 }));
    for (let t = 0; t < 1; t += 0.05) component.update!(frame(t, 0.05));
    expect(mesh.layers.mask).toBe(0);
    // Its dots hang under it: it must not take them out of the scene with it.
    expect(mesh.visible).toBe(true);
    component.onCall!({ ...call('show', { seconds: 0.2 }), time: 1 });
    for (let t = 1; t < 4; t += 0.05) component.update!(frame(t, 0.05));
    expect(mesh.layers.mask).toBe(1);
  });

  it('cuts that body out of its cards as the texture does, so that a leaf is no dark square', async () => {
    const plant = creature();
    const leaves = new Texture();
    for (const name of ['Leaf', 'Other leaf']) {
      const card = new Mesh(new BoxGeometry(1, 1, 0.01), new MeshStandardMaterial({ map: leaves, alphaTest: 0.5 }));
      card.name = name;
      plant.scene.add(card);
    }
    const painted = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ map: new Texture() }));
    painted.name = 'Pot';
    plant.scene.add(painted);
    const { component, roots } = await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 200, occlude: { fill: 0.7, color: '#201008' } } }, plant);
    const under: Record<string, MeshBasicNodeMaterial> = {};
    roots[0]!.traverse((o) => {
      if (o instanceof Mesh && !o.name.endsWith(':particles')) under[o.name] = o.material as MeshBasicNodeMaterial;
    });
    // What is solid keeps its whole shape, whatever is painted on it.
    expect(under.Body!.maskNode).toBeNull();
    expect(under.Pot).toBe(under.Body);
    expect(under.Leaf!.maskNode).toBeTruthy();
    expect(under['Other leaf']).toBe(under.Leaf);
    let gone = 0;
    for (const m of [under.Body!, under.Leaf!]) m.addEventListener('dispose', () => gone++);
    component.dispose();
    expect(gone).toBe(2);
  });

  it('draws nothing under the dots unless asked, and takes no haze then', async () => {
    make.mockClear();
    const { roots } = await build({ src: 'x.glb', render: 'particles', haze: { color: '#8899aa', density: 0.01 }, instances: [{ position: [0, 0, 0] }], particles: { count: 50, blend: 'normal' } });
    expect(make.mock.calls[0]![1].standOff).toBeUndefined();
    expect((made(0).objects[0]!.material as { outputNode?: unknown }).outputNode ?? null).toBeNull();
    roots[0]!.traverse((o) => {
      if (o instanceof Mesh && !o.name.endsWith(':particles')) expect((o.material as MeshStandardMaterial).visible).toBe(false);
    });
    make.mockClear();
    await build({ src: 'x.glb', render: 'particles', haze: { color: '#8899aa', density: 0.01 }, instances: [{ position: [0, 0, 0] }], particles: { count: 50, blend: 'normal', occlude: true } });
    expect((made(0).objects[0]!.material as { outputNode?: unknown }).outputNode).toBeTruthy();
  });

  it('leaves a trail from what swings, one cloud for the whole herd, and takes it along when it goes', async () => {
    const params = { src: 'x.glb', render: 'particles', animation: { clip: 'Walk', inPlace: true }, instances: [{ position: [0, 0, 0], walk }, { position: [0, 0, 6], walk: { ...walk, to: [40, 0, 6] } }], particles: { count: 300, style: 'glow', glow: {} as object } };
    const { component: plain } = await build(params, creature(true));
    expect(plain.object.children).toHaveLength(2);
    params.particles.glow = { trail: { share: 0.4, seconds: 1, threads: 20, speed: [0.1, 1] } };
    const { component } = await build(params, creature(true));
    expect(component.object.children).toHaveLength(3);
    const trail = component.object.children[2] as Mesh;
    for (let t = 0; t < 2; t += 1 / 30) component.update!(frame(t, 1 / 30));
    expect(trail.visible).toBe(true);
    let gone = false;
    trail.geometry.addEventListener('dispose', () => (gone = true));
    component.dispose();
    expect(gone).toBe(true);
  });

  it('runs bands of light along the body: by the clock, or one with each beat of its clip', async () => {
    const base = { src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 60, style: 'glow', glow: { pulse: { speed: 0.5 } as object } } };
    make.mockClear();
    const { component } = await build(base);
    const along = make.mock.calls[0]![0][0]!.along!;
    expect(Math.min(...along)).toBe(0);
    expect(Math.max(...along)).toBe(1);
    component.update!(frame(0, 0));
    const start = made(0).uniforms.pulse.value;
    for (let t = 0.1; t < 1.05; t += 0.1) component.update!(frame(t, 0.1));
    expect((((made(0).uniforms.pulse.value - start) % 1) + 1) % 1).toBeCloseTo(0.5, 4);
    // Bindable on its own.
    component.reactive!.pulse!.value = 0.25;
    component.update!(frame(1.1, 0.1));
    expect(made(0).uniforms.pulseLevel.value).toBe(0.25);
    make.mockClear();
    base.particles.glow.pulse = { stroke: 2 };
    const { component: beat } = await build({ ...base, animation: { clip: 'Walk', inPlace: true, vary: 0 } });
    // The clip lasts a second: two bands a second, in step with it.
    beat.update!(frame(0, 0));
    const from = made(0).uniforms.pulse.value;
    for (let t = 1; t <= 15; t++) beat.update!(frame(t / 60, 1 / 60));
    expect((((made(0).uniforms.pulse.value - from) % 1) + 1) % 1).toBeCloseTo(0.5, 3);
  });

  it('dims the light on a painted body without dimming the body', async () => {
    make.mockClear();
    const { component } = await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 60, style: 'glowEdges', brightness: 0.8, glow: { overlay: 0.5, brightness: 1.2 } } });
    component.update!(frame(0));
    expect(made(0).uniforms.brightness.value).toBeCloseTo(0.8, 6);
    expect(made(1).uniforms.brightness.value).toBeCloseTo(1.2, 6);
    component.reactive!.glow!.value = 0.1;
    component.update!(frame(0.1));
    expect(made(0).uniforms.brightness.value).toBeCloseTo(0.8, 6);
    expect(made(1).uniforms.brightness.value).toBeCloseTo(0.12, 6);
    // Only where there is such a light.
    const { component: plain } = await build({ src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }], particles: { count: 60 } });
    expect(plain.reactive!.glow).toBeUndefined();
  });

  it('halts a walker for a call and lets it go on where it stood', async () => {
    const { component, roots } = await build({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true }, instances: [{ position: [0, 0, 0], walk: { to: [200, 0, 0], speed: 2, fade: 0.001 } }] });
    const x = (): number => roots[0]!.position.x;
    let t = 0;
    const run = (seconds: number): number => {
      const from = x();
      for (const end = t + seconds; t < end; t += 1 / 60) component.update!(frame(t));
      return x() - from;
    };
    expect(run(1)).toBeCloseTo(2, 1);
    // The Howl lasts two seconds.
    component.onCall!({ ...call('clip', { clip: 'Howl', halt: true, stagger: 0, fade: 0.3 }), time: t });
    const slowing = run(1);
    expect(slowing).toBeLessThan(1);
    expect(run(0.6)).toBeLessThan(0.15);
    const head = bone(roots[0]!, 'Head');
    expect(head.quaternion.angleTo(Q_HOWL)).toBeLessThan(0.05);
    // No leap to make up for the time it stood.
    const next = run(1);
    expect(next).toBeGreaterThan(0.3);
    expect(next).toBeLessThan(2.05);
    run(1.5);
    expect(run(1)).toBeCloseTo(2, 1);
    // Without `halt` it keeps walking through the clip.
    component.onCall!({ ...call('clip', { clip: 'Howl', stagger: 0 }), time: t });
    expect(run(1)).toBeCloseTo(2, 1);
  });

  it('goes on looping a clip after a call for that same clip', async () => {
    for (const inst of [{ position: [0, 0, 0] }, { position: [0, 0, 0], walk: { to: [200, 0, 0], speed: 2, fade: 0.001 } }]) {
      const { component, roots } = await build({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true, vary: 0 }, instances: [inst] });
      const head = bone(roots[0]!, 'Head');
      const nods = (from: number, to: number): number => {
        let most = 0;
        for (let t = from; t < to; t += 1 / 60) {
          component.update!(frame(t));
          most = Math.max(most, Math.abs(head.quaternion.x));
        }
        return most;
      };
      const before = nods(0, 1.5);
      expect(before).toBeGreaterThan(0.2);
      component.onCall!({ ...call('clip', { clip: 'Walk', stagger: 0, fade: 0.1 }), time: 1.5 });
      nods(1.5, 3);
      expect(nods(3, 4.5)).toBeCloseTo(before, 2);
    }
  });

  it('gives a stop clip way to one it is called to while it stands there', async () => {
    const { component, roots } = await build({
      src: 'x.glb',
      animation: { clip: 'Walk', inPlace: true },
      instances: [{ position: [0, 0, 0], walk: { to: [10, 0, 0], speed: 2, fade: 0.001, stops: [{ at: 0.1, for: 30, clip: 'Howl' }] } }],
    });
    const head = bone(roots[0]!, 'Head');
    let t = 0;
    for (; t < 4; t += 1 / 60) component.update!(frame(t));
    expect(head.quaternion.angleTo(Q_HOWL)).toBeLessThan(0.02);
    // Called to the clip of the walk: it takes over from the stop's and hands back to it.
    component.onCall!({ ...call('clip', { clip: 'Walk', stagger: 0, fade: 0.1 }), time: t });
    for (const end = t + 0.5; t < end; t += 1 / 60) component.update!(frame(t));
    expect(head.quaternion.angleTo(Q_HOWL)).toBeGreaterThan(0.6);
    for (const end = t + 1.5; t < end; t += 1 / 60) component.update!(frame(t));
    expect(head.quaternion.angleTo(Q_HOWL)).toBeLessThan(0.02);
  });

  it('strolls: companions set out together, each at a pace of its own, and stay within sight', async () => {
    const start = { position: [0, 0, 0], walk: { to: [400, 0, 0], speed: 2, fade: 0.001, phase: 0.1 } };
    const { component, roots } = await build({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true }, instances: [0, 1, 2].map(() => ({ ...start, walk: { ...start.walk, stroll: 0.4 } })) });
    const { component: march, roots: files } = await build({ src: 'x.glb', animation: { clip: 'Walk', inPlace: true }, instances: [start, start] });
    let apart = 0;
    for (let t = 0; t < 60; t += 1 / 10) {
      component.update!(frame(t, 1 / 10));
      march.update!(frame(t, 1 / 10));
      const xs = roots.map((r) => r.position.x);
      apart = Math.max(apart, Math.max(...xs) - Math.min(...xs));
      expect(files[0]!.position.x).toBe(files[1]!.position.x);
      for (const x of xs) expect(Math.abs(x - files[0]!.position.x)).toBeLessThan(4);
    }
    expect(apart).toBeGreaterThan(0.8);
  });

  it('fades the feet of a walker into the ground it is on, not the ground it started from', async () => {
    const hill = { height: (x: number) => x * 0.1, provide: () => undefined, surface: () => 0, setWaterLevel: () => undefined } as unknown as EnvironmentContext['ground'];
    const { component, roots } = await build({ src: 'x.glb', ground: { color: '#776655', height: 1 }, instances: [{ position: [0, 0.2, 0], walk: { to: [100, 0.2, 0], speed: 10, fade: 0.001 } }] }, creature(), { ground: hill });
    const values = (): number[] => {
      const found: number[] = [];
      roots[0]!.traverse((o) => {
        const node = o instanceof Mesh ? (o.material as { outputNode?: { traverse(f: (n: { isUniformNode?: boolean; value?: unknown }) => void): void } }).outputNode : null;
        node?.traverse((n) => typeof n.value === 'number' && n.isUniformNode && found.push(n.value));
      });
      return found;
    };
    for (let t = 0; t <= 5; t += 0.05) component.update!(frame(t, 0.05));
    const x = roots[0]!.position.x;
    expect(x).toBeGreaterThan(40);
    expect(values().some((v) => Math.abs(v - x * 0.1) < 1e-6)).toBe(true);
  });
});

describe('a layer written for dots, drawn as solid models (SDK 1.11)', () => {
  const solid: Partial<EnvironmentContext> = { quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, objects: 'solid' } };
  const herd = { src: 'x.glb', render: 'particles', instances: [{ position: [0, 0, 0] }, { position: [6, 0, -4] }] };
  const materials = (root: Object3D): MeshStandardMaterial[] => {
    const found: MeshStandardMaterial[] = [];
    root.traverse((o) => {
      if ((o as Mesh).isMesh) found.push((o as Mesh).material as MeshStandardMaterial);
    });
    return found;
  };

  it('takes the look its `solid` block gives it, stands on a shadow, and stays as it is where it asks to', () => {
    const parsed = (more: object) => modelComponent.schema.parse({ ...herd, haze: { color: '#102030', density: 0.01 }, ...more });
    const plain = asSolid(parsed({}));
    expect(plain).toMatchObject({ render: 'solid', shadow: { strength: 0.5, size: 1 }, haze: { color: '#102030' } });
    const given = asSolid(parsed({ solid: { exposure: 0.4, haze: { color: '#ffffff', density: 0.02 }, shadow: { strength: 0 } } }));
    expect(given.exposure).toBe(0.4);
    expect(given.haze!.color).toBe('#ffffff');
    expect(given.shadow!.strength).toBe(0);
    expect(given.instances).toHaveLength(2);
    const kept = parsed({ solid: { keep: true } });
    expect(asSolid(kept)).toBe(kept);
  });

  it('draws the model itself and no dots, with all shadows in one draw call', async () => {
    const make = vi.mocked(createSurfaceParticles);
    make.mockClear();
    const { component, roots } = await build(herd, creature(), solid);
    expect(make).not.toHaveBeenCalled();
    component.update!(frame(0.1));
    const shadows = roots.filter((o) => o.name === 'ground-shadows');
    expect(shadows).toHaveLength(1);
    const animals = roots.filter((o) => o !== shadows[0]);
    expect(animals).toHaveLength(2);
    for (const a of animals) {
      expect(a.visible).toBe(true);
      for (const m of materials(a)) expect(m.opacity).toBe(1);
    }
    // A world that was made solid from the start gets neither unless it asks.
    const { roots: old } = await build({ ...herd, render: 'solid' }, creature(), solid);
    expect(old.some((o) => o.name === 'ground-shadows')).toBe(false);
  });

  it('answers to every name the dots answer to, so that a world’s bindings hold either way', async () => {
    const layer = { ...herd, particles: { count: 200, style: 'glow', glow: { shed: 0.1, pulse: { color: '#ffffff' } } } };
    const dots = Object.keys((await build(layer)).component.reactive!);
    const body = (await build(layer, creature(), solid)).component.reactive!;
    expect(Object.keys(body)).toEqual(expect.arrayContaining(dots));
    expect(body.exposure!.value).toBe(1);
  });

  it('turns round where its way ends in view and walks home, never leaping and never fading', async () => {
    const walk = { to: [14, 0, -30], speed: 5, fade: 0.2 };
    const { component, roots } = await build({ ...herd, instances: [{ position: [-14, 0, -30], walk }] }, creature(), solid);
    const last = new Vector3();
    let [seenRight, seenHome] = [false, false];
    for (let i = 0; i < 30 * 40; i++) {
      component.update!(frame(i / 30, 1 / 30));
      const at = roots[0]!.position;
      expect(roots[0]!.visible).toBe(true);
      if (i > 0) expect(at.distanceTo(last)).toBeLessThan((5 / 30) * 1.7);
      last.copy(at);
      if (at.x > 13) seenRight = true;
      if (seenRight && at.x < -13) seenHome = true;
    }
    expect(seenHome).toBe(true);
    for (const m of materials(roots[0]!)) expect(m.opacity).toBe(1);
  });

  it('fades in when the run calls it, a body and not a cloud', async () => {
    const { component, roots } = await build({ ...herd, instances: [{ position: [0, 0, 0] }], reveal: { from: 0.5, to: 0.6 } }, creature(), solid);
    const at = (time: number, progress: number) => component.update!({ ...frame(time, 0.1), game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress } } as EnvFrame);
    for (let t = 0; t < 5; t += 0.1) at(t, 0.2);
    expect(roots[0]!.visible).toBe(false);
    let last = 0;
    const levels = new Set<number>();
    for (let t = 5; t < 20; t += 0.1) {
      at(t, 0.8);
      const now = materials(roots[0]!)[0]!.opacity;
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
      levels.add(now);
    }
    expect(last).toBe(1);
    expect(levels.size).toBeGreaterThan(8);
    expect(materials(roots[0]!)[0]!.alphaHash).toBe(false);
  });
});
