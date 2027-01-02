import { BufferAttribute, DoubleSide, Group, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, Vector4, type Texture } from 'three/webgpu';
import { Fn, cameraPosition, exp, float, instanceIndex, mix, mrt, normalize, positionGeometry, positionWorld, select, smoothstep, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { flipbook, floatUniform, z, type ComponentFactory, type EnvironmentContext } from '@game/sdk';
import { airOf, f, mistyOf, releaseAir, v2, v3, v4, type Air, type F, type Misty, type V3 } from './air';
import { CLOUDS, pictureOf, spreadOf, thereOf, type Burst, type Kind } from './bombs';
import { ease, lerp } from './hours';
import { airLight, blazeOf, calmNode, filmed, heat, skyLight, unburned, unlit } from './nodes';
import { picture } from './pictures';
import { EYE, SHEETS } from './place';

/**
 * The clouds of the bombs. Each is a hot ball of gas that was simulated as a fluid (`scripts/fluid.ts`): it rises, rolls
 * into a ring, draws the dust up after it into a stem, spreads and cools. The sheets keep how it burns from inside and how
 * light falls on it; here it burns, and the sun, the sky, the fires and the other bomb light it.
 */

const RAD = Math.PI / 180;
/** How far away the clouds are drawn (the world's units straight ahead): behind the city, before the sky. */
const DEEP = 1240;

interface Sheets {
  readonly main: Texture;
  readonly moves: Texture;
  readonly more: Texture;
}
export async function sheetsOf(ctx: EnvironmentContext, name: 'great' | 'other' | 'column'): Promise<Sheets> {
  const [main, moves, more] = await Promise.all([picture(ctx, name, { plain: true }), picture(ctx, `${name}-moves`, { plain: true }), picture(ctx, `${name}-more`, { plain: true })]);
  return { main, moves, more };
}

/** Quads with their foot at y 0 and their top at y 1, from x 0 to 1. */
export function quads(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

/**
 * How brightly a cloud glows from inside. The pictures cool by themselves, from white to red; what is white hot at first is
 * held back, or nothing would be seen of how it rolls. When it is old it goes out.
 */
export function glowOf(age: number, gentle: boolean): number {
  const t = Math.max(0, age);
  const up = 0.35 + 0.65 * (1 - Math.exp(-2.2 * (t / (gentle ? 2.4 : 1.1)) ** 2));
  const white = lerp(0.3, 0.13, ease(0, 1.5, t));
  return up * lerp(white, 1.5, ease(1.2, 14, t)) * (1 - 0.94 * ease(24, 74, t)) * (gentle ? 0.7 : 1);
}

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** How bright they burn from inside, and how much of the light round them they give back. */
  fire: z.number().min(0).default(1),
  lit: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

interface Cloud {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  show(bursts: readonly Burst[], gentle: boolean): void;
  dispose(): void;
}

function cloudMesh(air: Air, p: Params, own: { readonly exposure: F; readonly fire: F; readonly lit: F }, kind: Kind, slots: number, sheets: Sheets, misty: Misty, presence: F): Cloud {
  const { u } = air;
  const c = u.color;
  const sheet = SHEETS[kind];
  const tall = (sheet.across * sheet.high) / sheet.wide;
  /** Where its foot stands (across for a metre ahead), how large it is, which picture it shows, how much of it is there. */
  const spots = Array.from({ length: slots }, () => new Vector4(0, 0, 0, 0));
  /** How bright it burns, whether it is turned round, how far it has spread, how far the wind has bent it. */
  const looks = Array.from({ length: slots }, () => new Vector4(0, 0, 1, 0));
  const spot = v4(uniformArray(spots, 'vec4').element(instanceIndex));
  const look = v4(uniformArray(looks, 'vec4').element(instanceIndex));
  const g = v2(positionGeometry.xy);
  const h = f(g.y.mul(tall).add(sheet.low));
  const px = f(spot.x.add(g.x.sub(0.5).mul(sheet.across).mul(look.z).add(look.w.mul(h).mul(h)).mul(spot.y)));
  const py = f(h.mul(spot.y).mul(mix(float(1), look.z, 0.4)));
  const material = new MeshBasicNodeMaterial();
  material.name = `bomb: ${kind}`;
  material.positionNode = v3(vec3(px, py, -1).mul(DEEP).add(vec3(...EYE)));
  const at = v2(varying(vec2(mix(g.x, g.x.oneMinus(), look.y), g.y.oneMinus())));
  const mine = v4(varying(vec4(spot.z, spot.w, look.x, py)));
  const dir = v3(normalize(positionWorld.sub(cameraPosition)));
  const shade = Fn(() => {
    const flip = flipbook(sheet, f(mine.x), at, [sheet.wide / 2, sheet.high / 2], { map: sheets.moves, most: sheet.way });
    const [main, moves, more] = [flip.read(sheets.main), flip.read(sheets.moves), flip.read(sheets.more)];
    const cover = f(main.b);
    const burning = heat(f(unburned(f(main.r)).mul(mine.z).mul(own.fire).mul(p.fire)));
    const [side, open, ground] = [unlit(f(main.g)), unlit(f(moves.b)), unlit(f(more.r))];
    // Dust is brown, what has burned is grey.
    const smoke = v3(mix(vec3(0.6, 0.55, 0.53), vec3(0.62, 0.47, 0.36), more.g));
    let light = v3(v3(c.sun).mul(side).mul(u.shares.x.add(u.shares.y)).mul(0.27));
    light = v3(light.add(v3(c.sky).mul(open).mul(0.95)).add(v3(c.below).mul(ground).mul(1.3)));
    light = v3(light.add(blazeOf(air, 0).add(blazeOf(air, 1)).mul(side.mul(0.014).add(ground.mul(0.012)))));
    light = v3(light.mul(smoke).mul(own.lit).add(burning));
    // Its foot stands in the smoke of the city.
    const clear = f(exp(exp(f(mine.w).max(0).mul(-20)).mul(0.9).add(0.1).mul(f(u.amount.storm).mul(1.6).add(1)).negate()));
    const level = v3(normalize(vec3(dir.x, 0.03, dir.z)));
    const shown = v3(mix(skyLight(air, level), light.div(cover.max(0.05)), clear).add(airLight(air, misty, dir)));
    return vec4(shown, cover.mul(mine.y));
  });
  const shaded = v4(shade());
  const color = v3(filmed(v3(v3(shaded.rgb).mul(own.exposure).mul(calmNode(air, dir)))).max(0).mul(presence));
  material.colorNode = vec4(color, 1);
  material.opacityNode = select(shaded.a.greaterThan(0.003), shaded.a, 0);
  // Only what burns shines beyond its edge, and softly.
  material.mrtNode = mrt({ emissive: vec4(color.mul(smoothstep(0.5, 1.1, color.r)).mul(shaded.a).mul(0.14), 1) });
  material.transparent = true;
  material.blending = NormalBlending;
  material.side = DoubleSide;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  const mesh = new Mesh(quads(slots), material);
  mesh.frustumCulled = false;
  mesh.name = `bombs: ${kind}`;
  return {
    mesh,
    show(bursts, gentle) {
      // The farthest first.
      const mineNow = bursts.filter((b) => b.there).sort((a, b) => b.far - a.far || b.age - a.age).slice(-slots);
      for (let k = 0; k < slots; k++) {
        const b = mineNow[k];
        if (!b) {
          spots[k]!.set(0, 0, 0, 0);
          continue;
        }
        const size = Math.tan(b.tall * RAD) / Math.cos(b.side * RAD);
        spots[k]!.set(Math.tan(b.side * RAD), size, pictureOf(b.age, sheet), thereOf(b.age) * ease(0, 1, b.left));
        looks[k]!.set(glowOf(b.age, gentle) * (b.kind === 'great' ? 1 : 0.8 + 0.5 * b.strength), b.turned ? 1 : 0, spreadOf(b.age), 0.16 * ease(18, 110, b.age));
      }
      mesh.visible = mineNow.length > 0;
      mesh.geometry.instanceCount = Math.max(1, mineNow.length);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      for (const map of Object.values(sheets) as Texture[]) map.dispose();
    },
  };
}

/** The mushroom clouds beyond the skyline. */
export const cloudLayer: ComponentFactory<Params> = {
  type: 'skylineBombs',
  version: 1,
  description: 'The mushroom clouds beyond the skyline: simulated balls of fire that rise, roll and cool, lit from inside, by the sun and by each other.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const own = { exposure: floatUniform(p.exposure), fire: floatUniform(1), lit: floatUniform(p.lit) };
    const presence = floatUniform(1);
    // A card with little memory has one cloud for all of them.
    const small = ctx.quality.detail === 'low';
    const misty = await mistyOf(ctx, air);
    const kinds: readonly Kind[] = small ? ['other'] : ['other', 'great'];
    const clouds = await Promise.all(kinds.map(async (kind) => cloudMesh(air, p, own as unknown as Record<'exposure' | 'fire' | 'lit', F>, kind, small || kind === 'other' ? CLOUDS : 2, await sheetsOf(ctx, kind), misty, f(presence))));
    const group = new Group();
    group.name = 'bombs';
    for (const [k, cloud] of clouds.entries()) {
      cloud.mesh.renderOrder = -92 + k;
      group.add(cloud.mesh);
    }
    const show = (): void => {
      const gentle = ctx.quality.reducedMotion || ctx.uniforms.flashLimit.value < 0.5;
      for (const [k, cloud] of clouds.entries()) cloud.show(air.bombs.all.filter((b) => small || b.kind === kinds[k]), gentle);
    };
    show();
    return {
      object: group,
      reactive: { exposure: own.exposure, fire: own.fire, lit: own.lit },
      update() {
        show();
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const cloud of clouds) cloud.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};

/** Light on a puff of smoke of the city: its own fire below it, the sun, the sky, a bomb. */
export const smokeLight = (air: Air, side: F, open: F, ground: F, fire: V3): V3 => {
  const { u } = air;
  const c = u.color;
  const sun = v3(v3(c.sun).mul(side).mul(u.shares.x.add(u.shares.y)).mul(0.2));
  const bombs = v3(blazeOf(air, 0).add(blazeOf(air, 1)).mul(side.mul(0.02).add(open.mul(0.012))));
  return v3(sun.add(v3(c.sky).mul(open).mul(0.75)).add(fire.mul(ground)).add(bombs));
};
