import { DoubleSide, FrontSide, MeshBasicNodeMaterial, SRGBColorSpace, type BufferGeometry, type Material, type Mesh, type Node, type Object3D, type Texture } from 'three/webgpu';
import { faceDirection, float, length, mix, modelWorldMatrix, mrt, normalGeometry, normalWorld, normalize, positionGeometry, positionWorld, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bodyDots, noBloom, revealMask } from '@prismfall/sdk';
import { EYE } from './place';
import { f, v3, type F, type V3 } from './air';

/** The level's single models: each has one light of its own, worked out in full where it stands. */

/** What a shader of a model knows of its surface. */
export interface Skin {
  /** Its own picture there (linear). */
  readonly albedo: V3;
  readonly normal: V3;
  readonly at: V3;
}
export interface Shade {
  /** Its light, with the air before it. */
  readonly color: V3;
  /** What of it blooms. */
  readonly bloom?: V3;
}

export interface DressOptions {
  /** Share of its picture from which a leaf is there. */
  readonly cutout?: number;
  readonly twoSided?: boolean;
  /** In dots instead of as a closed surface (the setting "Animals and objects"): so many to a metre of the model, which then needs a `rest` (`restOf`). */
  readonly dots?: number | undefined;
  /** Moves parts of it: gives where a corner is (`w` 1) and which way it faces (`w` 0), in its own space. */
  readonly bend?: (v: V3, w: 0 | 1) => V3;
}

/** A material that shows a model in the level's own light. `presence` fades it in and out with the world. */
export function dressed(mesh: Mesh, presence: F, shade: (s: Skin) => Shade, o: DressOptions = {}): MeshBasicNodeMaterial {
  const source = mesh.material as Material & { map?: Texture | null };
  const m = new MeshBasicNodeMaterial();
  m.name = source.name;
  const map = mesh.geometry.getAttribute('uv') ? source.map : null;
  if (map) map.colorSpace = SRGBColorSpace;
  const picture = map ? (texture(map, uv()) as unknown as Node<'vec4'>) : null;
  m.side = o.twoSided ? DoubleSide : FrontSide;
  let facing = v3(normalWorld);
  if (o.bend) {
    m.positionNode = o.bend(v3(positionGeometry), 1);
    facing = v3(normalize(varying(v3(modelWorldMatrix.mul(vec4(o.bend(v3(normalGeometry), 0), 0)).xyz))));
  }
  const normal = o.twoSided ? v3(facing.mul(faceDirection)) : facing;
  const at = v3(positionWorld);
  const s = shade({ albedo: picture ? v3(picture.rgb) : v3(vec3(1)), normal, at });
  let alpha = f(revealMask(presence, 1400));
  if (o.cutout !== undefined && picture) {
    // A leaf's picture gets smaller and paler with distance: what counts as leaf there is more of it.
    const far = f(length(at.sub(vec3(EYE.x, EYE.y, EYE.z))));
    const share = mix(float(o.cutout), o.cutout * 0.45, smoothstep(25, 90, far));
    alpha = f(alpha.mul(smoothstep(share.sub(1e-3), share, picture.a)));
  }
  if (o.dots !== undefined) alpha = f(alpha.mul(bodyDots(o.dots)));
  m.opacityNode = alpha;
  m.alphaTest = 0.5;
  m.colorNode = vec4(asShown(s.color, 1.08), 1);
  m.fog = false;
  m.userData.ownNight = true;
  if (s.bloom) m.mrtNode = mrt({ emissive: vec4(s.bloom.mul(presence), 1) });
  else noBloom(m);
  return m;
}

/** The meshes of a loaded model, by name (all of them without one). */
export function meshesOf(root: Object3D, name?: RegExp): Mesh[] {
  const out: Mesh[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && (!name || name.test(mesh.name) || name.test(mesh.parent?.name ?? ''))) out.push(mesh);
  });
  return out;
}

/** A mesh's corners as plain numbers in the space of `root` (a model file keeps them packed). */
export function cornersOf(mesh: Mesh, root: Object3D): Float32Array {
  const at = (mesh.geometry as BufferGeometry).getAttribute('position');
  const out = new Float32Array(at.count * 3);
  const to = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld).elements;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    for (let c = 0; c < 3; c++) out[i * 3 + c] = to[c]! * x + to[c + 4]! * y + to[c + 8]! * z + to[c + 12]!;
  }
  return out;
}
