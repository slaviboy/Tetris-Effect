import { AdditiveBlending, BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { cameraPosition, clamp, dot, exp, float, floor, fract, length, log, max, min, mix, normalize, positionWorld, sin, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { as, asSeen, closeSheet, EYE, fieldAt, glassAt, glassNode, grainAt, laySheet, LOOK, openMistNode, ringNodes, shoreAt, streakNode, tickSheet, turnNodes, valleyNode, viewOf, washNode, WATER, wetNode, zInk, zSheet, type F, type Sheet, type Turned, type V3 } from './sheet';

/**
 * Ink and Water: the silk itself, with everything that is not a mark on it: the sky, the moon and the
 * lake's surface.
 *
 * By night it is silk dyed with indigo, unevenly as such dye takes, with a little gold dust in it and
 * a silver moon. By day it is gold silk with squares of leaf laid on it, darker with age towards the
 * top; the moon's disc is left blank at first and takes cinnabar with the other colours, and is the
 * sun. In front lies the lake: the same silk under a thin level wash, with the disc's road on it and
 * the rings of the drops that fall into it.
 *
 * It is drawn as light on black (additive), because the host darkens every lit surface at night and
 * this world decides for itself, place by place, whether it is night (see sheet.ts).
 */

const schema = z.object({
  sheet: zSheet,
  ink: zInk,
  moon: z
    .object({
      /** Azimuth and elevation (degrees), and radius: in degrees at the middle of the picture, where it is drawn round. */
      at: z.tuple([z.number(), z.number()]).default([24.5, 13]),
      radius: z.number().positive().default(1.9),
      /** Light of its disc at night, and of the air around it. */
      light: z.number().min(0).default(0.9),
      air: z.number().min(0).default(0.09),
      /** Depth of the pale wash that sets it off by day, 0..1. */
      wash: z.number().min(0).max(1).default(0.2),
      /** Light of its road on the lake at night, and how red it is by day. */
      water: z.number().min(0).default(0.09),
      road: z.number().min(0).max(1).default(0.5),
    })
    .prefault({}),
  ...LOOK,
  /** Day: strength of the long bright bands of gold across the sky. */
  bands: z.number().min(0).max(1).default(0.3),
  /** How strongly rings mark the surface. */
  rings: z.number().min(0).default(1),
});
export type PaperParams = z.infer<typeof schema>;

/** A square of gold leaf at a place: its own tone (-1..1) and the seam where it overlaps the next one (0..1). */
function leafNodes(az: F, el: F): { tone: F; seam: F } {
  const g = glassNode(az, el);
  // Squares of about four and a half degrees; every row laid a little out of line with the last.
  const row = floor(g.y.div(4.4).add(0.31));
  const x = g.x.div(4.4).add(fract(sin(row.mul(12.9898)).mul(43758.5453)).mul(0.34));
  const y = g.y.div(4.4).add(0.31);
  const tone = fract(sin(dot(vec2(floor(x), row), vec2(12.9898, 78.233))).mul(43758.5453)).mul(2).sub(1);
  const near = min(min(fract(x), fract(x).oneMinus()), min(fract(y), fract(y).oneMinus()));
  return { tone: as<F>(tone), seam: as<F>(smoothstep(0.022, 0.006, near)) };
}

/** The empty sheet at a place, by day (gold silk) and by night (indigo), before anything is painted on it. It is also what mist shows. */
export function sheetTones(s: Sheet, az: F, el: F, stain: F): { day: V3; night: V3; fine: F; grit: F } {
  const numbers = s.look;
  const fine = grainAt(s, as<F>(az.div(5.3)), as<F>(el.div(5.3)));
  const coarse = grainAt(s, as<F>(az.div(19).add(0.3)), as<F>(el.div(19)));
  const leaf = leafNodes(az, el);
  const aged = stain
    .sub(0.5)
    .mul(numbers.stains)
    .add(coarse.y.sub(0.5).mul(numbers.stains * 0.45))
    .add(fine.z.sub(0.5).mul(numbers.fibres))
    .add(leaf.tone.mul(numbers.leaf * 0.5))
    .add(leaf.seam.mul(numbers.leaf * 0.6))
    .add(1);
  // Old stains are browner than the silk: blue falls off a little faster. Towards the top it is darker with age.
  const high = smoothstep(3, 21, el);
  const day = s.tones.paper.mul(vec3(aged.mul(0.7).add(0.3), aged.mul(0.9).add(0.1), aged.mul(1.3).sub(0.3).max(0.2))).mul(mix(vec3(1, 1, 1), vec3(0.88, 0.8, 0.66), high));
  // Dye takes unevenly; the gold dust lies where it was scattered.
  const dust = smoothstep(0.74, 0.94, fine.z).mul(smoothstep(0.45, 0.8, stain.mul(0.55).add(coarse.x.mul(0.45)))).mul(numbers.specks);
  const night = s.tones.stone.mul(stain.mul(0.8).add(0.55)).mul(float(1).sub(high.mul(0.4))).mul(numbers.stone).add(s.tones.gold.mul(dust));
  return { day: as<V3>(day), night: as<V3>(night), fine: as<F>(fine.y), grit: as<F>(fine.z) };
}

/** Depth of the level wash that makes the lake at an elevation: hardly any along the far shores, more towards the viewer. */
export const lakeWash = (el: F, lake: readonly [number, number]): F => as<F>(mix(float(lake[0]), float(lake[1]), smoothstep(shoreAt(240), shoreAt(34), el)));

/** Silk under ink of a density. */
export const inked = (paper: V3, density: F): V3 => as<V3>(paper.mul(exp(vec3(1.1, 1, 0.9).mul(density).negate())));

/** More light in the mist under the moon than away from it. */
export const moonSide = (s: Sheet, az: F): F => as<F>(exp(az.sub(s.look.moonAz).div(26).pow(2).negate()).mul(0.7).add(0.55));

/** The lake at a place in the picture before the rings and the moon's road are laid on it. */
export interface LakeNodes {
  /** Its light at night: the indigo, and mist lying on the far water. */
  readonly night: V3;
  /** Depth of its wash by day. */
  readonly density: F;
  /** 1 along the far shores .. 0 near the viewer. */
  readonly offshore: F;
  readonly streaks: F;
}

export function lakeNodes(s: Sheet, az: F, el: F, depth: F, stone: V3, veil: F): LakeNodes {
  const near = smoothstep(-12.5, -2.2, el);
  const offshore = near.mul(near);
  // Level light and dark on still water, slowly changing places.
  const sheen = smoothstep(0.34, 0.68, grainAt(s, as<F>(az.div(64).add(0.31)), as<F>(log(depth).mul(0.36).add(s.u.waterClock.mul(0.0011)))).w);
  const night = stone.mul(0.6).add(s.tones.mist.mul(veil.mul(veil).mul(s.u.mistGlow).mul(moonSide(s, az)).mul(s.look.mistLight).mul(offshore).mul(sheen.mul(0.75).add(0.4))));
  // Most of the lake is left blank; here and there a dry brush has gone over it.
  const streaks = streakNode(s, az, depth);
  const brushed = smoothstep(0.5, 0.72, grainAt(s, as<F>(az.div(58).add(0.6)), as<F>(log(depth).mul(0.42))).x);
  const density = lakeWash(el, s.look.lake).mul(streaks.sub(0.5).mul(0.5).add(1)).add(smoothstep(0.52, 0.74, streaks).mul(brushed).mul(s.look.brushed));
  return { night: as<V3>(night), density: as<F>(density), offshore: as<F>(offshore), streaks };
}

/**
 * A place as the turning leaves it: the night's light goes out, the silk is wet and dark for a
 * moment, a line of ink is pushed along, and the gold comes up through the same blue-green wash the
 * pool behind the board has at its edge. In the valley some of the night stays.
 */
export function turningNode(s: Sheet, night: V3, day: V3, turn: Turned, shadow: F): V3 {
  const damp = smoothstep(-1.6, -0.1, turn.phi).mul(turn.night);
  const wet = turn.paper.div(max(float(1).sub(turn.soak), 1e-3)).min(1);
  return as<V3>(
    night
      .mul(turn.night.max(shadow.mul(shadow).mul(0.6)))
      .mul(damp.mul(0.5).add(1))
      .add(day.mul(washNode(s, as<F>(turn.soak.mul(0.9)))).mul(turn.ink).mul(wet).mul(float(1).sub(turn.tide))),
  );
}

export const inkPaper: ComponentFactory<PaperParams> = {
  type: 'inkPaper',
  version: 1,
  description: 'The silk the world is painted on: indigo by night, gold by day, with the moon that becomes the sun, the sky and the lake. It lays the sheet the other layers share: put it first.',
  schema,
  async create(ctx, p) {
    const s = await laySheet(ctx, p.sheet, p.ink, { ...p, moonAz: p.moon.at[0] });
    const glow = floatUniform(1);
    const ripple = floatUniform(1);

    const toward = normalize(positionWorld.sub(cameraPosition));
    const flat = max(length(vec2(toward.x, toward.z)), 1e-4);
    const { az, el } = viewOf(as<V3>(cameraPosition.add(toward.mul(1000))));
    const field = fieldAt(s, az, el);
    const tones = sheetTones(s, az, el, as<F>(field.z));
    const turn = turnNodes(s, as<F>(field.x.add(tones.fine.sub(0.5).mul(0.05))));
    const wet = wetNode(s, az, 0.5);

    // --- the lake: where the line of sight meets the water
    const drop = max(toward.y.negate(), 1e-3);
    const reach = float(WATER).sub(cameraPosition.y).negate().div(drop);
    const hit = cameraPosition.add(toward.mul(reach));
    const isWater = smoothstep(0.02, 0.2, el.negate());
    const depth = as<F>(float(EYE.z).sub(hit.z).clamp(1, 4000));
    const shadow = valleyNode(s, az, el, depth);
    const wash = washNode(s, shadow);
    // Mist lying on the far water and rising into the sky behind the ridges.
    const veil = openMistNode(s, az, el);
    const lake = lakeNodes(s, az, el, depth, tones.night, veil);
    const rings = ringNodes(s, as<F>(hit.x), as<F>(hit.z));
    const slope = clamp(rings.slope.mul(p.rings).mul(ripple), -1, 1);
    // The moon's road on the water: straight below it, wider and more broken towards the viewer.
    const roadWide = smoothstep(70, 34, reach.mul(flat)).mul(1.7).add(1.1);
    const sway = grainAt(s, as<F>(az.div(120)), as<F>(log(depth).mul(3.4).add(s.u.waterClock.mul(0.019)))).w.sub(0.5);
    const road = exp(az.sub(p.moon.at[0]).add(sway.mul(3.4)).div(roadWide).pow(2).negate()).mul(smoothstep(0.4, 0.74, lake.streaks.add(sway.mul(0.5)).add(slope.mul(0.3))));

    // --- the disc, round on the picture's glass
    const glass = glassNode(az, el);
    const at = glassAt(...p.moon.at);
    const offX = glass.x.sub(at.x);
    const offY = glass.y.sub(at.y);
    const r = length(vec2(offX, offY));
    const disc = smoothstep(p.moon.radius + 0.06, p.moon.radius - 0.05, r);
    const face = grainAt(s, as<F>(offX.div(8.4).add(0.62)), as<F>(offY.div(8.4).add(0.21)));
    const air = exp(r.div(4.4).pow(2).negate()).mul(0.75).add(exp(r.div(-14)).mul(0.4));
    const banks = field.w;

    // --- by night
    const nightSky = tones.night
      .add(s.tones.mist.mul(veil.mul(veil).mul(s.u.mistGlow).mul(moonSide(s, az)).mul(p.mistLight)))
      .add(s.tones.mist.mul(smoothstep(0.5, 0.95, banks).mul(0.012)))
      .mul(float(1).sub(shadow.mul(0.4)))
      .add(mix(s.tones.moonlit, s.tones.gold, 0.22).mul(disc.mul(face.x.mul(0.75).add(face.z.mul(0.35)).add(0.32)).mul(p.moon.light)))
      .add(s.tones.mist.mul(air.mul(p.moon.air).mul(float(1).sub(disc))).mul(glow));
    const nightLake = lake.night
      .add(s.tones.moonlit.mul(road.mul(p.moon.water).mul(glow)))
      .add(s.tones.distant.mul(max(slope, 0).pow(1.5).mul(0.11).add(rings.body.mul(0.012))).mul(p.rings))
      .mul(float(1).sub(shadow.mul(0.4)));
    const night = mix(nightSky, nightLake, isWater).mul(wet.mul(0.35).add(1));

    // --- by day
    const halo = exp(r.sub(p.moon.radius).max(0).div(5.8).pow(2).negate()).mul(float(1).sub(disc)).mul(banks.mul(0.8).add(0.55)).mul(p.moon.wash);
    const bright = smoothstep(0.46, 0.92, banks).mul(smoothstep(0.5, 9, el)).mul(p.bands);
    // Cinnabar soaks up into the blank disc from below, its edge ragged as the front's.
    const soaked = smoothstep(-0.05, 0.06, s.u.colour.mul(1.5).sub(0.25).sub(offY.div(p.moon.radius * 2).add(0.5)).add(face.x.sub(0.5).mul(0.34)).add(face.y.sub(0.5).mul(0.16)));
    const sun = mix(s.tones.white.mul(0.9), s.tones.sun, soaked).mul(face.x.mul(0.16).add(0.92));
    const daySky = mix(inked(tones.day, as<F>(halo)).mul(bright.mul(0.5).add(1)), sun, disc);
    const lakeDensity = lake.density.add(max(slope, 0).mul(0.55)).sub(max(slope.negate(), 0).mul(0.14)).sub(road.mul(0.16)).max(0);
    const dayLake = mix(inked(tones.day, as<F>(lakeDensity)), sun.mul(0.92), road.mul(s.u.colour).mul(p.moon.road));
    // Water is deep before the viewer: the pool's colour again, along the lower edge.
    const { near, below } = s.params.valley;
    const deep = smoothstep(-below[0], -below[1], el.negate().add(lake.streaks.sub(0.5).mul(5))).mul(near).mul(float(1).sub(shadow));
    const day = mix(daySky, dayLake, isWater)
      .mul(wash)
      .mul(washNode(s, as<F>(deep)))
      .add(s.tones.mist.mul(veil.mul(shadow).mul(mix(float(1), lake.offshore, isWater)).mul(p.valleyMist)));

    const color = asSeen(as<V3>(turningNode(s, as<V3>(night), as<V3>(day), turn, shadow).mul(s.u.presence)));

    const material = noBloom(new MeshBasicNodeMaterial());
    material.colorNode = vec4(color, 1);
    material.blending = AdditiveBlending;
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    material.side = BackSide;
    const geometry = new SphereGeometry(1700, 48, 24);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'ink:paper';
    mesh.frustumCulled = false;
    mesh.renderOrder = -28;

    ctx.ground.setWaterLevel(WATER);
    return {
      object: mesh,
      reactive: { glow, ripple, mist: s.u.mistGlow, mistAmount: s.u.mist },
      update(frame) {
        tickSheet(s, ctx, frame);
        // The player's warmth and the music's body keep the ink wet.
        const m = frame.music;
        const level = frame.levels.music;
        const target = Math.min(1, m.body * 0.45 * level + m.swell * 0.35 * level + frame.game.heat * 0.45);
        s.u.wetness.value += (target - s.u.wetness.value) * (1 - Math.exp(-frame.dt / 0.8));
      },
      setPresence(v) {
        s.u.presence.value = v;
        mesh.visible = v > 1e-3;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        ctx.ground.setWaterLevel(null);
        closeSheet(ctx, s);
      },
    };
  },
};
