import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { Fn, atan, cameraPosition, dFdx, dot, exp, float, floor, fract, length, log2, max, mix, mrt, normalize, positionWorld, screenCoordinate, smoothstep, sqrt, uv, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@game/sdk';
import { FALLS, MARK, MOST_FALLS, RINGS } from './falls';
import { calmNode, farAt, frontSpot, held, lotOf, moonShade, plainAt, roundSpot, unrooted } from './nodes';
import { EYE, KEYS, MARGIN, MOST, VIEWS } from './place';
import { daysOf, f, releaseDays, sharedPicture, v2, v3, v4, type Days, type F, type V3 } from './state';

const RAD = Math.PI / 180;

const schema = z.object({
  /** Light of the land. */
  exposure: z.number().min(0).default(1),
  /** The Earth's light on it, and the sun's. */
  earthlight: z.number().min(0).default(1),
  sunlight: z.number().min(0).default(1),
  /** How far from an edge of shadow the sunlight is golden (degrees of sun over the hill that hides it). */
  gold: z.number().positive().default(1.5),
});
type Params = z.infer<typeof schema>;

/** How far away the picture ahead stands (metres straight ahead), and the band that is the rest of the circle. */
const DEEP = 1500;
const ROUND = 2140;

/** `paint`: how bright the ground is, how much of the Earth it sees, what is land; `lean`: which way it leans, and how much sky is open over it; `sun-1`..: by how much the sun stands over what hides it; `bounce`: light of lit slopes; `place`: how far away. */
const KINDS = ['paint', 'lean', 'sun-1', 'sun-2', 'sun-3', 'sun-4', 'sun-5', 'bounce', 'place'] as const;
type Maps = Readonly<Record<(typeof KINDS)[number], Texture>>;

/** A flat sheet ahead, or the rest of the circle as a band: corners with their place in the picture. */
function sheet(front: boolean): BufferGeometry {
  const [across, down] = front ? [24, 12] : [120, 10];
  const view = front ? VIEWS.ahead : VIEWS.around;
  const [at, spot, index]: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j <= down; j++) {
    const v = j / down;
    const y = view.to - v * (view.to - view.from);
    for (let i = 0; i <= across; i++) {
      const t = i / across;
      if (front) {
        at.push((t * 2 - 1) * VIEWS.ahead.side * DEEP, y * DEEP, -DEEP);
        spot.push(t, v);
      } else {
        // All the way round: under and beside the picture ahead the band shows.
        const side = t * 360 - 180;
        at.push(Math.sin(side * RAD) * ROUND, y * ROUND, -Math.cos(side * RAD) * ROUND);
        spot.push(t, v);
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
  readonly earthlight: F;
  readonly sunlight: F;
  readonly gold: F;
}

/** How bright the marks of fallen stones make the ground at a place (1: as it was), by its metres from the eye. */
function marksAt(days: Days, at: V3): F {
  let fresh = f(float(0));
  for (let i = 0; i < MOST_FALLS; i++) {
    const fall = v4(days.u.falls.element(i));
    const trait = v4(days.u.traits.element(i));
    const reach = i < FALLS.great ? MARK.great.reach : MARK.small.reach;
    const off = v3(at.sub(fall.xyz)).div(reach);
    const r = f(length(off));
    // Fresh stone from below: a bright spot, and rays of it that reach far and are never the same length.
    const turn = f(atan(off.x, off.z).div(Math.PI * 2).add(trait.z));
    const ray = f(bakedNoise(v3(vec3(turn.mul(i < FALLS.great ? 9 : 6), trait.z.mul(7.3), 0.4))).mul(0.5).add(0.5));
    const long = f(ray.mul(ray).mul(0.8).add(0.2));
    const rays = f(exp(r.div(long).mul(-3.2)).mul(1.5));
    const spot = f(exp(r.mul(r).mul(-260)));
    // The dust has to come down first.
    const lain = f(smoothstep(0.05, 1, fall.w.div(r.mul(i < FALLS.great ? 7 : 3).add(0.4))));
    fresh = f(fresh.add(rays.add(spot).mul(lain).mul(trait.w)));
  }
  return fresh;
}

/** How much the rings lift the dust at a place: 0 where the ground is still. */
export function ringsAt(days: Days, at: V3): F {
  let up = f(float(0));
  for (let i = 0; i < RINGS.most; i++) {
    const ring = v4(days.u.rings.element(i));
    const away = f(length(v2(at.xz).sub(ring.xy)));
    // A steep front, and behind it dust that takes a while to come down.
    const off = f(away.sub(ring.z.mul(RINGS.speed)).div(RINGS.wide));
    up = f(up.add(exp(off.mul(off).mul(mix(float(0.5), 3.4, smoothstep(-0.2, 0.2, off))).negate()).mul(ring.w)));
  }
  return up;
}

function landMaterial(days: Days, own: Own, maps: Maps, front: boolean, presence: F, fine: boolean): MeshBasicNodeMaterial {
  const { u } = days;
  const c = u.color;
  const flat = v2(uv());
  const view = front ? VIEWS.ahead : VIEWS.around;
  // How many of the picture's points fall on one of the screen: which of its smaller copies is the right one.
  const coarse = f(log2(max(length(dFdx(flat).mul(vec2(view.wide, view.high))), 0.01)).sub(0.35).max(0));
  const look = v3(positionWorld.sub(cameraPosition));
  const shade = Fn(() => {
    const dir = v3(normalize(look));
    const level = f(length(dir.xz).max(1e-3));
    const rise = f(dir.y.div(level));
    const ahead = f(dir.z.negate().max(1e-3));
    const spot = v2(front ? frontSpot(f(dir.x.div(ahead)), f(dir.y.div(ahead))) : roundSpot(f(atan(dir.x, dir.z.negate()).div(Math.PI * 2).add(0.5)), rise)).toVar();
    const paint = v3(plainAt(maps.paint, spot, coarse)).toVar();
    const lean = v3(plainAt(maps.lean, spot, coarse)).toVar();
    const far = f(farAt(maps.place, spot)).toVar();
    const at = v3(vec3(dir.x.div(level), rise, dir.z.div(level)).mul(far)).toVar();
    const [nx, nz] = [f(lean.x.mul(2).sub(1)), f(lean.y.mul(2).sub(1))];
    const n = v3(normalize(vec3(nx, sqrt(float(1).sub(nx.mul(nx)).sub(nz.mul(nz)).max(0.01)), nz)));
    const toEye = v3(dir.negate());

    // ---- the ground itself. The pictures end at some metres a point: a grain keeps the near hills from looking smooth.
    let bright = unrooted(paint.x, MOST.paint);
    if (fine) {
      const cell = v2(at.xz.div(17));
      const grain = f(lotOf(v2(floor(cell))).sub(0.5));
      bright = f(bright.mul(grain.mul(0.16).mul(smoothstep(9000, 3200, far)).add(1)));
    }
    const fresh = marksAt(days, at);
    bright = f(bright.mul(fresh.mul(2.4).add(1)).min(0.6));
    const lifted = ringsAt(days, at);

    // ---- the sun: by how many degrees it stands over or under what hides it
    let over = f(float(0));
    for (let k = 0; k < KEYS / 3; k++) over = f(over.add(dot(plainAt(maps[KINDS[2 + k] as 'sun-1'], spot, coarse).mul(2).sub(1), v3(u.keys[k]!))));
    over = f(over.mul(MARGIN));
    const lit = f(smoothstep(-0.27, 0.27, over));
    const sun = v3(mix(c.low, c.sun, smoothstep(0.1, own.gold, over)));
    const sunny = f(moonShade(n, v3(u.sun), toEye).mul(lit).mul(own.sunlight));

    // ---- the Earth, the stars, and what lit slopes throw into the shadow
    const blue = f(moonShade(n, v3(u.earth), toEye).mul(paint.y).mul(own.earthlight));
    const thrown = f(dot(unrooted(plainAt(maps.bounce, spot, coarse), MOST.bounce), v3(u.bounces)));
    let light = v3(sun.mul(sunny).add(v3(c.blue).mul(blue)).add(v3(c.dim).mul(lean.z)));
    light = v3(light.add(v3(mix(c.low, c.sun, 0.5)).mul(thrown).mul(u.amount.back)));
    // Dust that hops under a ring catches a little more of whatever light there is.
    const color = v3(light.mul(bright.div(0.15)).mul(lifted.mul(1.3).add(1)));
    return vec4(held(color), smoothstep(0.04, 0.96, paint.z));
  });
  const shaded = v4(shade());
  const grain = f(fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189))).sub(0.5).mul(0.0016);
  const material = new MeshBasicNodeMaterial();
  material.name = front ? 'the crater ahead' : 'the land around';
  const kept = calmNode(days, v3(normalize(look)));
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(kept).add(grain).max(0)), 1.05).mul(presence), 1);
  // At the edges the picture ahead gives way to the band behind it.
  const edge = front ? smoothstep(0, 0.012, flat.x).mul(smoothstep(1, 0.988, flat.x)).mul(smoothstep(1, 0.97, flat.y)) : float(1);
  material.opacityNode = shaded.a.mul(edge);
  material.mrtNode = mrt({ emissive: vec4(v3(shaded.rgb).sub(0.9).max(0).mul(0.25).mul(presence), shaded.a.mul(edge)) });
  material.side = front ? DoubleSide : BackSide;
  // The edge of the land lies softly before the sky, so it is drawn after it, and after the stars.
  material.transparent = true;
  material.blending = NormalBlending;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** Amundsen and its central mountains: pictures worked out of NASA's maps of heights, in which every point keeps how bright it is, which way it leans, how far away it is, and at what hours the sun reaches it. The light falls on it live. */
export const landLayer: ComponentFactory<Params> = {
  type: 'lunarLand',
  version: 1,
  description: 'Amundsen crater near the south pole of the Moon in the light of the Earth, until the sun comes over its rim; shadows wander over it for nine days, rings run through its dust, and fallen stones leave bright marks.',
  schema,
  async create(ctx, p) {
    const days = daysOf(ctx);
    const own = { exposure: floatUniform(p.exposure), earthlight: floatUniform(p.earthlight), sunlight: floatUniform(p.sunlight), gold: floatUniform(p.gold) };
    const presence = floatUniform(1);
    const load = async (name: keyof typeof VIEWS): Promise<Maps> =>
      Object.fromEntries(await Promise.all(KINDS.map(async (kind) => [kind, await sharedPicture(ctx, days, `${name}-${kind}`, { round: name === 'around', plain: kind === 'place' })] as const))) as unknown as Maps;
    const [ahead, around] = await Promise.all([load('ahead'), load('around')]);
    const fine = ctx.quality.detail !== 'low';
    const group = new Group();
    group.name = 'land';
    const meshes = [false, true].map((front) => {
      const mesh = new Mesh(sheet(front), landMaterial(days, own as unknown as Own, front ? ahead : around, front, f(presence), fine));
      mesh.position.set(...EYE);
      mesh.frustumCulled = false;
      mesh.renderOrder = front ? -27 : -28;
      mesh.name = mesh.material.name;
      group.add(mesh);
      return mesh;
    });
    return {
      object: group,
      reactive: { exposure: own.exposure, earthlight: own.earthlight, sunlight: own.sunlight },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const mesh of meshes) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        releaseDays(ctx, days);
      },
    };
  },
};
