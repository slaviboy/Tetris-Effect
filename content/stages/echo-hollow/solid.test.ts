import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, Scene, Sprite, Vector3, type InstancedBufferGeometry, type InstancedMesh, type Object3D } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext } from '@prismfall/sdk';
import stage from './stage.json';
import { echoBats } from './bats';
import { EYE } from './field';
import { echoFigures } from './figures';
import { echoLake } from './lake';
import { echoMist } from './mist';
import { bodiesOf, rocking, standing, type Place, type Stand } from './placing';
import { echoCave } from './rock';
import { GLOWS, hollow, release } from './shared';
import { batBody } from './solidBats';
import { sheet } from './surface';
import { echoGlowworms } from './worms';

/** Echo Hollow while the player has things drawn as solid 3D models. */
const part = (name: string, box: BoxGeometry, material = 'Stone'): Group => {
  const node = new Group();
  node.name = name;
  const paint = new MeshStandardMaterial();
  paint.name = material;
  box.setAttribute('color', new BufferAttribute(new Float32Array(box.getAttribute('position').count * 4).fill(0.6), 4));
  node.add(new Mesh(box, paint));
  return node;
};
const file = (src: string): Group => {
  const scene = new Group();
  if (src.includes('cave.glb')) scene.add(part('Rock', new BoxGeometry(40, 20, 40, 4, 4, 4)), part('Image', new BoxGeometry(40, 20, 40, 2, 2, 2)));
  // It lies along +x with its wings along z.
  else if (src.includes('bat')) scene.add(part('near', new BoxGeometry(1, 0.2, 3.5, 4, 1, 12)), part('middle', new BoxGeometry(1, 0.2, 3.5, 1, 1, 4)));
  else scene.add(part('Thing', new BoxGeometry(1, 2, 1)), part('Lantern', new BoxGeometry(0.1, 0.1, 0.1), 'Glass'));
  return scene;
};

describe('the solid cave', () => {
  const FACTORIES = new Map(([echoCave, echoLake, echoMist, echoGlowworms, echoBats, echoFigures] as unknown as ComponentFactory[]).map((c) => [c.type, c]));

  it('builds, answers, lets its bats out and leaves nothing behind', async () => {
    let held = 0;
    const ctx = {
      stageId: 'echo-hollow',
      scene: new Scene(),
      quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, objects: 'solid' },
      uniforms: frameUniforms,
      assets: { url: () => null, json: () => null, loadGLTF: (src: string) => (held++, Promise.resolve({ scene: file(src), animations: [] })), release: () => held-- },
      ground: { height: () => -14, provide: () => undefined, surface: () => -12.5, setWaterLevel: () => undefined },
      sounds: { emit: () => undefined },
    } as unknown as EnvironmentContext;
    frameUniforms.worldEvents.value = 1;
    const layers = new Map<string, EnvironmentComponent>();
    for (const l of stage.environment.layers as unknown as { id: string; type: string; params: Record<string, unknown> }[]) {
      const c = FACTORIES.get(l.type);
      if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
    }
    const h = await hollow(ctx);
    expect(h.solid).toBe(true);
    let time = 50;
    const run = (seconds: number, game: Record<string, number> = {}, each?: () => void): void => {
      for (let i = 0; i < seconds * 30; i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        for (const l of layers.values()) l.update?.({ time, dt: 1 / 30, presence: 1, levels: { animation: 1, events: 1 }, music: { active: true }, game: { danger: 0, combo: -1, progress: 0, stackHeight: 0.2, daylight: 0, ...game } } as unknown as EnvFrame);
        each?.();
      }
    };

    // Rock, crystals, stalagmites and bats are solid; what is left in points are lights, drops and mist.
    const dots = (id: string): number => {
      let n = 0;
      layers.get(id)!.object.traverse((o: Object3D) => (n += o instanceof Sprite ? o.count : 0));
      return n;
    };
    for (const id of ['cave', 'crystals', 'stalagmites', 'flowstone', 'boat', 'bats']) expect(dots(id), id).toBe(0);
    expect(dots('lake')).toBeLessThan(1500);
    const meshes = (id: string): Mesh[] => {
      const out: Mesh[] = [];
      layers.get(id)!.object.traverse((o: Object3D) => o instanceof Mesh && !(o instanceof Sprite) && out.push(o));
      return out;
    };
    expect(meshes('cave').map((m) => m.name)).toEqual(['echo-cave:rock', 'echo-cave:image']);
    expect(meshes('lake').some((m) => m.name === 'echo-lake:surface')).toBe(true);
    // Every solid thing works out its own night: the host's would darken it a second time.
    for (const id of ['cave', 'crystals', 'boat', 'bats']) for (const m of meshes(id)) expect((m.material as MeshStandardMaterial).userData.ownNight, id).toBe(true);

    // Each crystal has its place among what glows, and rings on after an echo.
    const lit = (): number => h.glows.reduce((sum, g) => sum + g.w, 0);
    const crystals = stage.environment.layers.find((l) => l.id === 'crystals')!.params.places as readonly unknown[];
    expect(crystals.length).toBeLessThanOrEqual(GLOWS);
    run(1);
    expect(h.glows.filter((g) => g.w > 0)).toHaveLength(crystals.length);
    const quiet = lit();
    let most = 0;
    for (const l of layers.values()) l.onGameEvent?.({ kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false } as never);
    run(4, {}, () => (most = Math.max(most, lit())));
    expect(most).toBeGreaterThan(quiet * 1.6);

    // Both sizes of the bat are drawn, each with its image in the lake.
    const flocks = meshes('bats').map((m) => (m.geometry as InstancedBufferGeometry).instanceCount);
    expect(flocks).toEqual([480, 8]);
    layers.get('bats')!.onCall?.({ action: 'burst', params: {}, strength: 1 } as never);
    run(3);
    expect(h.bats!.stream.waves).toBeGreaterThan(0);

    // The boat is found only when the roof has settled.
    expect(meshes('boat').some((m) => m.visible)).toBe(false);
    run(30, { progress: 1, daylight: 1 });
    expect(meshes('boat').every((m) => m.visible)).toBe(true);
    expect(h.u.lamp.value.w).toBeGreaterThan(1);

    for (const l of layers.values()) l.setPresence?.(0);
    run(0.1);
    expect(meshes('cave').every((m) => !m.visible)).toBe(true);
    release(ctx, h);
    for (const l of layers.values()) l.dispose();
    expect([held, h.users, h.u.lamp.value.w]).toEqual([0, 0, 0]);
    expect(lit()).toBe(0);
  }, 30_000);

  it('has a sheet of water as wide as the picture, from the player to the far end', () => {
    const { position, index } = sheet(-12.5, 1.05, 0.5, 380);
    let last = 0;
    for (let i = 0; i < position.length; i += 3 * 73) {
      const depth = EYE.z - position[i + 2]!;
      expect(depth).toBeGreaterThan(last);
      last = depth;
      expect(position[i + 1]).toBe(-12.5);
      expect((position[i]! - EYE.x) / depth).toBeCloseTo(-1.05, 4);
    }
    expect(last).toBeCloseTo(380, 3);
    expect(index.reduce((a, b) => Math.max(a, b), 0)).toBe(position.length / 3 - 1);
    // Faces look up.
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(position, index[k]! * 3)) as [Vector3, Vector3, Vector3];
    expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
  });

  it('turns a bat out of its file round to its own axes', () => {
    const { geometry } = batBody(file('bat-still.glb'), 'near');
    const p = geometry.getAttribute('position');
    const reach = [0, 0, 0];
    for (let i = 0; i < p.count; i++) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, k) => (reach[k] = Math.max(reach[k]!, Math.abs(v))));
    // Its wings are one half span to each side, its body is shorter than they are wide.
    expect(reach[0]).toBeCloseTo(1, 5);
    expect(reach[2]).toBeCloseTo(0.5 / 1.75, 5);
    expect(reach[1]).toBeCloseTo(0.1 / 1.75, 5);
    expect(geometry.getAttribute('uv').count).toBe(p.count);
  });

  it('moves what floats and its image together, and leaves the rest where it stands', () => {
    const lake = -12.5;
    const place = (on: Place['on'], x: number): Place => ({ at: [x, -30], on, lift: 0, turn: [30, 0, 0], size: 8 });
    const bob = { height: 0.5, lean: 6, seconds: 5 };
    const stands: Stand[] = (['water', 'rock'] as const).map((on, i) => ({ place: place(on, i * 20), foot: lake, to: standing(place(on, i * 20), lake, [-1, 0, -1], [1, 2, 1]) }));
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial()));
    const b = bodiesOf(scene, stands, { name: 'test', mirror: true, lake, bob, material: (m) => m.material as MeshStandardMaterial });
    const where = (i: number): Vector3 => {
      const m = (b.meshes[0] as InstancedMesh).matrixWorld.clone();
      (b.meshes[0] as InstancedMesh).getMatrixAt(i, m);
      return new Vector3(0, 1, 0).applyMatrix4(m);
    };
    b.place(0, 1);
    const [first, rock] = [where(0), where(2)];
    b.place(1.7, 1);
    expect(where(0).distanceTo(first)).toBeGreaterThan(0.1);
    expect(where(2).distanceTo(rock)).toBe(0);
    // The image is as far under the lake as the thing is over it.
    expect(where(1).y - lake).toBeCloseTo(lake - where(0).y, 5);
    expect(where(1).x).toBeCloseTo(where(0).x, 5);
    // A point it carries goes with it.
    const rest = new Vector3(1, lake + 3, -29);
    const out = b.carried(1.7, 1, rest, new Vector3());
    const { roll, pitch, lift } = rocking(1.7, 0, -30, bob, 1);
    expect(out.x).toBeCloseTo(1 - roll * 3, 6);
    expect(out.y).toBeCloseTo(lake + 3 + roll * 1 - pitch * 1 + lift, 6);
    b.dispose();
  });
});
