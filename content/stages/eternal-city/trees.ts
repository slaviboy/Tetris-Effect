import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, Vector3, type Object3D } from 'three/webgpu';
import { abs, attribute, dot, fwidth, max, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uv, varying, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { CASTERS, FLAME, TORCH, calm, cityOf, f, flicker, inAir, releaseCity, seenAt, tick, v3, v4, type F, type V3 } from './air';
import { shapeOf } from './city';
import { FIRES, METRE, MOON, TREES, inWorld, towardsSky, type Planted } from './place';
import { picture } from './pictures';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of their light the trees keep straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const RAD = Math.PI / 180;

/**
 * All trees as one shape, in the place's own metres. Each corner knows how freely it lies (`open`: a + b · way is
 * the light that gets through to it from a side), and in `life` how far over the foot it is, a number of the
 * tree's own, and how much light of the great baskets of fire falls on it.
 */
export function planted(kinds: ReadonlyMap<string, BufferGeometry>, trees: readonly Planted[]): BufferGeometry {
  const sum = (count: (g: BufferGeometry) => number): number => trees.reduce((s, t) => s + count(kinds.get(t.kind)!), 0);
  const corners = sum((g) => g.getAttribute('position').count);
  const [position, normal, places, open, life] = [new Float32Array(corners * 3), new Float32Array(corners * 3), new Float32Array(corners * 2), new Float32Array(corners * 4), new Float32Array(corners * 3)];
  const index = new Uint32Array(sum((g) => g.getIndex()!.count));
  const [v, n, b, toFire] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const up = new Vector3(0, 1, 0);
  const lamps = FIRES.filter((o) => o.kind === 'altars');
  let [at, face] = [0, 0];
  trees.forEach((tree, k) => {
    const g = kinds.get(tree.kind)!;
    const [p, m, u, o, i] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv'), g.getAttribute('_open'), g.getIndex()!];
    for (let c = 0; c < p.count; c++) {
      v.fromBufferAttribute(p, c).multiplyScalar(tree.size);
      const over = v.y;
      v.applyAxisAngle(up, tree.turn * RAD).add(toFire.set(...tree.at));
      n.fromBufferAttribute(m, c).normalize().applyAxisAngle(up, tree.turn * RAD);
      b.set(o.getY(c), o.getZ(c), o.getW(c)).multiplyScalar(4).applyAxisAngle(up, tree.turn * RAD);
      const a = o.getX(c) * 4;
      let fire = 0;
      for (const lamp of lamps) {
        toFire.set(...lamp.at).sub(v);
        toFire.y += lamp.tall * 0.5;
        const far = toFire.length();
        if (far < 26) fire += (lamp.power * Math.min(1, Math.max(0, a + b.dot(toFire) / far)) * Math.min(1, (26 - far) / 8)) / (far * far + 0.6);
      }
      position.set([v.x, v.y, v.z], (at + c) * 3);
      normal.set([n.x, n.y, n.z], (at + c) * 3);
      places.set([u.getX(c), u.getY(c)], (at + c) * 2);
      open.set([a, b.x, b.y, b.z], (at + c) * 4);
      life.set([over, k * 1.7 + 0.4, fire], (at + c) * 3);
    }
    for (let c = 0; c < i.count; c++) index[face + c] = i.getX(c) + at;
    at += p.count;
    face += i.count;
  });
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(position, 3));
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  out.setAttribute('uv', new BufferAttribute(places, 2));
  out.setAttribute('open', new BufferAttribute(open, 4));
  out.setAttribute('life', new BufferAttribute(life, 3));
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

/** Cypresses and umbrella pines: the light gets into their crowns as far as it finds a way, and the wind moves them. */
export const treesLayer: ComponentFactory<Params> = {
  type: 'romeTrees',
  version: 1,
  description: 'Cypresses beside the great temple and umbrella pines behind the roofs, moved by the wind. They throw shadows in the morning sun.',
  schema,
  async create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const [gltf, map] = await Promise.all([ctx.assets.loadGLTF('models/trees.glb'), picture(ctx, 'trees', { color: true, fine: 4 })]);
    const kinds = new Map<string, BufferGeometry>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o: Object3D) => {
      if ((o as Mesh).isMesh) kinds.set(o.name || o.parent!.name, shapeOf(o as Mesh));
    });
    const shape = planted(kinds, TREES);
    for (const k of kinds.values()) k.dispose();

    const root = new Group();
    root.name = 'trees';
    root.position.set(...inWorld(0, 0, 0));
    root.scale.setScalar(METRE);

    const c = g.light.color;
    const seen = seenAt(v3(positionWorld));
    const open = v4(varying(v4(attribute<'vec4'>('open', 'vec4'))));
    const life = v3(varying(v3(attribute<'vec3'>('life', 'vec3'))));
    const facing = v3(normalize(varying(v3(attribute<'vec3'>('normal', 'vec3')))));
    /** What gets through to a leaf from one side; twigs that face it take more of it. */
    const from = (way: V3): F => f(open.x.add(dot(open.yzw, way)).clamp(0, 1).mul(abs(dot(facing, way)).mul(0.6).add(0.62)));
    const leaf = v4(texture(map, uv()));
    const moon = vec3(...towardsSky(MOON.azimuth, MOON.height));
    const above = f(open.x.add(open.z.mul(0.5)).clamp(0, 1));
    const below = f(open.x.sub(open.z.mul(0.5)).clamp(0, 1));
    // Close by a great fire the eye does not follow all the way up.
    const strong = f(life.z.mul(TORCH).mul(g.altars).mul(flicker(g, f(seen.at.x.sign().mul(7).add(11)), 0.8)));
    const fire = f(strong.div(strong.mul(0.34).add(1)));
    const lit = v3(c.sky.mul(above).add(c.bounce.mul(below.mul(0.6))).add(c.moon.mul(from(v3(moon)))).add(c.sun.mul(from(v3(g.sunward)).mul(smoothstep(-0.5, 2.5, g.sunUp)))).add(vec3(...FLAME).mul(fire)));
    const material = new MeshBasicNodeMaterial();
    // Sharp at every distance: a twig's edge is one point of the picture wide.
    const cover = f(leaf.a.sub(0.42).div(max(fwidth(leaf.a), 0.02)).add(0.5).clamp(0, 1));
    material.colorNode = vec4(asShown(v3(inAir(g, v3(leaf.rgb.mul(lit)), seen, 0.35).mul(brightness).mul(calm(seen.dir, p.calm))), 1.08).mul(presence), 1);
    material.opacityNode = cover;
    material.alphaTest = 0.5;
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    // The whole tree leans with the wind, and its twigs tremble.
    const own = v3(attribute<'vec3'>('life', 'vec3'));
    const t = f(g.time.add(own.y.mul(3)));
    const lean = f(own.x.mul(0.06).pow(1.7).mul(sin(t.mul(0.9)).mul(0.5).add(0.6)).mul(g.wind).mul(g.reduced ? 0.15 : 0.55));
    const at = v3(positionGeometry);
    const shiver = f(sin(t.mul(3.1).add(at.x.mul(2.3)).add(at.y.mul(1.7))).mul(0.035).mul(g.wind).mul(smoothstep(1, 5, own.x)).mul(g.reduced ? 0.2 : 1));
    const moved = v3(at.add(vec3(lean.add(shiver), shiver.mul(0.5), lean.mul(-0.35).sub(shiver))));
    material.positionNode = moved;

    const shade = new MeshBasicNodeMaterial({ side: DoubleSide });
    shade.positionNode = moved;
    shade.maskShadowNode = v4(texture(map, uv())).a.greaterThan(0.4);

    const shown = new Mesh(shape, material);
    shown.name = 'trees';
    shown.frustumCulled = false;
    const cast = new Mesh(shape, shade);
    cast.layers.set(CASTERS);
    cast.castShadow = true;
    cast.frustumCulled = false;
    root.add(shown, cast);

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
        shape.dispose();
        map.dispose();
        material.dispose();
        shade.dispose();
        ctx.assets.release('models/trees.glb');
        releaseCity(ctx);
      },
    };
  },
};
