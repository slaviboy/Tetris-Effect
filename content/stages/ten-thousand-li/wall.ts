import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type Texture } from 'three/webgpu';
import { Fn, cameraPosition, dFdx, dFdy, dot, exp, float, fract, length, log2, max, mix, mrt, normalize, positionWorld, sin, smoothstep, sqrt, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, placeOf, releaseAir, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { calmNode, distant, greyOf, gustAt, placeAt, shifted, signalLight, skyLight, spotOf, valleyMist } from './nodes';
import { EYE, FRONT, MOST, RING } from './place';
import { picture } from './pictures';

const RAD = Math.PI / 180;

const schema = z.object({
  /** Light of the whole picture. */
  exposure: z.number().min(0).default(1),
  /** What the torches and the signal fires throw on stones, slopes and trees. */
  torches: z.number().min(0).default(1),
  fires: z.number().min(0).default(1),
  /** Colours of stones and leaves: 1 as they were scanned. */
  rich: z.number().min(0).default(1.12),
  /** How far the wind moves leaves and grass (metres). */
  sway: z.number().min(0).default(0.07),
  /** How much of the eye's own movement the picture answers: 1 as it would be there, more to see its depth better. */
  depth: z.number().min(0).default(1.5),
  /** The shadows of clouds that wander over the mountains by day: how dark they are. */
  shadows: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

/** The light of burning wood and oil. */
export const FLAME = [1, 0.44, 0.13] as const;

/** How far away the picture ahead stands (metres straight ahead), and the band that is the rest of the horizon. */
const DEEP = 1500;
const ROUND = 2140;

const KINDS = ['paint', 'open', 'sun', 'fire'] as const;
/** `near` is only there for the picture ahead: the distances the eye goes by when it moves. */
type Maps = Readonly<Record<(typeof KINDS)[number] | 'place', Texture>> & { readonly near?: Texture };

/** A flat sheet ahead, or the rest of the circle as a band: corners with their place in the picture. */
function sheet(front: boolean): BufferGeometry {
  const [across, down] = front ? [24, 12] : [120, 6];
  const [at, spot, index]: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j <= down; j++) {
    const v = j / down;
    for (let i = 0; i <= across; i++) {
      const t = i / across;
      if (front) {
        at.push((t * 2 - 1) * FRONT.side * DEEP, (FRONT.to - v * (FRONT.to - FRONT.from)) * DEEP, -DEEP);
        spot.push(t, v);
      } else {
        // From just inside the right edge of the picture ahead, round behind the viewer, to its left edge.
        const edge = Math.atan(FRONT.side) / RAD - 0.4;
        const side = edge + t * (360 - 2 * edge);
        at.push(Math.sin(side * RAD) * ROUND, (RING.to - v * (RING.to - RING.from)) * ROUND, -Math.cos(side * RAD) * ROUND);
        spot.push(side / 360 + 0.5, v);
      }
    }
  }
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2);
    }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from(spot), 2));
  shape.setIndex(index);
  return shape;
}

interface Own {
  readonly exposure: F;
  readonly torches: F;
  readonly fires: F;
  readonly rich: F;
  readonly sway: F;
  readonly glitter: F;
}

/** The picture of the Wall in the light of the hour. */
function wallMaterial(air: Air, p: Params, own: Own, maps: Maps, front: boolean, presence: F, steps: number, billows: number): MeshBasicNodeMaterial {
  const { u } = air;
  const c = u.color;
  const t = f(u.time);
  const flat = v2(uv());
  // How many of the picture's points fall on one of the screen: which of its smaller copies is the right one.
  const coarse = f(log2(max(length(dFdx(flat).mul(vec2(front ? FRONT.wide : RING.wide, front ? FRONT.high : RING.high))), 0.01)).sub(0.3).max(0));
  /** One point of the screen in the picture. */
  const point = v2(vec2(dFdx(flat.x), dFdy(flat.y)));
  const look = v3(positionWorld.sub(cameraPosition));
  const shade = Fn(() => {
    let spot = flat;
    let dir = v3(normalize(look));
    let [x, y] = [f(dir.x.div(length(dir.xz).max(1e-3))), f(dir.y.div(length(dir.xz).max(1e-3)))];
    if (front) {
      const deep = f(look.z.negate().max(1));
      const [lx, ly] = [f(look.x.div(deep)), f(look.y.div(deep))];
      const found = steps > 0 && maps.near ? shifted(maps.near, lx, ly, v3(cameraPosition.sub(vec3(...EYE)).mul(p.depth)), steps) : v2(vec2(lx, ly));
      [x, y] = [f(found.x), f(found.y)];
      spot = spotOf(x, y);
    }
    const there = placeAt(maps.place, spot);
    // Metres along the ground, and the place itself (metres from the eye).
    const far = f(front ? there.ahead.mul(sqrt(x.mul(x).add(1))) : there.ahead);
    if (front) dir = v3(normalize(vec3(x, y, -1)));
    const rise = f(front ? y.div(sqrt(x.mul(x).add(1))) : y);
    const level = f(length(dir.xz).max(1e-3));
    const at = v3(vec3(dir.x.div(level).mul(far), rise.mul(far), dir.z.div(level).mul(far)));
    const gust = gustAt(air, far);

    // Leaves and grass move in the wind: whole bushes slowly, their leaves fast.
    let moved = spot;
    if (front) {
      const blow = f(own.sway.mul(gust.mul(1.6).add(u.wind)));
      const slow = v2(vec2(bakedNoise(v3(vec3(at.x.div(3.1).sub(t.mul(0.55)), at.y.div(3.7), at.z.div(3.1).add(t.mul(0.3))))), bakedNoise(v3(vec3(at.x.div(3.1).sub(t.mul(0.55)), at.y.div(3.7).add(7.7), at.z.div(3.1).add(t.mul(0.3)))))));
      const fast = v2(vec2(bakedNoise(v3(vec3(at.x.div(0.5), at.y.div(0.5).sub(t.mul(1.3)), t.mul(1.7)))), bakedNoise(v3(vec3(at.x.div(0.5).add(3.3), at.y.div(0.5), t.mul(1.5).add(5))))));
      const metres = v2(slow.mul(vec2(1, 0.45)).add(vec2(0.35, 0).mul(blow)).add(fast.mul(0.28)));
      const by = v2(metres.mul(blow).mul(there.soft).div(there.ahead));
      moved = v2(spot.add(vec2(by.x.div(2 * FRONT.side), by.y.div(FRONT.to - FRONT.from).negate())));
    }
    const read = (kind: (typeof KINDS)[number]): V3 => v3(v4(texture(maps[kind], moved as V2).level(coarse)).rgb);
    const paint = read('paint');
    const squared = (v: V3, most: number): V3 => v3(v.mul(v).mul(most));
    const open = squared(read('open'), MOST.open);
    const sun = squared(read('sun'), MOST.sun);
    const burning = read('fire');
    const seen = f(burning.z);
    const [fires, torches] = [f(burning.x.mul(burning.x).mul(MOST.fire)), f(burning.y.mul(burning.y).mul(MOST.fire))];

    // Clouds by day: their shadows wander over the ridges.
    const cloud = f(bakedNoise(v3(vec3(at.x.div(900).sub(t.mul(0.018)), at.z.div(1100).add(t.mul(0.007)), t.mul(0.004)))).mul(0.7).add(bakedNoise(v3(vec3(at.x.div(310).sub(t.mul(0.05)), at.z.div(380), 4))).mul(0.3)));
    const unclouded = f(smoothstep(0.02, 0.38, cloud).mul(p.shadows).mul(smoothstep(0.62, 0.9, u.hour)).oneMinus());
    // Leaves that turn in the wind catch the light and lose it.
    const turning = f(bakedNoise(v3(vec3(at.x.div(0.34), at.y.div(0.34).add(t.mul(0.9)), t.mul(2.1)))).mul(there.soft).mul(gust.add(u.wind)).mul(own.glitter).mul(0.42).mul(smoothstep(40, 170, far).oneMinus()).add(1));
    let light = v3(v3(c.fill).mul(open.x).add(v3(c.dawn).mul(open.y)).add(v3(c.moon).mul(open.z)));
    light = v3(light.add(v3(c.key).mul(dot(sun, v3(u.suns)).mul(unclouded))));
    // Where the gust is they show their pale undersides: a wave runs over the slope.
    const pale = f(gust.mul(there.soft).mul(bakedNoise(v3(vec3(at.x.div(4.2).sub(t.mul(1.1)), at.y.div(3), at.z.div(4.2)))).mul(0.55).add(0.6)).mul(0.62));
    light = v3(light.mul(turning.add(pale)));

    // Torches flicker, each for itself, and flare up when a gust comes along the Wall.
    const lampAt = v3(at.div(vec3(9, 9, 11)));
    const flicker = f(bakedNoise(v3(lampAt.add(vec3(0, t.mul(1.1), t.mul(0.7))))).mul(0.3).add(bakedNoise(v3(lampAt.mul(1.7).add(vec3(t.mul(2.3), 3, 0)))).mul(0.16)).add(1));
    const flame = vec3(...FLAME);
    const lamp = f(u.amount.lamps);
    // Right beside a fire a stone gets no brighter than this: its joints and its grain stay to be seen.
    const upTo = (light_: F, most_: number): F => f(exp(light_.div(-most_)).oneMinus().mul(most_));
    light = v3(light.add(flame.mul(upTo(f(torches.mul(own.torches).mul(lamp).mul(flicker).mul(gust.mul(1.5).add(1)).mul(3.3)), 1.9))));
    // The signal: all fires of a tower together.
    const beat = f(bakedNoise(v3(vec3(t.mul(2.7), far.div(200), 1.7))).mul(0.3).add(1));
    light = v3(light.add(flame.mul(upTo(f(fires.mul(own.fires).mul(signalLight(air, far)).mul(beat).mul(smoothstep(0.5, 1.1, u.hour).mul(-0.75).add(1)).mul(4.6)), 2.4))));

    const grey = greyOf(paint);
    let out = v3(mix(vec3(grey), paint, own.rich).max(0).mul(light));
    // A stone beside a fire gets bright, but it keeps its colour: what would be brighter than white is held back as a whole.
    const most = f(max(max(out.r, out.g), out.b).max(1e-4));
    const held = f(exp(most.sub(0.62).max(0).div(-0.38)).oneMinus().mul(0.34).add(0.62));
    out = v3(out.mul(mix(float(1), held.div(most), smoothstep(0.6, 0.64, most))));
    out = distant(air, out, dir, far);
    // At the edge of a leaf before the mist a point of the screen holds some of both: how much, four looks at it tell.
    let [behind, share] = [far, f(float(1))];
    if (front) {
      const taps = [[0.42, 0.16], [-0.16, 0.42], [-0.42, -0.16], [0.16, -0.42]].map(([a, b]) => placeAt(maps.place, v2(spot.add(vec2(a!, b!).mul(point)))).ahead);
      const deepest = f(taps.reduce((a, b) => f(max(a, b))));
      share = f(taps.map((d) => f(smoothstep(0.4, 0.6, d.div(deepest)))).reduce((a, b) => f(a.add(b))).mul(0.25));
      behind = f(deepest.mul(sqrt(x.mul(x).add(1))));
    }
    const mist = valleyMist(air, dir, behind, rise, billows);
    out = v3(mix(out, mist.color, mist.cover.mul(share)));
    // Where the picture ends in the sky its edge is soft.
    out = v3(mix(skyLight(air, dir), out, smoothstep(0.15, 0.85, seen)));
    return vec4(out, seen);
  });
  const shaded = v4(shade());
  const grain = fract(sin(dot(flat, vec2(12.9898, 78.233)).mul(913)).mul(43758.5453)).sub(0.5).mul(0.0016);
  const material = new MeshBasicNodeMaterial();
  material.name = front ? 'the Wall' : 'the mountains around';
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(calmNode(air, v3(normalize(look)))).add(grain).max(0)), 1.05).mul(presence), 1);
  material.opacityNode = shaded.a;
  material.alphaTest = 0.12;
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
  material.side = front ? DoubleSide : BackSide;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** The Great Wall at Wulonggou: pictures worked out of two scans and the map of heights, in which every point keeps its colour, its distance, and how every light of the day and the night falls on it. */
export const wallLayer: ComponentFactory<Params> = {
  type: 'wallPicture',
  version: 1,
  description: 'The Great Wall from its tower to the far summit, lit by moon and torches at night and by the sun in the morning; mist in the valleys, wind in the leaves.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const own = { exposure: floatUniform(p.exposure), torches: floatUniform(p.torches), fires: floatUniform(p.fires), rich: floatUniform(p.rich), sway: floatUniform(p.sway * (ctx.quality.reducedMotion ? 0.4 : 1)), glitter: floatUniform(1) };
    const presence = floatUniform(1);
    const load = async (name: string, round: boolean): Promise<Maps> => Object.fromEntries(await Promise.all([...KINDS.map(async (kind) => [kind, await picture(ctx, `${name}-${kind}`, { color: kind === 'paint', round })] as const), (async () => ['place', round ? await picture(ctx, `${name}-place`, { round, plain: true }) : await placeOf(ctx, air)] as const)()])) as unknown as Maps;
    const [ahead, around, near] = await Promise.all([load('ahead', false), load('around', true), picture(ctx, 'ahead-near', { plain: true })]);
    const group = new Group();
    group.name = 'wall';
    const steps = ctx.quality.detail === 'low' ? 0 : ctx.quality.detail === 'medium' ? 6 : 9;
    const billows = ctx.quality.detail === 'low' ? 8 : ctx.quality.detail === 'medium' ? 12 : 17;
    const made = [
      { maps: { ...ahead, near }, front: true },
      { maps: around, front: false },
    ].map(({ maps, front }) => {
      const mesh = new Mesh(sheet(front), wallMaterial(air, p, own as unknown as Own, maps, front, f(presence), steps, billows));
      mesh.position.set(...EYE);
      mesh.frustumCulled = false;
      // After everything that stands near, before the sky.
      mesh.renderOrder = 800;
      mesh.name = front ? 'wall ahead' : 'mountains around';
      group.add(mesh);
      return { mesh, maps };
    });
    return {
      object: group,
      reactive: { exposure: own.exposure, torches: own.torches, fires: own.fires, sway: own.sway, glitter: own.glitter },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const { mesh, maps } of made) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          for (const kind of KINDS) maps[kind].dispose();
        }
        // The map of distances ahead belongs to all layers and goes with the last of them.
        around.place.dispose();
        near.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
