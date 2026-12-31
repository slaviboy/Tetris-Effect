import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { Fn, atan, cameraPosition, dFdx, dot, exp, float, fract, fwidth, length, log2, max, mix, mrt, normalize, positionWorld, reflect, sin, smoothstep, sqrt, uv, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@game/sdk';
import { BREATHS, airOf, f, releaseAir, sharedPicture, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { foldedSky } from './folds';
import { calmNode, distant, frontSpot, greyOf, held, nearestAt, plainAt, roundSpot, unrooted } from './nodes';
import { EYE, MOST, OVER, VIEWS } from './place';

const RAD = Math.PI / 180;

const schema = z.object({
  /** Light of land and lake together. */
  exposure: z.number().min(0).default(1),
  /** Colours of the land: 1 as it was photographed. */
  rich: z.number().min(0).default(1.14),
  /** How strongly the lake mirrors, how much the wind roughens it, and the glitter under moon and sun. */
  mirror: z.number().min(0).default(1),
  waves: z.number().min(0).default(1),
  glitter: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

/** How far away the picture ahead stands (metres straight ahead), the band that is the rest of the horizon, and how far down both go on as plain water. */
const DEEP = 1500;
const ROUND = 2140;
const DOWN = -3;

/** `paint`: colours; `open`: the light of sky, dawn and the high moon; `sun`: of three suns; `last`: what is land at all, the fourth sun, the low moon; `place`: how far away. */
const KINDS = ['paint', 'open', 'sun', 'last', 'place'] as const;
type Maps = Readonly<Record<(typeof KINDS)[number], Texture>>;

/** A flat sheet ahead, or the rest of the circle as a band: corners with their place in the picture. */
function sheet(front: boolean): BufferGeometry {
  const [across, down] = front ? [24, 16] : [120, 10];
  const view = front ? VIEWS.ahead : VIEWS.around;
  const [at, spot, index]: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j <= down; j++) {
    // The last row lies far below the picture, where there is only water.
    const y = j === down ? DOWN : view.to - (j / (down - 1)) * (view.to - view.from);
    const v = (view.to - y) / (view.to - view.from);
    for (let i = 0; i <= across; i++) {
      const t = i / across;
      if (front) {
        at.push((t * 2 - 1) * VIEWS.ahead.side * DEEP, y * DEEP, -DEEP);
        spot.push(t, v);
      } else {
        // From just inside the right edge of the picture ahead, round behind the viewer, to its left edge.
        const edge = Math.atan(VIEWS.ahead.side) / RAD - 0.3;
        const side = edge + t * (360 - 2 * edge);
        at.push(Math.sin(side * RAD) * ROUND, y * ROUND, -Math.cos(side * RAD) * ROUND);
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
  readonly rich: F;
  readonly mirror: F;
  readonly waves: F;
  readonly glitter: F;
}

/** What of a picture is land, and its colour in the light of the hour. */
function landIn(air: Air, own: Own, maps: Maps, spot: V2, level: F): { readonly color: V3; readonly cover: F } {
  const { u } = air;
  const c = u.color;
  const last = plainAt(maps.last, spot, level);
  const [open, sun, late] = [unrooted(plainAt(maps.open, spot, level), MOST.open), unrooted(plainAt(maps.sun, spot, level), MOST.sun), unrooted(last, MOST.sun)];
  const suns = v4(u.suns);
  let light = v3(v3(c.fill).mul(open.x).add(v3(c.dawn).mul(open.y)));
  light = v3(light.add(v3(c.moon).mul(open.z.mul(u.moons.x).add(late.z.mul(u.moons.y)))));
  light = v3(light.add(v3(c.key).mul(dot(sun, suns.xyz).add(late.y.mul(suns.w)))));
  const paint = plainAt(maps.paint, spot, level);
  // By the light of the moon an eye hardly sees colours.
  const rich = f(own.rich.mul(smoothstep(0.02, 0.5, u.hour).mul(0.55).add(0.45)));
  return { color: held(v3(mix(vec3(greyOf(paint)), paint, rich).max(0).mul(light))), cover: f(last.x) };
}

/** The crater and its lake: where the picture shows no land under the horizon, there is water. */
function shoreMaterial(air: Air, own: Own, maps: Maps, mirrored: Maps, shallows: Texture | null, front: boolean, presence: F, fine: boolean): MeshBasicNodeMaterial {
  const { u } = air;
  const c = u.color;
  const t = f(u.time);
  const flat = v2(uv());
  const view = front ? VIEWS.ahead : VIEWS.around;
  const mirror = front ? VIEWS.below : VIEWS.under;
  // How many of the picture's points fall on one of the screen: which of its smaller copies is the right one.
  const coarse = f(log2(max(length(dFdx(flat).mul(vec2(view.wide, view.high))), 0.01)).sub(0.3).max(0));
  const look = v3(positionWorld.sub(cameraPosition));
  const shade = Fn(() => {
    const dir = v3(normalize(look));
    const level = f(length(dir.xz).max(1e-3));
    /** Up for a metre along the ground. */
    const rise = f(dir.y.div(level));
    const ahead = f(dir.z.negate().max(1e-3));
    const turnOf = (d: V3): F => f(atan(d.x, d.z.negate()).div(Math.PI * 2).add(0.5));
    const spot = front ? frontSpot('ahead', f(dir.x.div(ahead)), f(dir.y.div(ahead))) : roundSpot('around', turnOf(dir), rise);

    // ---- the land
    const land = landIn(air, own, maps, spot, coarse);
    const there = nearestAt(maps.place, spot, [1 / view.wide, 1 / view.high]);
    const far = f(front ? there.mul(level.div(ahead)) : there);
    const shore = distant(air, land.color, dir, far);

    // ---- the lake: where one looks onto it, metres from the point under the viewer
    const down = f(rise.negate().max(0.055));
    const metres = f(float(OVER).div(down));
    const at = v2(dir.xz.div(level).mul(metres));
    /** Metres of water in one point of the screen: what is smaller cannot be drawn. */
    const pixel = f(metres.mul(metres).div(OVER).mul(fwidth(rise)));
    const noise = (long: number, wide: number, speed: number, k: number): F => f(bakedNoise(v3(vec3(at.x.div(wide).add(t.mul(speed)), at.y.div(long).sub(t.mul(speed * 1.7)), t.mul(speed * 2.3).add(k)))).mul(smoothstep(long * 0.16, long * 0.6, pixel).oneMinus()));
    // Wind touches it in patches; between them it is a mirror. Every landing sends a breath of it over the lake.
    const patches = f(noise(1500, 900, 0.008, 1.7).mul(0.75).add(noise(460, 330, 0.018, 5.1).mul(0.36)).add(noise(140, 120, 0.04, 8.4).mul(0.2)));
    let ruffled = f(smoothstep(-0.3, 0.55, patches.add(u.wind.sub(0.4).mul(1.3))));
    let lean = v2(vec2(0, 0));
    for (let i = 0; i < BREATHS.most; i++) {
      const b = v4(u.breaths.element(i));
      const from = v2(at.sub(vec2(b.z, -BREATHS.ahead)));
      const away = f(length(from).max(1));
      // A few swells side by side, softer to the front than behind; they get wider on their way.
      const wide = f(b.x.mul(0.05).add(70));
      const off = f(away.sub(b.x).div(wide));
      const packet = f(exp(off.mul(off).mul(mix(float(0.22), 1.1, smoothstep(-0.3, 0.3, off))).negate()).mul(b.y));
      const swell = f(sin(off.mul(3.1)).mul(packet).mul(smoothstep(wide.mul(0.5), wide.mul(1.6), pixel).oneMinus()));
      lean = v2(lean.add(from.div(away).mul(swell.mul(0.062))));
      ruffled = f(ruffled.add(packet.mul(0.6)));
    }
    ruffled = f(ruffled.min(1.25).mul(own.waves));
    // What of the waves is large enough to be seen.
    const small = f(ruffled.mul(0.8).add(0.2).mul(own.waves));
    const ripple = v2(vec2(noise(70, 150, 0.03, 2.2), noise(70, 150, 0.03, 11.3)).mul(0.009).add(fine ? vec2(noise(24, 46, 0.07, 4.4), noise(24, 46, 0.07, 13.9)).mul(0.011) : vec2(0, 0)));
    lean = v2(lean.add(ripple.mul(small)));
    const normal = v3(normalize(vec3(lean.x.negate(), 1, lean.y.negate())));

    // What stands behind the lake, as its water mirrors it: seen from the eye's own image under the water.
    const thrown = v3(reflect(dir, normal));
    // The waves one cannot see throw back what stands a little higher, and mix it from top to bottom.
    const tilted = (by: number): V3 => v3(normalize(vec3(thrown.x, thrown.y.max(0.02).add(ruffled.mul(0.8).add(0.2).mul(by)), thrown.z)));
    const mirrorOf = (d: V3): V2 => {
      const deep = f(d.z.negate().max(1e-3));
      return front ? frontSpot('below', f(d.x.div(deep)), f(d.y.div(deep))) : roundSpot('under', turnOf(d), f(d.y.div(length(d.xz).max(1e-3))));
    };
    const still = v3(vec3(dir.x, down.mul(level), dir.z));
    const under = mirrorOf(still);
    const seen = nearestAt(mirrored.place, under, [1 / mirror.wide, 1 / mirror.high]);
    // Close to a shore its image hardly moves with the waves: a bent ray gets no further than to the shore.
    const own_ = f(front ? metres.mul(ahead).div(level) : metres);
    const free = f(mix(float(1), float(1).sub(own_.div(seen)).clamp(0.03, 1), smoothstep(0.1, 0.6, plainAt(mirrored.last, under).x)));
    const soft = f(coarse.add(ruffled.mul(free).mul(1.5)));
    const heaven = foldedSky(air, tilted(0.04), { fine: false }).color;
    const looks = (fine ? [0, 0.03, 0.066, 0.11] : [0.035]).map((by) => landIn(air, own, mirrored, v2(mix(under, mirrorOf(tilted(by)), free)), soft));
    const share = 1 / looks.length;
    const [mirrorCover, mirrorLand] = looks.reduce<readonly [F, V3]>(([cover, color], l) => [f(cover.add(l.cover.mul(share))), v3(color.add(l.color.mul(l.cover.mul(share))))], [f(float(0)), v3(vec3(0, 0, 0))]);
    const above = v3(mix(heaven, distant(air, v3(mirrorLand.div(mirrorCover.max(0.01))), dir, seen), smoothstep(0.02, 0.98, mirrorCover)));

    // Its own colour: clear water, blue where it is deep, green over the shallows; brighter where the light falls in steeply.
    const shoal = shallows ? f(plainAt(shallows, v2(spot.add(lean.mul(0.12)))).x) : f(float(0));
    const body = v3(mix(c.deep, c.shallow, shoal.mul(0.85).min(1)).mul(patches.mul(0.1).add(1)));
    const facing = f(dot(dir, normal).negate().clamp(0.02, 1));
    const shown = f(facing.oneMinus().pow(5).mul(0.96).add(0.03).mul(ruffled.mul(-0.22).add(1)).mul(own.mirror).min(1));
    let water = v3(mix(body, above, shown));
    // Where the wind ruffles it, it is a shade darker or brighter than the mirror beside it.
    water = v3(water.mul(ruffled.mul(-0.1).add(1.04)));

    // The way of light under moon and sun: every small wave that leans the right way flashes.
    const near = f(sqrt(metres).mul(0.02));
    const grid = v2(vec2(atan(dir.x, ahead).mul(330), rise.mul(900)).mul(near));
    const flash = f(bakedNoise(v3(vec3(grid.x, grid.y.add(t.mul(0.5)), t.mul(1.25)))).mul(0.62).add(bakedNoise(v3(vec3(grid.x.mul(1.9).add(3.7), grid.y.mul(1.7).sub(t.mul(0.4)), t.mul(1.9).add(6.1)))).mul(0.5)));
    const sparks = f(smoothstep(-0.3, 0.7, flash).pow(1.7).mul(1.9).add(0.22));
    const way = (to: V3, strength: V3, least: number): V3 => {
      const half = v3(normalize(to.sub(dir)));
      const slope = f(half.x.mul(half.x).add(half.z.mul(half.z)).div(half.y.mul(half.y).max(1e-4)));
      const spread = f(ruffled.mul(0.0032).add(least));
      return v3(strength.mul(exp(slope.div(spread.mul(-2))).div(spread.mul(170).add(0.18))));
    };
    const moonHigh = f(smoothstep(0.2, 3, u.moonHigh));
    let glints = way(v3(u.moon), v3(v3(c.moon).mul(moonHigh)), 0.0011);
    if (!front) glints = v3(glints.add(way(v3(u.sun), v3(v3(c.key).mul(0.5).mul(smoothstep(0.5, 3, u.sunHigh))), 0.0011)));
    const glitter = v3(glints.mul(sparks).mul(own.glitter).mul(0.42).mul(shoal.oneMinus()));
    water = distant(air, held(water, 0.8, 0.3), dir, f(metres.mul(0.6)));
    water = v3(water.add(glitter));

    const wet = f(smoothstep(0.056, 0.06, rise.negate()));
    const cover = f(smoothstep(0.04, 0.96, land.cover));
    const out = v3(mix(shore, water, wet.mul(cover.oneMinus())));
    return vec4(out, max(cover, wet));
  });
  const shaded = v4(shade());
  const grain = fract(sin(dot(flat, vec2(12.9898, 78.233)).mul(913)).mul(43758.5453)).sub(0.5).mul(0.0011);
  const material = new MeshBasicNodeMaterial();
  material.name = front ? 'the lake ahead' : 'the lake around';
  const kept = calmNode(air, v3(normalize(look)));
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(kept).add(grain).max(0)), 1.05).mul(presence), 1);
  material.opacityNode = shaded.a;
  material.mrtNode = mrt({ emissive: vec4(v3(shaded.rgb).sub(0.85).max(0).min(1).mul(0.3).mul(presence), shaded.a) });
  material.side = front ? DoubleSide : BackSide;
  // The edge of the land lies softly before the sky, so it is drawn after it, and after the stars.
  material.transparent = true;
  material.blending = NormalBlending;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** Crater Lake and its rim: pictures worked out of the survey's heights, photographs and trees, in which every point keeps its colour, its distance, and how every light of that morning falls on it; and the lake, worked out live. */
export const shoreLayer: ComponentFactory<Params> = {
  type: 'foldedShore',
  version: 1,
  description: 'Crater Lake with Wizard Island and the western rim, lit by the moon, the dawn and the first sun; the lake mirrors them and the folded sky, and every landing sends a breath of wind over it.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const calm = ctx.quality.reducedMotion;
    const own = { exposure: floatUniform(p.exposure), rich: floatUniform(p.rich), mirror: floatUniform(p.mirror), waves: floatUniform(p.waves * (calm ? 0.7 : 1)), glitter: floatUniform(p.glitter) };
    const presence = floatUniform(1);
    const load = async (name: keyof typeof VIEWS): Promise<Maps> => {
      const round = name === 'around' || name === 'under';
      return Object.fromEntries(await Promise.all(KINDS.map(async (kind) => [kind, await sharedPicture(ctx, air, `${name}-${kind}`, { color: kind === 'paint', round, plain: kind === 'place' })] as const))) as unknown as Maps;
    };
    const [ahead, around, below, under, shallows] = await Promise.all([load('ahead'), load('around'), load('below'), load('under'), sharedPicture(ctx, air, 'shallows')]);
    const fine = ctx.quality.detail !== 'low';
    const group = new Group();
    group.name = 'shore';
    const meshes = [true, false].map((front) => {
      const mesh = new Mesh(sheet(front), shoreMaterial(air, own as unknown as Own, front ? ahead : around, front ? below : under, front ? shallows : null, front, f(presence), fine));
      mesh.position.set(...EYE);
      mesh.frustumCulled = false;
      mesh.renderOrder = -28;
      mesh.name = mesh.material.name;
      group.add(mesh);
      return mesh;
    });
    return {
      object: group,
      reactive: { exposure: own.exposure, mirror: own.mirror, waves: own.waves, glitter: own.glitter },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const mesh of meshes) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        releaseAir(ctx, air);
      },
    };
  },
};
