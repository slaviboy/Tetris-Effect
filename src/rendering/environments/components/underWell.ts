import { BufferAttribute, BufferGeometry, type Mesh, type NodeMaterial } from 'three/webgpu';
import { cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, positionLocal, vec4 } from 'three/tsl';

/**
 * What lies before the well: so many degrees to either side of straight ahead, seen from the viewer,
 * and as far back as the pane behind the blocks. There is room in it for the widest well.
 */
export const BEFORE_WELL = { side: 16, back: -1.5 } as const;

type Eye = readonly [x: number, y: number, z: number];

/** The triangles of a piece of ground, as corners three by three: those that reach before the well, the farthest first, and all the others. */
export function partBeforeWell(shape: BufferGeometry, eye: Eye): { readonly before: readonly number[]; readonly rest: readonly number[] } {
  const at = shape.getAttribute('position');
  const index = shape.getIndex();
  const wide = Math.tan((BEFORE_WELL.side * Math.PI) / 180);
  const rest: number[] = [];
  const before: { readonly far: number; readonly corners: readonly [number, number, number] }[] = [];
  for (let k = 0; k < (index ?? at).count; k += 3) {
    const [a, b, c] = index ? [index.getX(k), index.getX(k + 1), index.getX(k + 2)] : [k, k + 1, k + 2];
    const inside = [a, b, c].some((i) => at.getZ(i) > BEFORE_WELL.back && Math.abs(at.getX(i) - eye[0]) < (eye[2] - at.getZ(i)) * wide);
    if (!inside) rest.push(a, b, c);
    else before.push({ far: [a, b, c].reduce((sum, i) => sum + Math.hypot(at.getX(i) - eye[0], at.getZ(i) - eye[2]), 0), corners: [a, b, c] });
  }
  before.sort((p, q) => q.far - p.far);
  return { before: before.flatMap((t) => t.corners), rest };
}

/**
 * Ground that lies higher than the floor of the well would hide its lowest rows. With this, what lies
 * before the well hides nothing: it is drawn as if it were as far away as the sky, so that blocks and
 * frame are seen whole, and looks as it did. For a mesh in the world's own units that stands unmoved;
 * nothing else of the level should stand in that place. Ground below it must not write depth.
 * Dispose of what it returns together with the mesh.
 */
export function underWell(mesh: Mesh<BufferGeometry, NodeMaterial>, eye: Eye): { dispose(): void } {
  const { geometry, material } = mesh;
  const { before, rest } = partBeforeWell(geometry, eye);
  const shape = new BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) shape.setAttribute(name, geometry.getAttribute(name));
  shape.setIndex(new BufferAttribute(Uint32Array.from([...rest, ...before]), 1));
  shape.addGroup(0, rest.length, 0);
  shape.addGroup(rest.length, before.length, 1);

  const behind = material.clone();
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(positionLocal, 1))));
  behind.vertexNode = vec4(clip.xy, clip.w.mul(0.99999), clip.w);
  behind.depthWrite = false;
  // After the blocks, which are solid: only what they leave free is filled.
  behind.transparent = true;

  mesh.geometry = shape;
  (mesh as Mesh).material = [material, behind];
  return {
    dispose() {
      shape.dispose();
      behind.dispose();
    },
  };
}
