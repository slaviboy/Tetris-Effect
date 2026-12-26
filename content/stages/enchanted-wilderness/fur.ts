import { BufferAttribute, BufferGeometry, Vector3, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { attribute, float, mix, normalLocal, normalize, positionLocal, smoothstep, varying, vec3 } from 'three/tsl';
import { bakedNoise, restOf } from '@prismfall/sdk';
import { f, v3, type F, type V3 } from './air';

/**
 * Fur. A coat is the skin of an animal many times over itself: every layer lies a little further out,
 * and of every layer only the hairs are left that reach so far. Against the light such a body has a
 * soft bright edge, as a deer has it at the rim of a wood, and none looks like plastic any more.
 */

/** Where hair is long and which way it lies, by the place on an animal that stands (metres: x across, y up, z the way it looks). */
export interface Coat {
  readonly long: (q: V3) => F;
  readonly comb: (q: V3) => V3;
  /** Tufts to a metre. */
  readonly fine: number;
}

/** A deer's: short on legs and face, thick on the body; a stag has his mane as well. */
export const deerCoat = (mane: boolean): Coat => ({
  fine: 66,
  long(q) {
    const legs = f(smoothstep(0.98, 0.72, q.y));
    const face = f(smoothstep(0.9, 1.02, q.z).mul(smoothstep(1.3, 1.42, q.y)));
    const neck = f(smoothstep(0.3, 0.52, q.z).mul(smoothstep(1.04, 0.92, q.z.sub(smoothstep(1.45, 1.6, q.y).mul(0.1)))).mul(smoothstep(0.8, 0.95, q.y)));
    // Longest under the throat.
    const throat = f(smoothstep(0.2, -0.12, q.y.sub(q.z.mul(0.95).add(0.62))));
    const body = f(float(0.02).add(neck.mul(mane ? float(0.03).add(throat.mul(0.046)) : float(0.006))).add(smoothstep(-0.72, -0.9, q.z).mul(0.012)));
    return f(mix(mix(body, 0.006, legs), 0.0055, face));
  },
  comb(q) {
    const neck = f(smoothstep(0.35, 0.6, q.z));
    const legs = f(smoothstep(0.95, 0.75, q.y));
    return v3(mix(vec3(0, -0.45, -0.9), vec3(0, -1, -0.25), neck.max(legs)));
  },
});

/** A bear's: long and shaggy all over. */
export const bearCoat: Coat = {
  fine: 44,
  long(q) {
    const face = f(smoothstep(0.98, 1.2, q.z));
    const paws = f(smoothstep(0.4, 0.1, q.y));
    return f(mix(mix(float(0.05), 0.012, paws), 0.01, face));
  },
  comb: (q) => v3(mix(vec3(0, -0.6, -0.8), vec3(0, -1, 0), smoothstep(0.9, 0.5, q.y))),
};

/** The skin of a mesh `layers` times: `layer` says which one (0 the skin itself .. 1 the tips of the hairs), `rest` where a corner is while the animal stands. */
export function layered(mesh: Mesh, root: Object3D, layers: number): BufferGeometry {
  const from = mesh.geometry;
  const rest = restOf(mesh, root);
  const n = from.getAttribute('position').count;
  // Its corners are split where its picture is cut: the hair must not part there.
  const same = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(rest[i * 3]! * 4000)},${Math.round(rest[i * 3 + 1]! * 4000)},${Math.round(rest[i * 3 + 2]! * 4000)}`;
    const all = same.get(key);
    if (all) all.push(i);
    else same.set(key, [i]);
  }
  const normal = new Float32Array(n * 3);
  const own = from.getAttribute('normal');
  const v = new Vector3();
  const sum = new Vector3();
  for (const all of same.values()) {
    sum.set(0, 0, 0);
    for (const i of all) sum.add(v.fromBufferAttribute(own as BufferAttribute, i));
    sum.normalize();
    for (const i of all) sum.toArray(normal, i * 3);
  }
  const out = new BufferGeometry();
  const put = (name: string, size: number, read: (i: number, c: number) => number, whole = false): void => {
    const array = whole ? new Uint16Array(n * layers * size) : new Float32Array(n * layers * size);
    for (let l = 0; l < layers; l++) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) array[(l * n + i) * size + c] = read(i, c);
    out.setAttribute(name, new BufferAttribute(array, size));
  };
  const plain = (name: string, size: number, whole = false): void => {
    const a = from.getAttribute(name);
    put(name, size, (i, c) => a.getComponent(i, c), whole);
  };
  plain('position', 3);
  put('normal', 3, (i, c) => normal[i * 3 + c]!);
  plain('uv', 2);
  put('rest', 3, (i, c) => rest[i * 3 + c]!);
  if ((mesh as SkinnedMesh).isSkinnedMesh) {
    plain('skinIndex', 4, true);
    plain('skinWeight', 4);
  }
  const layer = new Float32Array(n * layers);
  for (let l = 0; l < layers; l++) layer.fill(layers > 1 ? l / (layers - 1) : 0, l * n, (l + 1) * n);
  out.setAttribute('layer', new BufferAttribute(layer, 1));
  const index = from.index!;
  const all = new Uint32Array(index.count * layers);
  for (let l = 0; l < layers; l++) for (let i = 0; i < index.count; i++) all[l * index.count + i] = index.getX(i) + l * n;
  out.setIndex(new BufferAttribute(all, 1));
  return out;
}

export interface Hair {
  /** Where a corner goes, in the mesh's own units. */
  readonly position: V3;
  /** How much of a point is hair, 0..1. */
  readonly there: F;
  /** 0 the skin .. 1 the tips. */
  readonly out: F;
  /** Where it is on the animal at rest. */
  readonly rest: V3;
  /** Darker and lighter tufts, about 1. */
  readonly shade: F;
}

/** The coat's part of a material; `unit`: how many of the mesh's own units are a metre. */
export function hairOf(coat: Coat, unit: number): Hair {
  const rest = v3(attribute<'vec3'>('rest', 'vec3'));
  const layer = f(attribute<'float'>('layer', 'float'));
  const long = f(coat.long(rest));
  // The skeleton hands its own scale on to the way out: only its direction counts.
  const position = v3(positionLocal.add(normalize(normalLocal).mul(long.mul(layer).mul(unit))));
  const q = v3(varying(rest));
  const h = f(varying(layer));
  // Hair lies along the body: the tips sit further back than their roots.
  const lies = v3(q.sub(coat.comb(q).mul(h.mul(f(varying(long)).mul(1.5)))));
  const tufts = f(bakedNoise(v3(lies.mul(vec3(coat.fine, coat.fine * 0.6, coat.fine * 0.6)))));
  const strands = f(bakedNoise(v3(lies.mul(vec3(coat.fine * 2.4, coat.fine * 1.3, coat.fine * 1.3)).add(5))));
  const dense = f(tufts.mul(1.05).add(strands.mul(0.7)).add(0.56));
  const there = f(mix(smoothstep(-0.07, 0.07, dense.sub(h.mul(0.92).add(0.02))), 1, smoothstep(0.02, 0.01, h)));
  return { position, there, out: h, rest: q, shade: f(tufts.mul(0.55).add(strands.mul(0.4)).add(1)) };
}
