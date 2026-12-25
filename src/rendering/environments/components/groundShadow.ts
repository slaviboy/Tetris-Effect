import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { attribute, cameraPosition, float, length, modelPosition, normalize, positionLocal, positionView, smoothstep, uv, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { floatUniform } from './common';

/** What the shadows need to know of the ground: its height anywhere. */
export interface ShadowGround {
  height(x: number, z: number): number;
}

export interface GroundShadows {
  readonly object: Object3D;
  /**
   * Lays shadow `i` under a body that stands at (x, `y` = the ground there, z), turned by `heading`
   * radians and `above` units over that ground; `level` 0..1 is how much of the body is there, and
   * `grow` its size beside the one it was made with.
   */
  place(i: number, x: number, y: number, z: number, heading: number, level: number, above?: number, grow?: number): void;
  /** How much of all of them is there, 0..1: for a crossing from one world into the next. */
  setPresence(value: number): void;
  dispose(): void;
}

/**
 * How a shadow lies on a slope: the normal of the ground under it, from the heights at the ends of
 * a cross as large as the body.
 */
export function groundNormal(ground: ShadowGround, x: number, z: number, reach: number, out: Vector3): Vector3 {
  const r = Math.max(0.05, reach);
  return out.set(ground.height(x - r, z) - ground.height(x + r, z), 2 * r, ground.height(x, z - r) - ground.height(x, z + r)).normalize();
}

/**
 * The light a body takes from the ground it stands on: one soft dark oval each, in one draw call.
 * It follows the slope, is gone where the body is, and pales with the distance as the ground does
 * in its haze. It stands for the sky's light, which comes from everywhere, so it needs no direction.
 * `lift`: by how many units it is brought towards the eye. That moves nothing on the picture, and
 * keeps a land that is coarser than its own heights from standing out of the shadow.
 */
export function createGroundShadows(ground: ShadowGround, bodies: readonly { width: number; length: number }[], options: { strength: number; size: number; haze?: number; lift?: number }): GroundShadows {
  const plane = new PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);
  const levels = new InstancedBufferAttribute(new Float32Array(bodies.length), 1);
  levels.setUsage(DynamicDrawUsage);
  plane.setAttribute('shadowLevel', levels);
  const material = new MeshBasicNodeMaterial();
  material.name = 'ground-shadow';
  const from = length(uv().sub(0.5)).mul(2);
  // Dark under the body and long in fading: two ovals in one, as contact and sky shadow lie.
  const soft = smoothstep(1, 0.1, from).mul(0.6).add(smoothstep(0.62, 0, from).mul(0.4));
  const depth = positionView.z.negate().mul(options.haze ?? 0);
  const presence = floatUniform(1);
  material.colorNode = vec3(0) as unknown as Node<'vec3'>;
  material.opacityNode = soft.mul(attribute<'float'>('shadowLevel', 'float')).mul(float(options.strength)).mul(presence).mul(depth.mul(depth).negate().exp()) as unknown as Node<'float'>;
  if (options.lift) material.positionNode = positionLocal.add(normalize(cameraPosition.sub(modelPosition).sub(positionLocal)).mul(options.lift)) as unknown as Node<'vec3'>;
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -3;
  material.polygonOffsetUnits = -6;
  const mesh = new InstancedMesh(plane, material, bodies.length);
  mesh.name = 'ground-shadows';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Over the land, under everything that is made of dots or stands in the mist.
  mesh.renderOrder = 1;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);

  const at = new Vector3();
  const up = new Vector3(0, 1, 0);
  const wanted = new Vector3();
  /** The slope under each body, and where it was read: it is read again only once the body has moved on. */
  const slopes = bodies.map(() => ({ normal: new Vector3(0, 1, 0), target: new Vector3(0, 1, 0), x: Number.NaN, z: Number.NaN }));
  const tilt = new Quaternion();
  const turn = new Quaternion();
  const scale = new Vector3();
  const matrix = new Matrix4();
  return {
    object: mesh,
    place(i, x, y, z, heading, level, above = 0, grow = 1) {
      const body = bodies[i];
      if (!body) return;
      const reach = (Math.max(body.width, body.length) / 2) * grow;
      // A body in the air (a leap, a bird that sets down) loses its shadow as it rises.
      const near = Math.max(0, 1 - Math.max(0, above) / Math.max(0.1, reach * 1.5));
      const shown = level * near;
      levels.setX(i, shown);
      levels.needsUpdate = true;
      const slope = slopes[i]!;
      const step = Math.hypot(x - slope.x, z - slope.z);
      // One that stands somewhere else altogether has nothing to lean over from.
      const first = !(step < Math.max(4, reach * 8));
      if (first || step > reach * 0.25) {
        slope.target.copy(groundNormal(ground, x, z, reach * 0.6, wanted));
        slope.x = x;
        slope.z = z;
      }
      if (first) slope.normal.copy(slope.target);
      else slope.normal.lerp(slope.target, 0.12).normalize();
      tilt.setFromUnitVectors(up, slope.normal);
      turn.setFromAxisAngle(up, heading);
      at.set(x, y, z).addScaledVector(slope.normal, reach * 0.012 + 0.01);
      const wide = shown > 0 ? options.size * grow : 0;
      scale.set(body.width * wide, 1, body.length * wide);
      mesh.setMatrixAt(i, matrix.compose(at, tilt.multiply(turn), scale));
      mesh.instanceMatrix.needsUpdate = true;
    },
    setPresence(value) {
      presence.value = value;
    },
    dispose() {
      mesh.dispose();
      plane.dispose();
      material.dispose();
    },
  };
}
