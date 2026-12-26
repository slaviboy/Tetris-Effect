import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { cameraPosition, float, mrt, normalize, positionGeometry, positionWorld, uniform, varying, vec3, vec4 } from 'three/tsl';
import { z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, airOf, as, releaseAir, type V2, type V3 } from './air';
import { calmNode, distant, mistLight, mistTop } from './nodes';

export const mistSchema = z.object({
  /** Where the sheet begins and ends, seen from above the viewer's place (units). */
  near: z.number().positive().default(5),
  far: z.number().positive().default(2200),
  /** Rings and spokes of the sheet at High detail. */
  rings: z.number().int().min(20).max(600).default(250),
  spokes: z.number().int().min(20).max(900).default(360),
});
export type MistParams = z.infer<typeof mistSchema>;

/**
 * The sheet the mist is drawn on: rings round the viewer, each a little farther than the last by the
 * same share, so that they stand equally close in the picture. Two thirds of the spokes lie in front,
 * where the picture is; the rest close the circle for whoever looks round in VR.
 */
export function sheet(rings: number, spokes: number, near: number, far: number): { position: Float32Array; index: Uint32Array } {
  const position = new Float32Array((rings + 1) * (spokes + 1) * 3);
  const front = Math.round((spokes * 2) / 3 / 2) * 2;
  const side = (spokes - front) / 2;
  const HALF = 48;
  let o = 0;
  for (let i = 0; i <= rings; i++) {
    const r = near * Math.pow(far / near, i / rings);
    for (let j = 0; j <= spokes; j++) {
      const az = j < side ? -180 + ((180 - HALF) * j) / side : j <= side + front ? -HALF + (2 * HALF * (j - side)) / front : HALF + ((180 - HALF) * (j - side - front)) / side;
      const a = (az * Math.PI) / 180;
      position[o++] = EYE.x + Math.sin(a) * r;
      position[o++] = 0;
      position[o++] = EYE.z - Math.cos(a) * r;
    }
  }
  const index = new Uint32Array(rings * spokes * 6);
  let k = 0;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < spokes; j++) {
      const a = i * (spokes + 1) + j;
      const b = a + spokes + 1;
      index.set([a, a + 1, b, a + 1, b + 1, b], k);
      k += 6;
    }
  }
  return { position, index };
}

/** The sea of mist: one sheet that takes its form from the drifting relief and its light from the hour and the burners. One draw call. */
export const mistLayer: ComponentFactory<MistParams> = {
  type: 'dawnMist',
  version: 1,
  description: 'A sea of mist to the horizon: billows and swells that drift, lit by the sky, the coming sun and the burners above it.',
  schema: mistSchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    const own = { light: uniform(1), presence: uniform(1) };
    const share = { low: 0.45, medium: 0.7, high: 1, ultra: 1.25 }[ctx.quality.detail];
    const shape = sheet(Math.round(p.rings * share), Math.round(p.spokes * share), p.near, p.far);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(shape.position, 3));
    geometry.setIndex(new BufferAttribute(shape.index, 1));

    const material = new MeshBasicNodeMaterial();
    material.name = 'dawn mist';
    material.fog = false;
    const home = as<V3>(positionGeometry);
    const place = as<V2>(home.xz);
    material.positionNode = vec3(home.x, mistTop(air, place, false).y, home.z);
    const flat = as<V2>(varying(place));
    const at = as<V3>(positionWorld);
    const dir = as<V3>(normalize(at.sub(cameraPosition)));
    const top = mistTop(air, flat, true);
    const light = distant(air, mistLight(air, at, dir, top), at);
    const level = as<V3>(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-3))));
    material.userData.ownNight = true;
    material.colorNode = vec4(light.mul(own.light).mul(calmNode(air, level)).mul(own.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(float(0), 0, 0, 1) });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'mist';
    mesh.renderOrder = -6;
    mesh.frustumCulled = false;
    return {
      object: mesh,
      reactive: { light: own.light },
      setPresence(value) {
        own.presence.value = value;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
