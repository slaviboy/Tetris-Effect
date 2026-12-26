import { DoubleSide, Group, InstancedMesh, MeshBasicNodeMaterial, Matrix4, type BufferGeometry, type Mesh, type Object3D } from 'three/webgpu';
import { dot, positionWorld, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { FLAME, TORCH, calm, cityOf, f, inAir, releaseCity, seenAt, signalAt, tick, v3, v4 } from './air';
import { shapeOf } from './city';
import { sunOf } from './galley';
import { ARCHES, METRE, archAt, inWorld } from './place';
import { picture } from './pictures';
import tops from './textures/arches.json';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light it keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.45),
});
type Params = z.infer<typeof schema>;

const RAD = Math.PI / 180;
/** Where the feet of its model are, in metres: `build-city.ts` leaves them where they were. */
const FEET = 5.98 * ARCHES.size;

/** The aqueduct behind the city: two great rows of arches that run away to the right, and the smaller ones that carried the water. */
export const aqueductLayer: ComponentFactory<Params> = {
  type: 'romeAqueduct',
  version: 1,
  description: 'An aqueduct behind the city. At a QUAD signal fires are lit along it, one after the other, from the left to the right.',
  schema,
  async create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const [gltf, map, a, b] = await Promise.all([ctx.assets.loadGLTF('models/arches.glb'), picture(ctx, 'arches', { color: true, fine: 8 }), picture(ctx, 'arches-a', { fine: 4 }), picture(ctx, 'arches-b', { fine: 4 })]);
    let shape: BufferGeometry | undefined;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o: Object3D) => {
      if ((o as Mesh).isMesh) shape ??= shapeOf(o as Mesh);
    });
    if (!shape) throw new Error('models/arches.glb is empty: node scripts/build-city.ts arches');

    const c = g.light.color;
    const seen = seenAt(v3(positionWorld));
    const material = new MeshBasicNodeMaterial();
    const albedo = v3(v4(texture(map, uv())).rgb);
    const rest = v3(v4(texture(b, uv())).rgb.pow(2));
    // How far along it a point lies (metres): the signal fires are lit one after the other.
    const way = f(dot(vec2(seen.at.x.sub(ARCHES.x), seen.at.z.sub(ARCHES.z)), vec2(Math.cos(ARCHES.turn * RAD), -Math.sin(ARCHES.turn * RAD))));
    const fires = f(rest.z.mul(tops.fires).mul(TORCH).mul(signalAt(g, way)));
    const lit = v3(c.sun.mul(sunOf(g, a)).add(c.sky.mul(rest.x)).add(c.bounce.mul(rest.x.mul(0.8))).add(c.moon.mul(rest.y)).add(vec3(...FLAME).mul(fires)));
    const color = inAir(g, v3(albedo.mul(lit)), seen, 0.75);
    material.colorNode = vec4(asShown(v3(color.mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), 1);
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);

    const mesh = new InstancedMesh(shape, material, ARCHES.many);
    const place = new Matrix4();
    for (let i = 0; i < ARCHES.many; i++) {
      const [x, z0] = archAt(i);
      place.makeRotationY(ARCHES.turn * RAD).setPosition(x, ARCHES.foot + FEET, z0);
      mesh.setMatrixAt(i, place);
    }
    mesh.frustumCulled = false;
    mesh.name = 'aqueduct';
    const root = new Group();
    root.name = 'aqueduct';
    root.position.set(...inWorld(0, 0, 0));
    root.scale.setScalar(METRE);
    root.add(mesh);

    return {
      object: root,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        root.visible = v > 1e-3;
      },
      dispose() {
        shape?.dispose();
        mesh.dispose();
        for (const t of [map, a, b]) t.dispose();
        material.dispose();
        ctx.assets.release('models/arches.glb');
        releaseCity(ctx);
      },
    };
  },
};
