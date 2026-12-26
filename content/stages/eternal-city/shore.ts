import { AdditiveBlending, BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, type BufferGeometry, type Object3D } from 'three/webgpu';
import { attribute, dot, exp, float, fwidth, length, max, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, pixelSize, z, type ComponentFactory } from '@prismfall/sdk';
import { FLAME, calm, cityOf, f, inAir, releaseCity, seenAt, tick, v3, v4, type F, type V3 } from './air';
import { shapeOf } from './city';
import { METRE, MOON, UP, inWorld, towardsSky } from './place';
import { picture } from './pictures';
import far from './textures/far.json';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light the shore keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.45),
});
type Params = z.infer<typeof schema>;

/** The first picture of a house in `far.json`, and the first that is a temple: what comes before are trees. */
export const HOUSE = 8;
const TEMPLE = 9;

/** A sheet with four corners for each thing: across -.5..5, up 0..1. */
function sheets(many: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = many;
  return g;
}

/** The far shore: the Janiculum with its woods, and the houses at its foot, in which lamps burn at night. */
export const shoreLayer: ComponentFactory<Params> = {
  type: 'romeShore',
  version: 1,
  description: 'The far shore behind the aqueduct: the Janiculum from its real heights, with woods and houses. Lamps burn there at night.',
  schema,
  async create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const lampsLight = floatUniform(1);
    const presence = floatUniform(1);
    const [gltf, map, faces] = await Promise.all([ctx.assets.loadGLTF('models/shore.glb'), picture(ctx, 'far', { color: true }), picture(ctx, 'far-facing')]);
    const shapes = new Map<string, BufferGeometry>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o: Object3D) => {
      if ((o as Mesh).geometry) shapes.set(o.name || o.parent!.name, shapeOf(o as Mesh));
    });
    const [land, stands] = [shapes.get('land'), shapes.get('stands')];
    if (!land || !stands) throw new Error('models/shore.glb is not whole: node scripts/build-city.ts shore');
    const c = g.light.color;
    const moon = v3(vec3(...towardsSky(MOON.azimuth, MOON.height)));
    const up = f(smoothstep(-0.5, 2.5, g.sunUp));
    const seen = seenAt(v3(positionWorld));
    const finish = (lit: V3, m = new MeshBasicNodeMaterial()): MeshBasicNodeMaterial => {
      m.colorNode = vec4(asShown(v3(inAir(g, lit, seen, 0.8).mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), 1);
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      return m;
    };

    // ---- The ground: dry grass and bushes between what stands on it
    const n = v3(normalize(varying(v3(attribute<'vec3'>('normal', 'vec3')))));
    const patches = f(bakedNoise(v3(vec3(seen.at.x.div(34), 0.3, seen.at.z.div(34)))).mul(1.6).add(0.5).clamp(0, 1));
    const ground = v3(mix(vec3(0.055, 0.075, 0.028), vec3(0.2, 0.17, 0.085), patches));
    const soil = finish(v3(ground.mul(c.sky.mul(n.y.mul(0.35).add(0.65)).add(c.bounce.mul(0.3)).add(c.moon.mul(max(dot(n, moon), 0))).add(c.sun.mul(max(dot(n, g.sunward), 0)).mul(up)))));
    const root = new Group();
    root.name = 'shore';
    root.position.set(...inWorld(0, 0, 0));
    root.scale.setScalar(METRE);
    const hill = new Mesh(land, soil);
    hill.name = 'shore:land';
    hill.frustumCulled = false;
    root.add(hill);

    // ---- What stands on it: pictures of the trees and houses, upright and turned to the viewer
    const [at, is] = [stands.getAttribute('position'), stands.getAttribute('_stands')];
    const many = at.count;
    const cards = sheets(many);
    const [place, room, more] = [new Float32Array(many * 4), new Float32Array(many * 4), new Float32Array(many * 4)];
    const lamps: number[] = [];
    for (let i = 0; i < many; i++) {
      const kind = Math.round(is.getX(i) * 16);
      const tall = is.getY(i) * 64;
      const [x, y, wide, high] = far.rooms[kind]! as [number, number, number, number];
      const flip = is.getZ(i) > 0.5 ? -1 : 1;
      const [px, py, pz] = [at.getX(i), at.getY(i), at.getZ(i)];
      place.set([px, py, pz, tall], i * 4);
      room.set([(x + wide / 2) / far.wide, (y + high) / far.high, ((wide - 1) / far.wide) * flip, (high - 1) / far.high], i * 4);
      more.set([(tall * wide) / high, kind >= HOUSE ? 1 : 0, ((i * 0.618) % 1), kind], i * 4);
      if (kind < HOUSE) continue;
      // One or two lamps before a house, and more before a temple.
      const away = Math.hypot(px, pz);
      for (let k = 0; k < (kind >= TEMPLE ? 3 : 2); k++) {
        const side = (((i * 7 + k * 3) % 11) / 11 - 0.5) * 0.7 * ((tall * wide) / high);
        if ((i + k * 2) % 3 === 0) continue;
        lamps.push(px + (-pz / away) * side - (px / away) * 3, py + tall * (0.2 + 0.05 * ((i + k) % 3)), pz + (px / away) * side - (pz / away) * 3, 0.6 + 0.5 * ((i * 5 + k) % 7) / 7);
      }
    }
    cards.setAttribute('place', new InstancedBufferAttribute(place, 4));
    cards.setAttribute('room', new InstancedBufferAttribute(room, 4));
    cards.setAttribute('more', new InstancedBufferAttribute(more, 4));
    const [where, spot, kind] = [v4(attribute<'vec4'>('place', 'vec4')), v4(attribute<'vec4'>('room', 'vec4')), v4(attribute<'vec4'>('more', 'vec4'))];
    // The eye is over 0,0: across is at a right angle to the way there.
    const across = v3(normalize(vec3(where.z.negate(), 0, where.x)));
    const corner = positionGeometry;
    const sway = f(sin(g.time.mul(0.9).add(kind.z.mul(20))).mul(g.wind).mul(0.012).mul(corner.y).mul(kind.y.oneMinus()).mul(g.reduced ? 0.2 : 1));
    const upright = new MeshBasicNodeMaterial();
    upright.positionNode = where.xyz.add(across.mul(corner.x.mul(kind.x).add(sway.mul(where.w)))).add(vec3(0, 1, 0).mul(corner.y.mul(where.w)));
    const q = varying(vec2(spot.x.add(corner.x.mul(spot.z)), spot.y.sub(corner.y.mul(spot.w))));
    const flip = f(varying(spot.z).greaterThan(0).select(1, -1));
    const paint = v4(texture(map, q));
    const face = v3(v4(texture(faces, q)).xyz.mul(2).sub(1));
    const side = v3(varying(across));
    const facing = v3(normalize(side.mul(face.x.mul(flip)).add(vec3(0, 1, 0).mul(face.y)).add(vec3(side.z, 0, side.x.negate()).mul(face.z))));
    const house = f(varying(kind.y));
    const height = f(varying(corner.y));
    // A tree lets light through; the foot of everything lies in the shade of its neighbours.
    const wrap = (way: V3): F => f(max(dot(facing, way).mul(mix(float(0.62), 1, house)).add(mix(float(0.38), 0, house)), 0));
    const foot = f(mix(smoothstep(-0.1, 0.65, height).mul(0.75).add(0.25), 1, house.mul(0.6)));
    const tint = v3(mix(vec3(1, 1, 1), vec3(1.16, 1.05, 0.86), varying(kind.z).mul(house.oneMinus())));
    const warm = f(house.mul(g.quay).mul(exp(height.mul(-5))).mul(0.6));
    finish(v3(paint.rgb.mul(tint).mul(c.sky.mul(facing.y.mul(0.3).add(0.7)).mul(foot).add(c.bounce.mul(0.3)).add(c.moon.mul(wrap(moon))).add(c.sun.mul(wrap(v3(g.sunward))).mul(up).mul(foot.mul(0.5).add(0.5))).add(vec3(...FLAME).mul(warm)))), upright);
    upright.opacityNode = f(paint.a.sub(0.42).div(max(fwidth(paint.a), 0.04)).add(0.5).clamp(0, 1));
    upright.alphaTest = 0.5;
    upright.side = DoubleSide;
    const wood = new Mesh(cards, upright);
    wood.name = 'shore:stands';
    wood.frustumCulled = false;
    root.add(wood);

    // ---- Lamps: points of light that are never smaller than a point of the picture
    const lights = sheets(lamps.length / 4);
    lights.setAttribute('lamp', new InstancedBufferAttribute(Float32Array.from(lamps), 4));
    const lamp = v4(attribute<'vec4'>('lamp', 'vec4'));
    const spark = new MeshBasicNodeMaterial();
    const reach = f(length(lamp.xyz.sub(vec3(0, UP, 0))));
    const size = f(max(f(pixelSize(f(reach.mul(METRE)))).div(METRE).mul(5), 1.4).mul(lamp.w));
    const aside = v3(normalize(vec3(lamp.z.negate(), 0, lamp.x)));
    spark.positionNode = lamp.xyz.add(aside.mul(corner.x.mul(size))).add(vec3(0, 1, 0).mul(corner.y.sub(0.5).mul(size)));
    const off = f(length(varying(vec2(corner.x, corner.y.sub(0.5)))).mul(2));
    const flick = f(varying(f(sin(g.time.mul(5.3).add(lamp.x.mul(1.7))).mul(0.14).add(0.9))));
    const clear = f(varying(exp(reach.div(-1500))));
    const glow = v3(vec3(1, 0.5, 0.17).mul(exp(off.mul(off).mul(-5)).sub(0.007).max(0)).mul(g.quay).mul(flick).mul(clear).mul(lampsLight).mul(brightness).mul(calm(seen.dir, 0.6)).mul(presence).mul(2.6));
    spark.colorNode = vec4(glow, 1);
    spark.mrtNode = mrt({ emissive: vec4(glow.mul(0.3), 1) });
    spark.blending = AdditiveBlending;
    spark.transparent = true;
    spark.depthWrite = false;
    spark.fog = false;
    spark.userData.ownNight = true;
    const points = new Mesh(lights, spark);
    points.name = 'shore:particles';
    points.frustumCulled = false;
    points.renderOrder = 2;
    root.add(points);

    return {
      object: root,
      reactive: { brightness, lamps: lampsLight },
      update(frame) {
        tick(ctx, g, frame);
        points.visible = g.quay.value > 0.01;
      },
      setPresence(v) {
        presence.value = v;
        root.visible = v > 1e-3;
      },
      dispose() {
        for (const s of shapes.values()) s.dispose();
        for (const s of [cards, lights]) s.dispose();
        for (const t of [map, faces]) t.dispose();
        for (const m of [soil, upright, spark]) m.dispose();
        ctx.assets.release('models/shore.glb');
        releaseCity(ctx);
      },
    };
  },
};
