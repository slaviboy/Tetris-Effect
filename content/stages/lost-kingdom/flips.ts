import { AnimationMixer, BufferAttribute, Color, DataTexture, DataUtils, HalfFloatType, InstancedBufferGeometry, Matrix4, NearestFilter, RGBAFormat, Vector3, type AnimationClip, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/**
 * A clip of a small animal as pictures: where every corner of its model is at every moment, and which way it looks there. The
 * graphics card takes each animal's own moment out of them. So a whole flock is one drawing, and the pool can mirror it without
 * anybody working out its wings a second time.
 */

/** Corners in one line of the pictures. */
export const ACROSS = 1024;

/** What of an animal is of one stuff. */
export interface Part {
  readonly name: string;
  /** Corners (`corner` counts them, `rest` says where they are at the clip's beginning), drawn as often as the flock is large. */
  readonly shape: InstancedBufferGeometry;
  /** Lines of the pictures one moment takes. */
  readonly lines: number;
  readonly places: DataTexture;
  readonly slopes: DataTexture;
  readonly map: Texture | null;
  readonly color: Color;
  /** Whether its picture cuts it out: feathers on a card. */
  readonly cut: boolean;
}
export interface Flips {
  readonly parts: readonly Part[];
  readonly moments: number;
  /** How long the clip is (seconds). */
  readonly seconds: number;
  dispose(): void;
}

/** From a model's own space to metres of the animal: its nose along z, its back up; `yaw` turns it there (degrees), `metre` says how long one of its units is, `middle` which of its points becomes nothing. */
export function carried(yaw: number, metre: number, middle: readonly [number, number, number] = [0, 0, 0]): Matrix4 {
  return new Matrix4().makeRotationY((yaw * Math.PI) / 180).scale(new Vector3(metre, metre, metre)).multiply(new Matrix4().makeTranslation(-middle[0], -middle[1], -middle[2]));
}

/** `moments`: into how many the clip is cut; it goes round. `many`: animals in the flock. `keep`: which of its meshes are wanted. */
export function flipsOf(source: Object3D, clip: AnimationClip, o: { readonly moments: number; readonly many: number; readonly to: Matrix4; readonly keep?: (mesh: Mesh) => boolean }): Flips {
  const root = cloneSkinned(source) as Object3D;
  root.position.set(0, 0, 0);
  const mixer = new AnimationMixer(root);
  mixer.clipAction(clip).play();
  const kinds = new Map<Material, Mesh[]>();
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh || (o.keep && !o.keep(mesh))) return;
    const stuff = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    kinds.set(stuff, [...(kinds.get(stuff) ?? []), mesh]);
  });

  const works = [...kinds].map(([stuff, meshes]) => {
    const n = meshes.reduce((a, m) => a + m.geometry.getAttribute('position').count, 0);
    const lines = Math.ceil(n / ACROSS);
    const spots = new Float32Array(n * 2);
    const index: number[] = [];
    // Corners that lie on each other share the way they look, or every seam of the picture would show.
    const [together, seen] = [new Uint32Array(n), new Map<string, number>()];
    let first = 0;
    for (const [m, mesh] of meshes.entries()) {
      const [at, uv, order] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('uv'), mesh.geometry.getIndex()];
      for (let i = 0; i < at.count; i++) {
        if (uv) spots.set([uv.getX(i), uv.getY(i)], (first + i) * 2);
        const key = `${m}/${at.getX(i).toFixed(5)}/${at.getY(i).toFixed(5)}/${at.getZ(i).toFixed(5)}`;
        if (!seen.has(key)) seen.set(key, first + i);
        together[first + i] = seen.get(key)!;
      }
      for (let i = 0; i < (order ? order.count : at.count); i++) index.push(first + (order ? order.getX(i) : i));
      first += at.count;
    }
    const size = ACROSS * lines * o.moments * 4;
    return { stuff: stuff as MeshStandardMaterial, meshes, n, lines, spots, index, together, places: new Uint16Array(size), slopes: new Uint16Array(size), rest: new Float32Array(n * 3) };
  });

  const [v, a, b, c] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const whole = new Matrix4();
  const half = DataUtils.toHalfFloat;
  for (let m = 0; m < o.moments; m++) {
    mixer.setTime((clip.duration * m) / o.moments);
    root.updateMatrixWorld(true);
    for (const w of works) {
      const at = m ? new Float32Array(w.n * 3) : w.rest;
      let first = 0;
      for (const mesh of w.meshes) {
        whole.multiplyMatrices(o.to, mesh.matrixWorld);
        const { count } = mesh.geometry.getAttribute('position');
        for (let i = 0; i < count; i++) mesh.getVertexPosition(i, v).applyMatrix4(whole).toArray(at, (first + i) * 3);
        first += count;
      }
      const slope = new Float32Array(w.n * 3);
      for (let t = 0; t < w.index.length; t += 3) {
        const [i, j, k] = [w.index[t]!, w.index[t + 1]!, w.index[t + 2]!];
        a.fromArray(at, i * 3);
        b.fromArray(at, j * 3).sub(a);
        c.fromArray(at, k * 3).sub(a);
        b.cross(c);
        for (const e of [i, j, k]) {
          const to = w.together[e]! * 3;
          [slope[to], slope[to + 1], slope[to + 2]] = [slope[to]! + b.x, slope[to + 1]! + b.y, slope[to + 2]! + b.z];
        }
      }
      const from = ACROSS * w.lines * m * 4;
      for (let i = 0; i < w.n; i++) {
        a.fromArray(slope, w.together[i]! * 3).normalize();
        for (let e = 0; e < 3; e++) {
          w.places[from + i * 4 + e] = half(at[i * 3 + e]!);
          w.slopes[from + i * 4 + e] = half(a.getComponent(e));
        }
      }
    }
  }
  mixer.stopAllAction();

  const parts = works.map((w): Part => {
    const sheet = (data: Uint16Array, name: string): DataTexture => {
      const map = new DataTexture(data as Uint16Array<ArrayBuffer>, ACROSS, w.lines * o.moments, RGBAFormat, HalfFloatType);
      map.name = `${name} of ${w.stuff.name}`;
      map.minFilter = map.magFilter = NearestFilter;
      map.needsUpdate = true;
      return map;
    };
    const shape = new InstancedBufferGeometry();
    shape.setAttribute('position', new BufferAttribute(w.rest, 3));
    shape.setAttribute('uv', new BufferAttribute(w.spots, 2));
    shape.setAttribute('corner', new BufferAttribute(Float32Array.from({ length: w.n }, (_, i) => i), 1));
    shape.setIndex(w.index);
    shape.computeVertexNormals();
    shape.setAttribute('rest', new BufferAttribute(w.rest, 3));
    shape.instanceCount = o.many;
    return {
      name: w.stuff.name,
      shape,
      lines: w.lines,
      places: sheet(w.places, 'places'),
      slopes: sheet(w.slopes, 'slopes'),
      map: w.stuff.map ?? null,
      color: w.stuff.color ? w.stuff.color.clone() : new Color(1, 1, 1),
      cut: w.stuff.transparent === true || (w.stuff.alphaTest ?? 0) > 0,
    };
  });
  return {
    parts,
    moments: o.moments,
    seconds: clip.duration,
    dispose() {
      for (const part of parts) {
        part.shape.dispose();
        part.places.dispose();
        part.slopes.dispose();
      }
    },
  };
}
