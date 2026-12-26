import { Group, Matrix4, Vector3, type Mesh, type MeshBasicNodeMaterial } from 'three/webgpu';
import { cameraPosition, dot, float, max, mix, normalize, smoothstep, vec3 } from 'three/tsl';
import { bakedNoise, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { f, forgeOf, inHall, inSmoke, lit, releaseForge, stepsOf, tick, v3, type F, type V3 } from './air';
import { FILE, dressed, partOf, type DressOptions, type Shade, type Skin } from './models';
import { IRON_AT } from './place';

const schema = z.object({
  exposure: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

/** How sharply and how much each machine mirrors the fires: the ram is polished by its work, the furnace is rust and brick. */
const METAL: Readonly<Record<string, readonly [gloss: number, mirror: number]>> = {
  'hammer-frame': [26, 0.1],
  'hammer-ram': [44, 0.2],
  'furnace-body': [18, 0.045],
  'cart-body': [26, 0.09],
};

/** The top of the anvil (metres over the floor). */
const ANVIL = 0.38;
/** Another lump like the one on the cart lies on the anvil, flattened by the hammer: what moves the one to the other. */
function onAnvil(lump: Mesh): Matrix4 {
  lump.geometry.computeBoundingBox();
  const box = lump.geometry.boundingBox!.clone().applyMatrix4(lump.matrixWorld);
  const middle = box.getCenter(new Vector3());
  const flat = 0.3;
  return new Matrix4()
    .makeTranslation(IRON_AT[0], ANVIL + (middle.y - box.min.y) * flat, IRON_AT[2])
    .multiply(new Matrix4().makeRotationY(0.55))
    .multiply(new Matrix4().makeScale(0.62, flat, 0.5))
    .multiply(new Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
}

/** The light of hot iron at a point of it: `heat` 0 dark red .. 1 orange, more than that yellow and white. Brighter, and the picture's tone curve would make it pink. */
export function hot(heat: F): V3 {
  const low = v3(mix(vec3(0.42, 0.006, 0.0008), vec3(1, 0.075, 0.004), smoothstep(0, 0.5, heat)));
  const high = v3(mix(vec3(1, 0.25, 0.018), vec3(1, 0.72, 0.3), smoothstep(0.9, 1.45, heat)));
  return v3(mix(low, high, smoothstep(0.45, 0.95, heat)).mul(heat.max(0).pow(1.6).mul(1.22).add(0.02)));
}

/** The machines of a Swedish forge, scanned in the museum of Skebobruk: the steam hammer, a long furnace, and the cart that brings the iron. */
export const machinesLayer: ComponentFactory<Params> = {
  type: 'forgeMachines',
  version: 1,
  description: 'The steam hammer that strikes on the beat, the furnace and the cart with the glowing iron: scanned from real ones.',
  schema,
  async create(ctx, p) {
    const g = forgeOf(ctx);
    const brightness = floatUniform(p.exposure);
    /** How much the iron on the anvil lights up at a blow. */
    const iron = floatUniform(1);
    const presence = floatUniform(1);
    const group = new Group();
    group.name = 'machines';
    const [gltf, map] = await Promise.all([ctx.assets.loadGLTF(FILE), g.shadow]);
    const steps = stepsOf(ctx.quality.detail);
    const dots = ctx.quality.objects === 'solid' ? undefined : 34;
    const meshes: (Mesh & { material: MeshBasicNodeMaterial })[] = [];
    const add = (name: string, shade: (s: Skin, full: readonly number[]) => Shade, o: DressOptions = {}): void => {
      const part = partOf(gltf.scene as never, name);
      const mesh = dressed(part, f(presence), (s) => shade(s, part.full), { dots, ...o });
      group.add(mesh);
      meshes.push(mesh);
    };
    for (const [name, [gloss, mirror]] of Object.entries(METAL)) {
      add(
        name,
        (s, full) => {
          const light = lit(g, map, { albedo: s.albedo, at: s.at, flat: s.flat, ...(s.fine ? { fine: s.fine } : {}), full, gloss, mirror });
          return { color: inSmoke(g, map, v3(light.mul(brightness)), s.at, steps) };
        },
        name === 'hammer-ram' ? { lift: g.ram } : {},
      );
    }
    // Iron as it comes from the hearth: slag for a skin, and white-hot where it has cracked.
    const glowing = (heat: F, fresh: F): ((s: Skin) => Shade) => (s) => {
      const grey = f(dot(s.albedo, vec3(0.3, 0.6, 0.1)));
      const skin = f(bakedNoise(v3(s.at.mul(4.3))).mul(0.62).add(bakedNoise(v3(s.at.mul(11).add(3))).mul(0.4)).add(smoothstep(0.075, 0.004, grey).mul(0.34)));
      const crust = f(smoothstep(0.02, 0.5, skin).mul(0.52));
      const back = v3(normalize(inHall(v3(cameraPosition)).sub(s.at)));
      const facing = f(max(dot(s.fine ?? s.flat, back), 0).mul(0.3).add(0.7));
      const light = v3(hot(f(heat.sub(crust.mul(float(1).sub(fresh.mul(0.7)))))).mul(facing).mul(brightness));
      return { color: inSmoke(g, map, light, s.at, steps), bloom: v3(light.mul(0.4)) };
    };
    add('cart-lump', glowing(f(g.lumpHeat.add(0.32)), f(float(0))));
    add('cart-lump', glowing(f(g.heat.add(0.26)), f(smoothstep(0.6, 1.1, g.heat))), { moved: onAnvil(partOf(gltf.scene as never, 'cart-lump').source) });
    return {
      object: group,
      reactive: { brightness, iron },
      update(frame) {
        g.ironGain = iron.value;
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        for (const m of meshes) m.material.dispose();
        ctx.assets.release(FILE);
        releaseForge(ctx);
      },
    };
  },
};
