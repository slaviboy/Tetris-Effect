import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { Fn, attribute, cameraPosition, dFdx, dot, exp, float, fract, length, log2, max, mix, mrt, normalize, positionWorld, sin, smoothstep, sqrt, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, sharedPicture, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { calmNode, distant, gathered, greyOf, held, lightOn, lowMist, mistIn, placeAt, shifted, skyFires, skyLight, spotOf, unrooted, type View } from './nodes';
import { picture } from './pictures';
import { ABSORBS, EYE, EYE_HIGH, FAR, MOST, NEAR, SCALE } from './place';

const schema = z.object({
  /** Light of the whole picture. */
  exposure: z.number().min(0).default(1),
  /** Colours of moss, stones and leaves: 1 as they were scanned. */
  rich: z.number().min(0).default(1.12),
  /** How far a breath of wind moves the leaves (metres). */
  sway: z.number().min(0).default(0.045),
  /** The light that the pool throws back onto the wall and the stela. */
  dance: z.number().min(0).default(0.5),
});
type Params = z.infer<typeof schema>;

const KINDS = ['paint', 'open', 'sun'] as const;
/** `near`: the distances the eye goes by when it moves. `air`: what hangs in the mist, and the light of the old rooms. */
type Maps = Readonly<Record<(typeof KINDS)[number] | 'place' | 'near', Texture>>;

/** How far off the two pictures stand (the world's units straight ahead): the far one behind everything that lives here. */
const DEEP = { far: 1500, near: 96 } as const;
/** Metres straight ahead at which the picture is right when it is not searched, for a graphics card with little time. */
const MIDDLE = { far: 27, near: 11.5 } as const;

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

/** One over the nearest metres straight ahead that a picture holds, by how far down one looks: the ground, or the wall over the pool. */
const nearest = {
  far: (y: F): F => f(max(y.negate().div(EYE_HIGH - 1.1), 1 / 21)),
  near: (): F => f(float(1 / 6.4)),
} as const;

interface Own {
  readonly exposure: F;
  readonly rich: F;
  readonly sway: F;
  readonly dance: F;
  readonly glitter: F;
}

/** One of the pictures in the light of the hour. */
function gateMaterial(air: Air, own: Own, maps: Maps, hanging: Texture | null, which: 'far' | 'near', presence: F, steps: number): MeshBasicNodeMaterial {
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
    // The place itself, as metres from the eye, how far away it is, and how high over the water.
    const at = v3(vec3(x, y, -1).mul(there.ahead));
    const far = f(there.ahead.mul(sqrt(x.mul(x).add(1))));
    const high = f(at.y.add(EYE_HIGH));

    // Leaves move in what wind there is; those beside the stream never rest.
    const beside = f(exp(vec2(at.x.sub(14.6), at.z.add(27)).div(vec2(4.2, 5)).length().pow(2).negate()).mul(u.pour).mul(0.9));
    const blow = f(own.sway.mul(f(u.wind).add(beside)).mul(there.third));
    const slow = v2(vec2(bakedNoise(v3(vec3(at.x.div(2.3).add(t.mul(0.42)), at.y.div(2.6), at.z.div(2.3).add(t.mul(0.25))))), bakedNoise(v3(vec3(at.x.div(2.3).add(t.mul(0.42)), at.y.div(2.6).add(7.7), at.z.div(2.3).add(t.mul(0.25)))))));
    const fast = v2(vec2(bakedNoise(v3(vec3(at.x.div(0.5), at.y.div(0.5).sub(t.mul(0.9)), t.mul(1.3)))), bakedNoise(v3(vec3(at.x.div(0.5).add(3.3), at.y.div(0.5), t.mul(1.15).add(5))))));
    const by = v2(slow.mul(vec2(1, 0.55)).add(fast.mul(0.3)).mul(blow).div(there.ahead));
    const moved = v2(spot.add(vec2(by.x.div(2 * view.side), by.y.div(view.to - view.from).negate())));

    const taken = (map: Texture): V3 => v3(v4(texture(map, moved as V2).level(coarse)).rgb);
    const paint = taken(maps.paint);
    const open = unrooted(taken(maps.open), MOST.open);
    const shone = taken(maps.sun);
    const sun = unrooted(shone, MOST.sun);
    const seen = f(shone.z);
    // Two suns in the mist, and the light of the old rooms.
    const hung = hanging ? v3(v4(texture(hanging, spot).level(float(0))).rgb) : v3(vec3(0, 0, 0));
    const jade = f(hung.z.mul(hung.z).mul(MOST.own));
    const light = lightOn(air, { open, sun, jade });
    let straight = light.straight;
    // The sun on the moving pool runs in bright lines over the stones above it.
    if (which === 'far') {
      const over = f(smoothstep(-0.1, 0.25, high).mul(exp(high.max(0).div(-2.1))).mul(smoothstep(26, 40, far).oneMinus()));
      const lines = gathered(v2(vec2(at.x.mul(1.15).add(at.z.mul(0.4)), high.mul(1.9).sub(t.mul(0.1)))), f(t.mul(1.25)));
      const thrown = f(sun.x.mul(0.35).add(open.x.mul(0.75)).mul(u.morning).add(open.x.mul(0.85).mul(u.late)));
      straight = v3(straight.add(v3(c.key).mul(thrown.mul(lines).mul(over).mul(own.dance))));
    }
    // Leaves that turn catch the light and lose it.
    const turning = f(bakedNoise(v3(vec3(at.x.div(0.34), at.y.div(0.34).add(t.mul(0.6)), t.mul(1.4)))).mul(there.third).mul(f(u.wind).add(beside).add(0.2)).mul(own.glitter).mul(0.36).add(1));
    let out = held(v3(mix(vec3(greyOf(paint)), paint, own.rich).max(0).mul(straight.add(light.other)).mul(turning)));
    const dir = v3(normalize(vec3(x, y, -1)));
    out = distant(air, out, dir, far);
    out = v3(mix(out, mistIn(air, dir).mul(1.08), lowMist(air, x, y, there.ahead).mul(smoothstep(-0.4, 0.15, high))));
    // Close by the water laps at stones and banks: the deeper something lies in it, the less is left of it.
    if (which === 'near') {
      const under = f(bakedNoise(v3(vec3(at.x.mul(0.9), at.z.mul(0.9), t.mul(0.5)))).mul(0.02).sub(high).max(0));
      return vec4(out.mul(exp(vec3(...ABSORBS).mul(under).mul(-4.5))), seen.mul(exp(under.mul(-6.5))));
    }
    // Where the picture ends in the sky its edge is soft: there it takes up what is behind it, the sun and the morning star as well.
    const behind = v3(skyLight(air, dir).add(skyFires(air, dir)));
    out = v3(mix(behind, out, smoothstep(0.15, 0.85, seen)));
    // Light that hangs in the mist before all this; motes and wisps drift through it.
    const wisp = f(bakedNoise(v3(vec3(x.mul(13).add(t.mul(0.05)), y.mul(13).sub(t.mul(0.03)), t.mul(0.06)))).mul(0.42).add(bakedNoise(v3(vec3(x.mul(34).sub(t.mul(0.07)), y.mul(34).add(t.mul(0.02)), t.mul(0.09).add(4)))).mul(0.24)).add(1));
    const shaft = f(hung.x.mul(hung.x).mul(u.gate).mul(1.0).add(hung.y.mul(hung.y).mul(u.morning).mul(2.1)).mul(MOST.air).mul(u.amount.shafts).mul(wisp.max(0.2)));
    out = v3(out.add(v3(c.key).mul(shaft)));
    return vec4(out, seen);
  });
  const shaded = v4(shade());
  const grain = fract(sin(dot(flat, vec2(12.9898, 78.233)).mul(913)).mul(43758.5453)).sub(0.5).mul(0.0016);
  const material = new MeshBasicNodeMaterial();
  material.name = which === 'far' ? 'gate and forest' : 'stela and bank';
  const kept = calmNode(air, v3(normalize(look)));
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(kept).add(grain).max(0)), 1.05).mul(presence), 1);
  material.opacityNode = shaded.a;
  if (which === 'far') {
    material.alphaTest = 0.12;
    // What is brighter than white spreads a little: the sun in the gate, the rooms when they are wide awake.
    material.mrtNode = mrt({ emissive: vec4(v3(shaded.rgb).sub(0.85).max(0).min(1).mul(0.22).mul(presence), 1) });
  } else {
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false;
    material.blending = NormalBlending;
    material.alphaTest = 0.01;
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, shaded.a) });
  }
  material.side = DoubleSide;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** The gate over the carved wall, the temple in the forest and the stela on the bank: two pictures worked out of scans, in which every point keeps its colour, its distance, and how every light of the day and the night falls on it. */
export const gateLayer: ComponentFactory<Params> = {
  type: 'kingdomGate',
  version: 1,
  description: 'The old gate on its carved wall, the fig that holds it, the temple over the forest and the stela on the near bank, lit by moon, dawn, sun and the jade light of its rooms; mist, shafts of sun, leaves that move.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const own = { exposure: floatUniform(p.exposure), rich: floatUniform(p.rich), sway: floatUniform(p.sway * (ctx.quality.reducedMotion ? 0.4 : 1)), dance: floatUniform(p.dance), glitter: floatUniform(1) };
    const presence = floatUniform(1);
    const load = async (name: 'far' | 'near'): Promise<Maps> =>
      Object.fromEntries(
        await Promise.all([
          ...KINDS.map(async (kind) => [kind, await sharedPicture(ctx, air, `${name}-${kind}`, { color: kind === 'paint' })] as const),
          (async () => ['place', await sharedPicture(ctx, air, `${name}-place`, { plain: true })] as const)(),
          (async () => ['near', await picture(ctx, `${name}-near`, { plain: true })] as const)(),
        ]),
      ) as unknown as Maps;
    const [far, near, hanging] = await Promise.all([load('far'), load('near'), sharedPicture(ctx, air, 'air', { plain: true })]);
    const group = new Group();
    group.name = 'gate';
    const steps = ctx.quality.detail === 'low' ? 0 : ctx.quality.detail === 'medium' ? 5 : 8;
    const made = (['far', 'near'] as const).map((which) => {
      const maps = which === 'far' ? far : near;
      const mesh = new Mesh(walls(which === 'far' ? FAR : NEAR, DEEP[which]), gateMaterial(air, own as unknown as Own, maps, which === 'far' ? hanging : null, which, f(presence), steps));
      mesh.position.set(...EYE);
      mesh.frustumCulled = false;
      // The far one after everything that stands near, before the sky; the near one over both and over the water, before all that glows.
      mesh.renderOrder = which === 'far' ? 800 : -20;
      mesh.name = which === 'far' ? 'gate and forest' : 'stela and bank';
      group.add(mesh);
      return { mesh, maps };
    });
    return {
      object: group,
      reactive: { exposure: own.exposure, sway: own.sway, dance: own.dance, glitter: own.glitter },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const { mesh, maps } of made) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          // The others belong to several layers and go with the last of them.
          maps.near.dispose();
        }
        releaseAir(ctx, air);
      },
    };
  },
};
