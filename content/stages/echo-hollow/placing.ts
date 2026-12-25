import { DynamicDrawUsage, Euler, InstancedMesh, Matrix4, Mesh, Quaternion, SkinnedMesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three/webgpu';
import { z, zVec3 } from '@prismfall/sdk';
import type { Cave } from './field';

/** Where the real things of the cave stand, how what floats rocks, and their bodies: the same for points and for solid models. */

/** A place a model stands at. */
export const zPlace = z.object({
  /** World x and z of its foot. */
  at: z.tuple([z.number(), z.number()]),
  /** What it stands on: the rock, the water, or nothing (then `lift` is the height of its foot in the world). */
  on: z.enum(['rock', 'water', 'air']).default('rock'),
  /** How far above that its foot is (negative sinks it in). */
  lift: z.number().default(0),
  /** Degrees it is turned about its upright, then leans forward, then to its side. */
  turn: zVec3.default([0, 0, 0]),
  /** World units its longest side measures, whatever units the file is in. */
  size: z.number().min(0.05).max(400).default(4),
});
export type Place = z.infer<typeof zPlace>;

/** What floats rises, falls and leans: world units, degrees, and seconds for one time. */
export interface Bob {
  readonly height: number;
  readonly lean: number;
  readonly seconds: number;
}

/** The height a place's foot is at. */
export const footOf = (place: Place, cave: Pick<Cave, 'floor' | 'lake'>): number => (place.on === 'air' ? 0 : place.on === 'water' ? cave.lake : cave.floor(place.at[0], place.at[1])) + place.lift;

/** Stands a model at a place: from its file's own space to the world, its foot down and its longest side `size` long. */
export function standing(place: Place, foot: number, low: readonly [number, number, number], high: readonly [number, number, number]): Matrix4 {
  const longest = Math.max(1e-6, high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  const rad = Math.PI / 180;
  const turn = new Quaternion().setFromEuler(new Euler(place.turn[1] * rad, place.turn[0] * rad, place.turn[2] * rad, 'YXZ'));
  const scale = place.size / longest;
  return new Matrix4()
    .compose(new Vector3(place.at[0], foot, place.at[1]), turn, new Vector3(scale, scale, scale))
    .multiply(new Matrix4().makeTranslation(-(low[0] + high[0]) / 2, -low[1], -(low[2] + high[2]) / 2));
}

/** How a floating thing lies at a moment: small turns (radians) and its rise. The shader moves its points by the same numbers. */
export function rocking(time: number, x: number, zz: number, bob: Bob, share: number): { roll: number; pitch: number; lift: number } {
  const w = (Math.PI * 2) / bob.seconds;
  const lean = ((bob.lean * Math.PI) / 180) * share;
  return { roll: lean * Math.sin(w * time + x), pitch: 0.6 * lean * Math.sin(w * 0.77 * time + zz), lift: bob.height * share * Math.sin(w * 1.21 * time + 1) };
}

/** A thing in the cave, and where its lantern hangs. */
export interface Stand {
  readonly place: Place;
  readonly foot: number;
  readonly to: Matrix4;
}

export interface Bodies {
  readonly meshes: readonly InstancedMesh[];
  /** For each copy, images included: which place it stands at, and whether it is the image. */
  readonly stances: readonly { readonly stand: Stand; readonly image: boolean }[];
  /** Puts everything where it is at a moment. */
  place(now: number, lively: number): void;
  /** Where a point of the first thing is at a moment (its lantern), given where it is when nothing moves. */
  carried(now: number, lively: number, rest: Vector3, out: Vector3): Vector3;
  dispose(): void;
}

/** One drawing for each part of a model, whatever the number of its places, their images in the lake included. */
export function bodiesOf(scene: Object3D, stands: readonly Stand[], o: { readonly name: string; readonly mirror: boolean; readonly lake: number; readonly bob: Bob; material(part: Mesh): Material; geometry?(g: BufferGeometry): BufferGeometry }): Bodies {
  scene.updateWorldMatrix(true, true);
  const home = new Matrix4().copy(scene.matrixWorld).invert();
  const parts: Mesh[] = [];
  scene.traverse((part: Object3D) => {
    if (part instanceof Mesh && !(part instanceof SkinnedMesh)) parts.push(part);
  });
  const stances = stands.flatMap((stand) => (o.mirror ? [false, true] : [false]).map((image) => ({ stand, image })));
  const floats = stands.some((s) => s.place.on === 'water');
  const bodies = parts.map((part) => {
    const mesh = new InstancedMesh(o.geometry ? o.geometry(part.geometry as BufferGeometry) : part.geometry, o.material(part), stances.length);
    mesh.name = o.name;
    mesh.frustumCulled = false;
    if (floats) mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    return { mesh, own: new Matrix4().copy(home).multiply(part.matrixWorld) };
  });
  const under = new Matrix4().makeTranslation(0, 2 * o.lake, 0).multiply(new Matrix4().makeScale(1, -1, 1));
  const lie = new Matrix4();
  const now4 = new Matrix4();
  let stood = false;
  return {
    meshes: bodies.map((b) => b.mesh),
    stances,
    place(now, lively) {
      stances.forEach(({ stand, image }, i) => {
        const afloat = stand.place.on === 'water';
        // What stands on rock is put there once.
        if (stood && !afloat) return;
        const [x, zz] = stand.place.at;
        const y = stand.foot;
        const { roll, pitch, lift } = rocking(now, x, zz, o.bob, afloat ? lively : 0);
        // The same small turn about its foot as the points make.
        lie.set(1, -roll, 0, roll * y, roll, 1, -pitch, -roll * x + pitch * zz + lift, 0, pitch, 1, -pitch * y, 0, 0, 0, 1);
        if (image) lie.premultiply(under);
        lie.multiply(stand.to);
        for (const b of bodies) b.mesh.setMatrixAt(i, now4.multiplyMatrices(lie, b.own));
      });
      for (const b of bodies) if (!stood || floats) b.mesh.instanceMatrix.needsUpdate = true;
      stood = true;
    },
    carried(now, lively, rest, out) {
      const { place, foot } = stands[0]!;
      const { roll, pitch, lift } = rocking(now, place.at[0], place.at[1], o.bob, place.on === 'water' ? lively : 0);
      const [rx, ry, rz] = [rest.x - place.at[0], rest.y - foot, rest.z - place.at[1]];
      return out.set(rest.x - roll * ry, rest.y + roll * rx - pitch * rz + lift, rest.z + pitch * ry);
    },
    dispose() {
      // The bodies share the file's own geometry.
      for (const b of bodies) b.mesh.dispose();
    },
  };
}

/** A lantern never burns quite still. */
export const flickering = (now: number): number => 1 + 0.07 * Math.sin(5.1 * now) + 0.05 * Math.sin(8.7 * now + 1);
