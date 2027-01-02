import { AdditiveBlending, BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, type InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { Fn, attribute, cameraPosition, exp, float, fract, max, mix, mrt, normalize, positionGeometry, positionWorld, select, sin, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, flipbook, floatUniform, paintedView, pixelSize, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, sharedMap, v2, v3, v4, type F, type V3 } from './air';
import { quads, sheetsOf, smokeLight } from './clouds';
import { FLAMES, calmNode, filmed, firesAt, flickerAt, heat, shone, skyLight, unlit } from './nodes';
import { picture } from './pictures';
import { BURNS, CITY, EYE, FIRES, HIGH, REACH, SHEETS, type Fire } from './place';

/**
 * What burns in the city: flames in the ruins, columns of smoke that the wind bends, and sparks. Both are simulated
 * pictures; every one of them stands where its light was drawn from, and is hidden by what stands before it.
 */

const VIEW = paintedView(CITY, { eye: EYE, reach: REACH });
const RAD = Math.PI / 180;

/** Metres from which on nothing hides the smoke any more. */
const NEAR = 420;

interface Stand {
  /** Metres from the eye: to the right, ahead, over the eye; where its foot is. */
  readonly at: readonly [x: number, y: number, z: number];
  readonly tall: number;
  /** Which of its pictures it starts with (0..1), how fast, and how much of it is there. */
  readonly from: number;
  readonly pace: number;
  readonly much: number;
}

const ALL: readonly Fire[] = [...FIRES.left, ...FIRES.right];
/** Smoke over the larger fires, and over some beyond the skyline that nobody sees. Where the bombs go off it stays low: nothing stands before them. */
function columns(): Stand[] {
  const lot = seeded(611);
  const stage = (x: number, y: number): boolean => Math.abs(Math.abs(Math.atan2(x, y) / RAD) - 27.3) < 8.5;
  const here = ALL.filter((x) => x.size > 1.25).map(({ at, size }): Stand => {
    const full = 13 + 25 * size * (0.85 + 0.3 * lot());
    const low = stage(at[0], at[1]);
    return { at: [at[0], at[1], at[2]], tall: low ? Math.min(full, 0.085 * at[1] - at[2]) : full, from: lot(), pace: 0.75 + 0.35 * lot(), much: at[1] < 140 ? 0.5 : low ? 0.6 : 0.8 };
  });
  const far = ([[-1120, 1290, 330], [-1560, 1620, 420], [-980, 2400, 190], [-690, 2000, 400], [520, 1500, 330], [1230, 1420, 340], [1900, 2050, 470], [330, 2300, 300], [-300, 1900, 240], [1010, 2100, 150]] as const).map(([x, y, tall]): Stand => ({ at: [x, y, -HIGH], tall, from: lot(), pace: 0.45 + 0.2 * lot(), much: 0.75 }));
  return [...here, ...far].sort((a, b) => b.at[1] - a.at[1]);
}
/** Flames where the light comes from, and small ones in the ruins round them. */
function flames(): Stand[] {
  const lot = seeded(613);
  const out: Stand[] = [];
  for (const { at, size } of ALL) {
    out.push({ at: [at[0], at[1] - 0.5, at[2] - 0.5], tall: 5.4 * size, from: lot(), pace: 0.85 + 0.25 * lot(), much: 1 });
    for (let k = 0; k < 3; k++) out.push({ at: [at[0] + (lot() - 0.5) * 8 * size, at[1] + (lot() - 0.3) * 4 * size, at[2] - 0.3 * size], tall: (1.6 + 2 * lot()) * size, from: lot(), pace: 1 + 0.5 * lot(), much: 0.9 });
  }
  return out;
}

/** Where each stands, as numbers of the quads' own. */
function standing(stands: readonly Stand[]): InstancedBufferGeometry {
  const g = quads(stands.length);
  g.setAttribute('standAt', new InstancedBufferAttribute(Float32Array.from(stands.flatMap((s) => [s.at[0], s.at[2], -s.at[1], s.tall])), 4));
  g.setAttribute('standHow', new InstancedBufferAttribute(Float32Array.from(stands.flatMap((s) => [s.from, s.pace, s.much])), 3));
  return g;
}

interface Billboard {
  /** The corner of the sheet's picture, from its upper left; the place there (metres from the eye), and the numbers of the stand. */
  readonly corner: ReturnType<typeof v2>;
  readonly at: V3;
  readonly foot: V3;
  readonly how: V3;
}
/** A picture that stands upright at a place and is bent by the wind. */
function upright(material: MeshBasicNodeMaterial, sheet: { readonly across: number; readonly low: number; readonly wide: number; readonly high: number }, tallBy: (foot: V3) => F, bend: F): Billboard {
  const stand = v4(attribute<'vec4'>('standAt', 'vec4'));
  const how = v3(attribute<'vec3'>('standHow', 'vec3'));
  const foot = v3(stand.xyz);
  const g = v2(positionGeometry.xy);
  const tall = f(stand.w.mul(tallBy(foot)));
  const h = f(g.y.mul((sheet.across * sheet.high) / sheet.wide).add(sheet.low));
  const at = v3(foot.add(vec3(g.x.sub(0.5).mul(sheet.across).add(bend.mul(h).mul(h)).mul(tall), h.mul(tall), 0)));
  material.positionNode = VIEW.toWorld(at);
  return { corner: v2(varying(vec2(g.x, g.y.oneMinus()))), at: v3(varying(at)), foot: v3(varying(foot)), how: v3(varying(how)) };
}

const smokeSchema = z.object({
  exposure: z.number().min(0).default(1),
  /** How thick the smoke is. */
  thick: z.number().min(0).max(1).default(0.8),
  /** Pictures a second. */
  pace: z.number().positive().default(4.6),
});

/** The columns of smoke. */
export const smokeLayer: ComponentFactory<z.infer<typeof smokeSchema>> = {
  type: 'skylineSmoke',
  version: 1,
  description: 'Columns of simulated smoke over what burns in the ruins and beyond the skyline, bent by the wind, lit by their own fire, the sun and the bombs.',
  schema: smokeSchema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { exposure: floatUniform(p.exposure), thick: floatUniform(p.thick) };
    const presence = floatUniform(1);
    const [sheets, place] = await Promise.all([sheetsOf(ctx, 'column'), sharedMap(ctx, air, 'place')]);
    const sheet = SHEETS.column;
    const material = new MeshBasicNodeMaterial();
    material.name = 'smoke columns';
    const spot = upright(material, sheet, () => f(float(1)), f(f(u.amount.wind).mul(0.24).add(f(u.gust).mul(0.3)).add(0.05)));
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const shade = Fn(() => {
      const now = f(f(u.time).mul(p.pace).mul(spot.how.y).add(spot.how.x.mul(sheet.frames)));
      const flip = flipbook(sheet, now, spot.corner, [sheet.wide / 2, sheet.high / 2], { map: sheets.moves, most: sheet.way });
      const [main, moves, more] = [flip.read(sheets.main), flip.read(sheets.moves), flip.read(sheets.more)];
      const cover = f(main.b);
      // What burns at its foot lights it from below; higher up that is soon lost.
      const h = f(spot.corner.y.oneMinus());
      const fire = v3(vec3(...FLAMES).mul(firesAt(air, spot.foot.x)).mul(flickerAt(air, spot.foot)).mul(float(1.5).div(h.mul(5.5).pow(2).add(1))));
      const light = v3(smokeLight(air, unlit(f(main.g)), unlit(f(moves.b)), unlit(f(more.r)), fire).mul(vec3(0.5, 0.47, 0.46)));
      const far = f(spot.foot.z.negate());
      const clear = f(exp(far.div(u.amount.clear).mul(0.85).negate()));
      const level = v3(normalize(vec3(dir.x, 0.03, dir.z)));
      const shown = v3(mix(skyLight(air, level), light.div(cover.max(0.05)), clear));
      // Towards its top it is lost in the sky, and rain washes it out of the air.
      const fades = f(smoothstep(1, 0.5, h).mul(smoothstep(0, smoothstep(300, 900, far).mul(0.16).add(0.02), h)));
      // Only what is near hides it: a tower in the haze that cut a hole into it would look like one.
      const hidden = VIEW.shows(place, v3(spot.at.mul(float(NEAR).div(far).min(1))), f(far.min(NEAR).mul(0.05).add(3)));
      const washed = f(f(u.rain).mul(0.34).oneMinus().max(0.4));
      return vec4(shown, cover.mul(fades).mul(spot.how.z).mul(own.thick).mul(hidden).mul(washed));
    });
    const shaded = v4(shade());
    material.colorNode = vec4(filmed(v3(v3(shaded.rgb).mul(own.exposure).mul(calmNode(air, dir)))).max(0).mul(presence), 1);
    material.opacityNode = select(shaded.a.greaterThan(0.004), shaded.a, 0);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
    material.transparent = true;
    material.blending = NormalBlending;
    material.side = DoubleSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    const all = columns();
    const mesh = new Mesh(standing(ctx.quality.detail === 'low' ? all.slice(-9) : all), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -58;
    mesh.name = 'smoke columns';
    return {
      object: mesh,
      reactive: { exposure: own.exposure, thick: own.thick },
      setPresence(v) {
        presence.value = v;
        mesh.visible = v > 1e-3;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        for (const map of Object.values(sheets) as Texture[]) map.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};

/** Sparks out of the fires: a place, a beginning and a way of its own for each. */
function sparks(count: number): InstancedBufferGeometry {
  const lot = seeded(617);
  const weights = ALL.map(({ size, at }) => size ** 1.2 * (at[1] < 200 ? 1 : 0.35));
  const all = weights.reduce((a, b) => a + b, 0);
  const [from, own]: [number[], number[]] = [[], []];
  for (let k = 0; k < count; k++) {
    let r = lot() * all;
    let i = 0;
    while (i < ALL.length - 1 && (r -= weights[i]!) > 0) i++;
    const { at, size } = ALL[i]!;
    from.push(at[0] + (lot() - 0.5) * 3.2 * size, at[2] + 0.6 * size, -at[1], size);
    own.push(lot(), lot(), lot(), lot());
  }
  const g = quads(count);
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
  g.setAttribute('sparkFrom', new InstancedBufferAttribute(Float32Array.from(from), 4));
  g.setAttribute('sparkOwn', new InstancedBufferAttribute(Float32Array.from(own), 4));
  return g;
}

const fireSchema = z.object({
  exposure: z.number().min(0).default(1),
  pace: z.number().positive().default(17),
  sparks: z.number().int().min(0).max(4000).default(1300),
});

/** Flames and sparks. */
export const fireLayer: ComponentFactory<z.infer<typeof fireSchema>> = {
  type: 'skylineFires',
  version: 1,
  description: 'Simulated flames in the ruins and the sparks that rise from them; on the side where a piece lands they leap up.',
  schema: fireSchema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const own = { exposure: floatUniform(p.exposure), sparks: floatUniform(1) };
    const presence = floatUniform(1);
    const [sheet_, place] = await Promise.all([picture(ctx, 'flames', { plain: true }), sharedMap(ctx, air, 'place')]);
    const sheet = SHEETS.flames;
    const group = new Group();
    group.name = 'fires';
    const slow = ctx.quality.reducedMotion ? 0.5 : 1;

    const burning = new MeshBasicNodeMaterial();
    burning.name = 'flames';
    const leap = (foot: V3): F => f(mix(u.stir.x, u.stir.y, smoothstep(-14, 14, foot.x)).mul(0.5).add(1));
    const spot = upright(burning, sheet, leap, f(f(u.amount.wind).mul(0.26).add(f(u.gust).mul(0.4)).add(0.04)));
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const shade = Fn(() => {
      const now = f(f(u.time).mul(p.pace * slow).mul(spot.how.y).add(spot.how.x.mul(sheet.frames)));
      const flip = flipbook(sheet, now, spot.corner, [sheet.wide, sheet.high], { map: sheet_, most: sheet.way, from: 'gb' });
      const seen = f(flip.read(sheet_).r);
      const v = f(seen.mul(seen).mul(BURNS.flames).mul(7.5));
      const far = f(spot.foot.z.negate());
      const clear = f(exp(far.div(u.amount.clear).mul(0.7).negate()));
      const hidden = VIEW.shows(place, spot.at, f(far.mul(0.03).add(4)));
      // Their foot lies behind rubble: no fire ends in a straight line.
      const foot = f(smoothstep(0, 0.16, spot.corner.y.oneMinus().add(bakedNoise(v3(vec3(spot.corner.x.mul(3.4).add(spot.foot.x), spot.foot.z, now.mul(0.02)))).mul(0.09))));
      return v3(heat(f(v.min(2.4))).mul(foot).mul(1.5).mul(firesAt(air, spot.foot.x)).mul(spot.how.z).mul(clear).mul(hidden));
    });
    const flame = v3(shone(v3(v3(shade()).mul(own.exposure).mul(calmNode(air, dir)))).mul(presence));
    burning.colorNode = vec4(flame, 1);
    burning.mrtNode = mrt({ emissive: vec4(flame.mul(0.34), 1) });

    const glowing = new MeshBasicNodeMaterial();
    glowing.name = 'sparks';
    const [from, mine] = [v4(attribute<'vec4'>('sparkFrom', 'vec4')), v4(attribute<'vec4'>('sparkOwn', 'vec4'))];
    const life = f(fract(f(u.time).mul(mine.y.mul(0.16).add(0.15)).add(mine.x)));
    const rise = f(life.mul(from.w.mul(9).add(9)).mul(mine.z.mul(0.8).add(0.5)));
    const t = f(u.time);
    const waft = v3(vec3(bakedNoise(v3(vec3(from.x.mul(0.1).add(mine.w.mul(8)), rise.mul(0.13), t.mul(0.21)))), bakedNoise(v3(vec3(from.z.mul(0.1), rise.mul(0.1).add(5), t.mul(0.17).add(mine.w.mul(9))))).mul(0.4), 0).mul(rise.mul(0.34).add(0.5)));
    const at = v3(from.xyz.add(vec3(rise.mul(rise).mul(f(u.amount.wind).mul(0.02).add(f(u.gust).mul(0.05))), rise, 0)).add(waft));
    const world = VIEW.toWorld(at);
    const pixel = f(pixelSize(f(at.z.negate())));
    const half = f(max(pixel.mul(0.75), 0.045));
    const side = f(mix(u.stir.x, u.stir.y, smoothstep(-14, 14, from.x)));
    // A landing throws up more of them.
    const there = f(smoothstep(0, 0.06, life).mul(life.oneMinus().pow(1.4)).mul(smoothstep(side.mul(0.75).add(0.42), side.mul(0.75).add(0.5), mine.w).oneMinus()).mul(own.sparks).mul(f(u.rain).mul(0.6).oneMinus().max(0.25)));
    glowing.positionNode = v3(world.add(vec3(positionGeometry.xy.mul(half), 0)));
    const blink = f(sin(t.mul(mine.z.mul(9).add(6)).add(mine.w.mul(40))).mul(0.3).add(0.8));
    const light = v3(heat(f(life.oneMinus().mul(1.6).add(0.5))).mul(there).mul(blink).mul(float(0.045).div(half).clamp(0.25, 1)).mul(firesAt(air, f(from.x))).mul(VIEW.shows(place, at, 5)).mul(1.9));
    const spark = v3(varying(shone(light)).mul(presence));
    const round = f(smoothstep(1, 0.2, v2(varying(positionGeometry.xy)).length()));
    glowing.colorNode = vec4(spark.mul(round).mul(calmNode(air, dir)), 1);
    glowing.mrtNode = mrt({ emissive: vec4(spark.mul(round).mul(0.3), 1) });

    const made = [new Mesh(standing(flames()), burning), new Mesh(sparks(Math.max(1, Math.round(p.sparks * Math.min(1.5, ctx.quality.particles) * (ctx.quality.detail === 'low' ? 0.4 : 1)))), glowing)] as const;
    for (const [k, mesh] of made.entries()) {
      const m = mesh.material as MeshBasicNodeMaterial;
      m.transparent = true;
      m.blending = AdditiveBlending;
      m.side = DoubleSide;
      m.depthWrite = false;
      m.fog = false;
      m.userData.ownNight = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = -50 + k;
      mesh.name = k ? 'sparks:particles' : 'flames';
      group.add(mesh);
    }
    return {
      object: group,
      reactive: { exposure: own.exposure, sparks: own.sparks },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const mesh of made) {
          mesh.geometry.dispose();
          (mesh.material as MeshBasicNodeMaterial).dispose();
        }
        sheet_.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
