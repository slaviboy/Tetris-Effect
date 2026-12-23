import { AdditiveBlending, BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { cameraPosition, clamp, exp, float, length, log, max, mix, normalize, positionWorld, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { clearFront, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { as, asSeen, closeSheet, EYE, fieldAt, glassAt, glassNode, grainAt, laySheet, LOOK, openMistNode, ringNodes, shoreAt, streakNode, tickSheet, turnNodes, valleyNode, viewOf, washNode, WATER, zInk, zSheet, type F, type Sheet, type Turned, type V3 } from './sheet';

/**
 * Ink and Water: the paper itself, with everything that is not a mark on it: the sky, the moon and
 * the lake's surface.
 *
 * By night it is the stone a rubbing was taken from, near black with the grain that shows where the
 * ink did not take, and the moon a pale carved disc. By day it is old warm paper with long thin
 * washes drawn across the sky; the moon is the paper left blank inside a pale wash, as a painter
 * makes one. In front lies the lake: the same paper under a thin level wash, carrying the moon's
 * reflection and the rings of the drops that fall into it.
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
      at: z.tuple([z.number(), z.number()]).default([30.6, 12.2]),
      radius: z.number().positive().default(1.9),
      /** Light of its disc at night, and of the air around it. */
      light: z.number().min(0).default(0.8),
      air: z.number().min(0).default(0.07),
      /** Depth of the pale wash that sets it off by day, 0..1. */
      wash: z.number().min(0).max(1).default(0.24),
      /** Light of its reflection on the lake at night. */
      water: z.number().min(0).default(0.09),
    })
    .prefault({}),
  ...LOOK,
  /** Day: strength of the long thin washes across the sky. */
  skyWash: z.number().min(0).max(1).default(0.3),
  /** How strongly rings mark the surface. */
  rings: z.number().min(0).default(1),
});
export type PaperParams = z.infer<typeof schema>;

/** The bare sheet at a place, by day (paper) and by night (stone), before anything is painted on it. */
export function sheetTones(s: Sheet, az: F, el: F, stain: F): { day: V3; night: V3; fine: F; grit: F } {
  const numbers = s.look;
  const fine = grainAt(s, as<F>(az.div(5.3)), as<F>(el.div(5.3)));
  const coarse = grainAt(s, as<F>(az.div(19).add(0.3)), as<F>(el.div(19)));
  const aged = stain.sub(0.5).mul(numbers.stains).add(coarse.y.sub(0.5).mul(numbers.stains * 0.45)).add(fine.z.sub(0.5).mul(numbers.fibres)).add(1);
  // Old stains are browner than the sheet: blue falls off a little faster.
  const day = s.tones.paper.mul(vec3(aged.mul(0.6).add(0.4), aged.mul(0.8).add(0.2), aged));
  // The grain of the stone: patches where the ink did not take, broken into specks.
  const worn = smoothstep(0.5, 0.85, stain.mul(0.55).add(coarse.x.mul(0.45)));
  const specks = smoothstep(0.62, 0.9, fine.z).mul(worn.mul(0.85).add(0.15)).mul(numbers.specks);
  const night = s.tones.stone.mul(stain.mul(0.9).add(0.35)).mul(numbers.stone).add(s.tones.mist.mul(specks));
  return { day: as<V3>(day), night: as<V3>(night), fine: as<F>(fine.y), grit: as<F>(fine.z) };
}

/** Depth of the level wash that makes the lake at an elevation: hardly any along the far shores, more towards the viewer. */
export const lakeWash = (el: F, lake: readonly [number, number]): F => as<F>(mix(float(lake[0]), float(lake[1]), smoothstep(shoreAt(240), shoreAt(34), el)));

/** Paper under ink of a density: thin ink is cool, it takes the warmth of the paper first. */
export const inked = (paper: V3, density: F): V3 => as<V3>(paper.mul(exp(vec3(1.16, 1, 0.8).mul(density).negate())));

/** More light in the mist under the moon than away from it. */
export const moonSide = (s: Sheet, az: F): F => as<F>(exp(az.sub(s.look.moonAz).div(26).pow(2).negate()).mul(0.7).add(0.55));

/** The lake at a place in the picture before the rings and the moon's road are laid on it: what the feet of the mountains are lost in. */
export interface LakeNodes {
  /** Its light at night: the stone, and mist lying on the far water. */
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

/** A place as the turning leaves it: the night's light goes out, the stone wet and dark for a moment, a line of ink is pushed along, the paper comes up. */
export function turningNode(night: V3, day: V3, turn: Turned, shadow: F): V3 {
  const damp = smoothstep(-1.6, -0.1, turn.phi).mul(turn.night);
  return as<V3>(
    night
      .mul(turn.night.max(shadow.mul(shadow).mul(0.45)))
      .mul(damp.mul(0.5).add(1))
      .add(day.mul(turn.paper).mul(float(1).sub(turn.tide))),
  );
}

export const inkPaper: ComponentFactory<PaperParams> = {
  type: 'inkPaper',
  version: 1,
  description: 'The sheet the world is painted on: stone rubbing by night, warm paper by day, with the moon, the sky washes and the lake. It lays the sheet the other layers share: put it first.',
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

    // --- the moon, round on the picture's glass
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
      .add(s.tones.moonlit.mul(disc.mul(face.x.mul(0.75).add(face.z.mul(0.35)).add(0.32)).mul(p.moon.light)))
      .add(s.tones.mist.mul(air.mul(p.moon.air).mul(float(1).sub(disc))).mul(glow));
    const nightLake = lake.night
      .add(s.tones.moonlit.mul(road.mul(p.moon.water).mul(glow)))
      .add(s.tones.distant.mul(max(slope, 0).pow(1.5).mul(0.11).add(rings.body.mul(0.012))).mul(p.rings))
      .mul(float(1).sub(shadow.mul(0.4)));
    const night = mix(nightSky, nightLake, isWater);

    // --- by day
    const skyDensity = smoothstep(0.42, 1, banks)
      .mul(smoothstep(1, 15, el))
      .mul(float(1).sub(veil))
      .mul(p.skyWash)
      .add(exp(r.sub(p.moon.radius).max(0).div(5.8).pow(2).negate()).mul(float(1).sub(disc)).mul(banks.mul(0.8).add(0.55)).mul(p.moon.wash));
    const lakeDensity = lake.density.add(max(slope, 0).mul(0.55)).sub(max(slope.negate(), 0).mul(0.14)).sub(road.mul(0.16)).max(0);
    const density = mix(skyDensity, lakeDensity, isWater);
    const day = inked(tones.day, as<F>(density)).mul(wash).add(s.tones.mist.mul(veil.mul(shadow).mul(mix(float(1), lake.offshore, isWater)).mul(p.valleyMist)));

    const shown = turningNode(as<V3>(night), as<V3>(day), turn, shadow);
    const front = clearFront(as<V3>(cameraPosition.add(toward.mul(240)))).mul(float(1).sub(shadow)).mul(0.1);
    const color = asSeen(as<V3>(shown.mul(front.add(1)).mul(s.u.presence)));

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
