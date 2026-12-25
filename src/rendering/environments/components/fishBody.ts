import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Matrix3, Mesh, Vector3, type Material, type Node, type Object3D, type Texture } from 'three/webgpu';
import { attribute, cos, cross, dot, float, fract, fwidth, max, normalGeometry, normalize, positionGeometry, select, sin, texture, uv, vec3 } from 'three/tsl';

/**
 * Real fish for a shoal (SDK 1.11): the light bodies that `scripts/fish-model.ts` makes from the scan
 * of a fish, and the way they swim. A shoal's own component says where each fish is and which way it
 * goes; `poseFish` puts the body there and lets the wave run down it.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const cast = <T>(node: unknown): T => node as T;

export type FishLevel = 'near' | 'middle' | 'far';

/**
 * One fish of unit length facing -z, its back up. Attribute `fish` = (along 0 snout .. 1 tail tip,
 * part, height, 0): part 0 body, 1 the sheet of its fins; height -1 belly .. 1 back on the body.
 */
export interface FishBody {
  readonly geometry: BufferGeometry;
  readonly map: Texture | null;
}

/** Takes one size of the fish out of its file. */
export function fishBody(root: Object3D, level: FishLevel = 'middle'): FishBody {
  root.updateWorldMatrix(true, true);
  let found: Mesh | null = null;
  root.traverse((o) => {
    if (o instanceof Mesh && (o.name === level || o.parent?.name === level)) found ??= o as Mesh;
  });
  if (!found) throw new Error(`no fish body named ${level}: make it with scripts/fish-model.ts`);
  const mesh = found as Mesh;
  const from = mesh.geometry;
  const [at, face, tex, own] = [from.getAttribute('position'), from.getAttribute('normal'), from.getAttribute('uv'), from.getAttribute('_fish')];
  const n = at.count;
  const [position, normal, uvs, fish] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2), new Float32Array(n * 4)];
  const turn = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).toArray(position, i * 3);
    v.fromBufferAttribute(face, i).applyMatrix3(turn).normalize().toArray(normal, i * 3);
    uvs.set([tex.getX(i), tex.getY(i)], i * 2);
    fish.set([own.getX(i), Math.round(own.getY(i)), own.getZ(i), 0], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('fish', new BufferAttribute(fish, 4));
  const list = from.getIndex();
  geometry.setIndex(Array.from({ length: list ? list.count : n }, (_, i) => (list ? list.getX(i) : i)));
  return { geometry, map: (mesh.material as Material & { map?: Texture | null }).map ?? null };
}

/** The same body many times over, each with its own numbers. */
export function shoalOf(body: FishBody, count: number, own: Readonly<Record<string, { readonly data: Float32Array; readonly size: number }>>): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(body.geometry.attributes)) geometry.setAttribute(name, a);
  geometry.setIndex(body.geometry.getIndex());
  for (const [name, a] of Object.entries(own)) geometry.setAttribute(name, new InstancedBufferAttribute(a.data, a.size));
  geometry.instanceCount = count;
  return geometry;
}

/**
 * The wave that runs down a swimming fish at a place `along` its body: how far that place is moved
 * aside and how much the body slants there. Hardly anything at the head, most at the tail (`swing`,
 * in body lengths); the fin of the tail trails behind.
 */
export function swimWave(along: F, tail: F, beat: F, swing = 0.075): { sway: F; slope: F } {
  const k = Math.PI * 2 * 0.95;
  const wave = along.mul(k).sub(beat);
  const amp = along.mul(along).mul(swing * 0.9).add(swing * 0.12);
  const flex = tail.mul(along.sub(0.84).max(0).mul(0.6));
  return { sway: cast<F>(amp.mul(sin(wave)).add(flex.mul(cos(wave)))), slope: cast<F>(along.mul(swing * 1.8).mul(sin(wave)).add(amp.mul(k).mul(cos(wave)))) };
}

export interface FishPose {
  /** Where its middle is, and the way it swims (one unit long). */
  readonly at: V3;
  readonly ahead: V3;
  /** Its back turns this way; it must not be the way it swims. */
  readonly up?: V3;
  readonly length: F;
  /** Its tail beat, in radians running on. */
  readonly beat: F;
  readonly swing?: number;
}

/** Where a corner of the fish is and the way its skin faces there, for the vertex shader. */
export function poseFish(pose: FishPose): { position: V3; normal: V3 } {
  const own = cast<V4>(attribute('fish', 'vec4'));
  const right = cast<V3>(normalize(cross(pose.ahead, pose.up ?? vec3(0, 1, 0))));
  const up = cast<V3>(cross(right, pose.ahead));
  const { sway, slope } = swimWave(cast<F>(own.x), cast<F>(own.y), pose.beat, pose.swing);
  const [g, n] = [positionGeometry, normalGeometry];
  const out = (x: F, y: F, back: F): V3 => cast<V3>(right.mul(x).add(up.mul(y)).sub(pose.ahead.mul(back)));
  return {
    position: cast<V3>(pose.at.add(out(cast<F>(g.x.add(sway)), cast<F>(g.y), cast<F>(g.z)).mul(pose.length))),
    normal: cast<V3>(normalize(out(cast<F>(n.x), cast<F>(n.y), cast<F>(n.z.sub(slope.mul(n.x)))))),
  };
}

/** The fish's own picture at a pixel, and whether there is any fish: only the sheet of its fins is cut out by it. */
export function fishPicture(map: Texture | null): { color: V3; there: F } {
  if (!map) return { color: cast<V3>(vec3(0.5, 0.5, 0.5)), there: cast<F>(float(1)) };
  const picture = cast<V4>(texture(map, uv()));
  const own = cast<V4>(attribute('fish', 'vec4'));
  return { color: cast<V3>(picture.rgb), there: cast<F>(select(own.y.lessThan(0.5), float(1), picture.a)) };
}

/**
 * Light organs along the belly of a deep-sea fish: two rows of points, `count` to a body length,
 * the lower one close to the keel (0..1, more where the rows are thinner than a pixel and would
 * flicker: there each point is spread over that pixel).
 */
export function lightOrgans(count = 10, size = 0.013): F {
  const own = cast<V4>(attribute('fish', 'vec4'));
  const [along, height] = [cast<F>(own.x), cast<F>(own.z)];
  const pixel = max(fwidth(along), 1e-5);
  const spread = max(pixel.mul(0.75), size);
  const row = (at: number, shift: number, from: number, to: number): F => {
    const nearest = fract(along.mul(count).add(shift)).sub(0.5).div(count);
    // A flank is about a tenth of a body length high on either side of its middle.
    const off = cast<V2>(vec3(nearest, height.sub(at).mul(0.1), 0).div(spread));
    const point = dot(vec3(off.x, off.y, 0), vec3(off.x, off.y, 0)).negate().exp();
    return cast<F>(point.mul(along.greaterThan(from).select(float(1), float(0))).mul(along.lessThan(to).select(float(1), float(0))));
  };
  const both = row(-0.78, 0, 0.14, 0.8).add(row(-0.3, 0.5, 0.2, 0.7).mul(0.45));
  return cast<F>(both.mul(float(size).div(spread)).mul(select(own.y.lessThan(0.5), float(1), float(0))));
}
