import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { Fn, attribute, cameraPosition, dFdx, dot, exp, float, fract, length, log2, max, mix, normalize, positionWorld, sin, smoothstep, sqrt, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, moonOf, placeOf, releaseAir, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { FIRELIGHT, calmNode, distant, greyOf, held, lanternAt, moonIn, placeAt, shifted, skyLight, spotOf, waveAt, type View } from './nodes';
import { picture } from './pictures';
import { EYE, FAR, MOST, NEAR, SCALE } from './place';

const schema = z.object({
  /** Light of the whole picture. */
  exposure: z.number().min(0).default(1),
  /** What the lanterns under the trees, the fires at the foot of the keep and the guard's fire throw on things. */
  lanterns: z.number().min(0).default(1),
  fires: z.number().min(0).default(1),
  watch: z.number().min(0).default(1),
  /** Colours of roofs, stones and blossom: 1 as they were scanned. */
  rich: z.number().min(0).default(1.14),
  /** How much more of the daylight the blossom gives back than its model does: petals are thin, light comes through them. */
  bloom: z.number().min(0).default(0.42),
  /** How far the wind moves blossom and grass (metres). */
  sway: z.number().min(0).default(0.05),
});
type Params = z.infer<typeof schema>;

const KINDS = ['paint', 'open', 'sun', 'fire'] as const;
/** `near`: the distances the eye goes by when it moves. */
type Maps = Readonly<Record<(typeof KINDS)[number] | 'place' | 'near', Texture>>;

/** How far off the two pictures stand (the world's units straight ahead): the near one behind the ninja on its roof, before those by the keep. */
const DEEP = { far: 1500, near: 96 } as const;
/** Metres straight ahead at which the picture is right when it is not searched, for a graphics card with little time. */
const MIDDLE = { far: 45, near: 11 } as const;

/**
 * Four walls round the eye, each a quarter of the horizon. The picture is on the one ahead; the others show it as in a
 * mirror, so that it goes on without a seam where a very wide screen, or a headset, sees past its edges.
 */
function walls(view: View, deep: number): BufferGeometry {
  const [across, down] = [8, 6];
  const [at, spot, faces, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  // Straight away from the eye, and the way in which the picture runs from left to right.
  for (const [ex, ez, rx, rz] of [[0, -1, 1, 0], [1, 0, 0, -1], [0, 1, -1, 0], [-1, 0, 0, 1]] as const) {
    const first = at.length / 3;
    for (let j = 0; j <= down; j++)
      for (let i = 0; i <= across; i++) {
        const [s, v] = [((i / across) * 2 - 1) * view.side, j / down];
        at.push((ex + rx * s) * deep, (view.to - v * (view.to - view.from)) * deep, (ez + rz * s) * deep);
        spot.push(i / across, v);
        faces.push(ex, ez, rx, rz);
      }
    for (let j = 0; j < down; j++)
      for (let i = 0; i < across; i++) {
        const a = first + j * (across + 1) + i;
        index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
      }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from(spot), 2));
  shape.setAttribute('wallFace', new BufferAttribute(Float32Array.from(faces), 4));
  shape.setIndex(index);
  return shape;
}

/** One over the nearest metres straight ahead that a picture holds, by how far down one looks. */
const nearest = {
  far: (y: F): F => f(mix(float(-0.06).sub(y).mul(0.24).add(0.05).min(0.088), float(0.0205), smoothstep(-0.02, -0.006, y))),
  near: (): F => f(float(1 / 7.4)),
} as const;

interface Own {
  readonly exposure: F;
  readonly lanterns: F;
  readonly fires: F;
  readonly watch: F;
  readonly rich: F;
  readonly sway: F;
  readonly glitter: F;
}

/** One of the pictures in the light of the hour. */
function castleMaterial(air: Air, p: Params, own: Own, maps: Maps, which: 'far' | 'near', photo: Texture, presence: F, steps: number): MeshBasicNodeMaterial {
  const view: View = which === 'far' ? FAR : NEAR;
  const { u } = air;
  const c = u.color;
  const t = f(u.time);
  const flat = v2(uv());
  // How many of the picture's points fall on one of the screen: which of its smaller copies is the right one.
  const coarse = f(log2(max(length(dFdx(flat).mul(vec2(view.wide, view.high))), 0.01)).sub(0.35).max(0));
  const look = v3(positionWorld.sub(cameraPosition));
  const face = v4(attribute<'vec4'>('wallFace', 'vec4'));
  /** A direction as the wall it falls on sees it: along the picture, up, and straight ahead. */
  const turned = (v: V3): V3 => v3(vec3(v.x.mul(face.z).add(v.z.mul(face.w)), v.y, v.x.mul(face.x).add(v.z.mul(face.y))));
  const shade = Fn(() => {
    const way = turned(look);
    const deep = f(way.z.max(1));
    const [lx, ly] = [f(way.x.div(deep)), f(way.y.div(deep))];
    const eye = turned(v3(cameraPosition.sub(vec3(...EYE)).div(SCALE)));
    const off = v3(vec3(eye.x, eye.y, eye.z.negate()));
    const found = steps > 0 ? shifted(maps.near, view, lx, ly, off, steps, nearest[which](ly)) : v2(vec2(lx, ly).add(vec2(off.x.add(lx.mul(off.z)), off.y.add(ly.mul(off.z))).div(MIDDLE[which])));
    const [x, y] = [f(found.x), f(found.y)];
    const spot = spotOf(view, x, y);
    const there = placeAt(maps.place, spot);
    // The place itself, as metres from the eye, and how far away it is.
    const at = v3(vec3(x, y, -1).mul(there.ahead));
    const far = f(there.ahead.mul(sqrt(x.mul(x).add(1))));

    // Blossom and grass move in the wind: whole boughs slowly, their flowers fast.
    const blow = f(own.sway.mul(f(u.wind).add(u.leap.mul(which === 'near' ? 0.9 : 0.25))));
    const slow = v2(vec2(bakedNoise(v3(vec3(at.x.div(2.7).add(t.mul(0.5)), at.y.div(3.1), at.z.div(2.7).add(t.mul(0.3))))), bakedNoise(v3(vec3(at.x.div(2.7).add(t.mul(0.5)), at.y.div(3.1).add(7.7), at.z.div(2.7).add(t.mul(0.3)))))));
    const fast = v2(vec2(bakedNoise(v3(vec3(at.x.div(0.45), at.y.div(0.45).sub(t.mul(1.2)), t.mul(1.6)))), bakedNoise(v3(vec3(at.x.div(0.45).add(3.3), at.y.div(0.45), t.mul(1.4).add(5))))));
    const by = v2(slow.mul(vec2(1, 0.5)).add(fast.mul(0.26)).mul(blow).mul(there.soft).div(there.ahead));
    const moved = v2(spot.add(vec2(by.x.div(2 * view.side), by.y.div(view.to - view.from).negate())));

    const taken = (kind: (typeof KINDS)[number]): V3 => v3(v4(texture(maps[kind], moved as V2).level(coarse)).rgb);
    const paint = taken('paint');
    const squared = (v: V3, most: number): V3 => v3(v.mul(v).mul(most));
    // Sky, dawn, moon; the low sun, the high one, the fires at the foot of the keep; lanterns, the guard's fire, how much is there.
    const open = squared(taken('open'), MOST.open);
    const sun = squared(taken('sun'), MOST.sun);
    const burning = taken('fire');
    const seen = f(burning.z);
    const [lanterns, watch] = [f(burning.x.mul(burning.x).mul(MOST.fire)), f(burning.y.mul(burning.y).mul(MOST.fire))];

    let light = v3(v3(c.fill).mul(open.x).add(v3(c.dawn).mul(open.y)).add(v3(c.moon).mul(open.z)));
    light = v3(light.add(v3(c.key).mul(sun.x.mul(u.low).add(sun.y.mul(u.high)))));
    // Flowers that turn in the wind catch the light and lose it.
    const turning = f(bakedNoise(v3(vec3(at.x.div(0.3), at.y.div(0.3).add(t.mul(0.8)), t.mul(1.9)))).mul(there.soft).mul(f(u.wind).add(0.25)).mul(own.glitter).mul(0.34).mul(smoothstep(35, 120, far).oneMinus()).add(1));
    // What is soft and more red than green is blossom.
    const petals = f(there.soft.mul(smoothstep(0.02, 0.1, paint.r.sub(paint.g))));
    light = v3(light.mul(turning).mul(petals.mul(p.bloom).mul(vec3(1.12, 0.92, 1.05)).add(1)));

    // Right beside a fire a stone gets no brighter than this: its joints and its grain stay to be seen.
    const upTo = (light_: F, most_: number): F => f(exp(light_.div(-most_)).oneMinus().mul(most_));
    const flame = vec3(...FIRELIGHT);
    const run = waveAt(air, far);
    light = v3(light.add(flame.mul(upTo(f(lanterns.mul(own.lanterns).mul(u.amount.lamps).mul(lanternAt(air, at)).mul(run.mul(1.5).add(1)).mul(0.86)), 1.7)).mul(turning)));
    const beat = f(bakedNoise(v3(vec3(t.mul(2.1), at.x.div(9), 1.7))).mul(0.2).add(1));
    light = v3(light.add(flame.mul(upTo(f(sun.z.mul(own.fires).mul(u.amount.castle).mul(beat).mul(0.72)), 1.9))));
    light = v3(light.add(flame.mul(upTo(f(watch.mul(own.watch).mul(u.amount.watch).mul(u.blaze).mul(2.5)), 2.15))));

    let out = held(v3(mix(vec3(greyOf(paint)), paint, own.rich).max(0).mul(light)));
    const dir = v3(normalize(vec3(x, y, -1)));
    out = distant(air, out, dir, far);
    if (which === 'near') return vec4(out, seen);
    // Where the picture ends in the sky its edge is soft: there it takes up what is behind it, the moon as well.
    const moon = moonIn(air, photo, dir);
    const behind = v3(mix(skyLight(air, dir).add(moon.halo), moon.face, moon.disc));
    return vec4(mix(behind, out, smoothstep(0.15, 0.85, seen)), seen);
  });
  const shaded = v4(shade());
  const grain = fract(sin(dot(flat, vec2(12.9898, 78.233)).mul(913)).mul(43758.5453)).sub(0.5).mul(0.0016);
  const material = new MeshBasicNodeMaterial();
  material.name = which === 'far' ? 'castle and garden' : 'roof and guard';
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(calmNode(air, v3(normalize(look)))).add(grain).max(0)), 1.05).mul(presence), 1);
  material.opacityNode = shaded.a;
  if (which === 'far') material.alphaTest = 0.12;
  else {
    material.transparent = true;
    material.depthWrite = false;
    material.blending = NormalBlending;
    material.alphaTest = 0.01;
  }
  noBloom(material);
  material.side = DoubleSide;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** Tsuruga Castle over its cherry garden: two pictures worked out of a scan, in which every point keeps its colour, its distance, and how every light of the day and the night falls on it. */
export const castleLayer: ComponentFactory<Params> = {
  type: 'craneCastle',
  version: 1,
  description: 'The keep over the blossom of its garden, the tiled roof the ninja run on and the guard beside his fire, lit by the moon, by lanterns and by the morning sun; wind in the boughs.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const own = { exposure: floatUniform(p.exposure), lanterns: floatUniform(p.lanterns), fires: floatUniform(p.fires), watch: floatUniform(p.watch), rich: floatUniform(p.rich), sway: floatUniform(p.sway * (ctx.quality.reducedMotion ? 0.4 : 1)), glitter: floatUniform(1) };
    const presence = floatUniform(1);
    const load = async (name: 'far' | 'near'): Promise<Maps> =>
      Object.fromEntries(
        await Promise.all([
          ...KINDS.map(async (kind) => [kind, await picture(ctx, `${name}-${kind}`, { color: kind === 'paint' })] as const),
          (async () => ['place', await placeOf(ctx, air, name)] as const)(),
          (async () => ['near', await picture(ctx, `${name}-near`, { plain: true })] as const)(),
        ]),
      ) as unknown as Maps;
    const [far, near, photo] = await Promise.all([load('far'), load('near'), moonOf(ctx, air)]);
    const group = new Group();
    group.name = 'castle';
    const steps = ctx.quality.detail === 'low' ? 0 : ctx.quality.detail === 'medium' ? 6 : 9;
    const made = (['far', 'near'] as const).map((which) => {
      const maps = which === 'far' ? far : near;
      const mesh = new Mesh(walls(which === 'far' ? FAR : NEAR, DEEP[which]), castleMaterial(air, p, own as unknown as Own, maps, which, photo, f(presence), steps));
      mesh.position.set(...EYE);
      mesh.frustumCulled = false;
      // The far one after everything that stands near, before the sky; the near one over both, before all that glows.
      mesh.renderOrder = which === 'far' ? 800 : -20;
      mesh.name = which === 'far' ? 'castle and garden' : 'roof and guard';
      group.add(mesh);
      return { mesh, maps };
    });
    return {
      object: group,
      reactive: { exposure: own.exposure, lanterns: own.lanterns, fires: own.fires, watch: own.watch, sway: own.sway, glitter: own.glitter },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const { mesh, maps } of made) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          // The maps of distances belong to all layers and go with the last of them.
          for (const kind of [...KINDS, 'near'] as const) maps[kind].dispose();
        }
        releaseAir(ctx, air);
      },
    };
  },
};
