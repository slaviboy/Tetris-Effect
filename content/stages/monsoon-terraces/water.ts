import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, dot, exp, float, floor, int, length, max, mix, mrt, mx_noise_float, normalize, positionWorld, pow, reflect, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { clearFront, clearFrontMotion, frameUniforms, pixelSize, z, zColor } from '@prismfall/sdk';
import { DROPS } from './director';
import type { SkyParams } from './light';
import { calmHour, calmNode, clock, daylight, fall, fieldNode, gustNode, hourColor, hushed, mistNode, reveal, skyNode, tint, waterHoursNode, written } from './nodes';
import { cellNode, RING_LAYERS, ringNode } from './rings';
import { EYE, type Terraces } from './terraces';
import { as, LAMPS, type F, type Num, type V2, type V3, type V4, type Valley } from './valley';

/** The water that stands on the steps. */
export const waterSchema = z.object({
  /** Share of the sky it mirrors when it is looked down into, and where the eye grazes it. */
  mirror: z.tuple([z.number().min(0).max(1.5), z.number().min(0).max(1.5)]).default([0.78, 1]),
  /** The mud under it, at night and by day. */
  mud: z.tuple([zColor, zColor]).default(['#0a1018', '#5d5a45']),
  /** Slope of the ripples in still air, what a full wind adds, and what a clear's gust adds. */
  ripple: z.number().min(0).default(0.004),
  wind: z.number().min(0).default(0.014),
  gust: z.number().min(0).default(0.05),
  /** Light a clear's gust lifts off the water, as a share of the sky's. */
  sheen: z.number().min(0).default(0.5),
  /**
   * Rain on it: slope of a ring, how far apart drops fall (units), how wide a ring grows (units), how
   * long it lives (seconds), and how much a ring's crest catches the light.
   */
  rings: z.object({ slope: z.number().min(0).default(0.16), apart: z.number().positive().default(3.1), reach: z.number().positive().default(1.15), life: z.number().positive().default(1.5), crest: z.number().min(0).default(0.5) }).prefault({}),
  /** A landing's drop: slope of its rings, the length of a ring from crest to crest, and how much the crests catch the light. */
  drop: z.object({ slope: z.number().min(0).default(0.3), wave: z.number().positive().default(1.15), crest: z.number().min(0).default(1.25) }).prefault({}),
  /** The bank behind a step stands mirrored in it: how dark, and how far out over the water (1 as in nature, less leaves more sky). */
  shade: z.object({ dark: z.number().min(0).max(1).default(0.72), reach: z.number().min(0).max(1.5).default(0.42) }).prefault({}),
  /** Colour the young rice gives the water where it is too far off to be seen plant by plant, and how much. */
  rice: z.object({ color: zColor.default('#8f9a55'), amount: z.number().min(0).max(1).default(0.34), from: z.number().default(80), full: z.number().default(170) }).prefault({}),
  /** The walking lanterns mirrored in it: brightness, width of the streak and how far it is drawn out towards the eye (units). */
  lamp: z.object({ light: z.number().min(0).default(0.85), wide: z.number().positive().default(0.19), long: z.number().positive().default(2.2) }).prefault({}),
  /** Light above this blooms, by this share. */
  bloom: z.number().min(0).default(0.3),
});
export type WaterParams = z.infer<typeof waterSchema>;

/** Ripples: [degrees, length, speed] of each train of waves; the shorter ones are gone first with distance. */
const WAVES = [
  [18, 3.3, 0.9],
  [-37, 2.1, 1.1],
  [64, 1.35, 0.8],
  [-81, 0.92, 0.7],
  [140, 0.6, 0.6],
] as const;

/**
 * The mirrors. Every pixel looks along the way the sky comes to it off the water, and the water is
 * level but for what moves it: wind in patches, the gust of a clear, rain, and the drop a landing
 * lets fall. Detail that would be finer than a pixel is left out before it can shimmer, so far steps
 * are plain mirrors.
 */
export function waterMaterial(v: Valley, land: Terraces, look: SkyParams, p: WaterParams, u: { mirror: Num; sheen: Num; presence: Num }): MeshBasicNodeMaterial {
  const at = as<V3>(positionWorld);
  const shore = as<V3>(attribute<'vec3'>('shore', 'vec3'));
  const uphill = as<V2>(attribute<'vec2'>('uphill', 'vec2'));
  const level = as<F>(floor(shore.z.add(0.5)));
  const toEye = as<V3>(cameraPosition.sub(at));
  const flat = as<V2>(at.xz.sub(cameraPosition.xz));
  const away = as<F>(length(flat));
  const ahead = as<V2>(flat.div(away.max(1e-3)));
  const steep = as<F>(toEye.y.max(0.05).div(away));
  // How much of the water one pixel covers from front to back.
  const grain = as<F>(pixelSize(away).div(steep));

  // Wind comes in patches that drift; a gust now and then, and the front of a clear, go over all of it.
  const patches = smoothstep(-0.25, 0.5, mx_noise_float(vec3(at.xz.mul(0.045).sub(vec2(clock.mul(0.11), clock.mul(-0.05))), 3)));
  // A gust touches the water in paws: here it is ruffled, and beside it still smooth. Behind the board it is hardly felt.
  const quiet = calmNode(look, as<F>(ahead.x), calmHour);
  const paws = as<F>(smoothstep(-0.3, 0.42, mx_noise_float(vec3(at.xz.mul(0.16).sub(vec2(clock.mul(0.5), clock.mul(-0.22))), 11))).mul(0.8).add(0.2).mul(quiet));
  const gust = as<F>(clearFrontMotion(at).max(gustNode(v, at).mul(0.55)).mul(paws));
  const rough = as<F>(patches.mul(v.u.wind).mul(p.wind).add(p.ripple).add(gust.mul(p.gust)));
  // Bent twice, or five trains of waves would lay a pattern of tiles on the water.
  const bend = as<F>(mx_noise_float(vec3(at.xz.mul(0.21), clock.mul(0.13))).mul(2.6));
  const kink = as<F>(mx_noise_float(vec3(at.xz.mul(0.62), clock.mul(0.24).add(7))).mul(2.4));
  let slope = as<V2>(vec2(0, 0));
  WAVES.forEach(([deg, long, speed], i) => {
    const a = (deg * Math.PI) / 180;
    const to = vec2(Math.cos(a), Math.sin(a));
    const seen = fall(long * 0.16, long * 0.42, grain);
    slope = as<V2>(slope.add(to.mul(cos(dot(to, at.xz).mul((Math.PI * 2) / long).sub(clock.mul(((Math.PI * 2) / long) * speed)).add(bend.mul(1 + i * 0.6)).add(kink.mul(i < 2 ? 0.5 : 1.1)).add(level.mul(1.7))).mul(seen).mul(rough).mul(0.9 / (1 + i * 0.22)))));
  });

  // Rain: in every cell of the water one drop now and then, somewhere in it, and the ring it leaves.
  let crest = as<F>(float(0));
  const r = p.rings;
  const near = fall(0.16, 0.42, grain);
  for (const layer of RING_LAYERS) {
    const cell = cellNode(r, layer, as<V2>(at.xz), level);
    const { turn: u01, falls, place } = ringNode(r, layer, cell.id, as<F>(v.u.rain));
    const off = cell.inside.sub(place).mul(cell.size);
    const d = length(off);
    const w = d.sub(u01.mul(r.reach * layer.size)).div(0.13);
    const second = d.sub(u01.mul(r.reach * layer.size * 0.58)).div(0.11);
    const live = pow(u01.oneMinus(), 1.6).mul(falls).mul(smoothstep(0, 0.05, u01)).mul(near);
    const swell = exp(w.mul(w).negate());
    slope = as<V2>(slope.add(off.div(d.max(0.02)).mul(w.mul(swell).mul(-2.2).add(second.mul(exp(second.mul(second).negate())).mul(-1.1)).mul(live).mul(r.slope))));
    crest = as<F>(crest.add(swell.mul(live).mul(r.crest)));
  }
  // Where the rings are too fine to be drawn, the rain only dulls the mirror a little.
  const dulled = as<F>(v.u.rain.min(1.1).mul(near.oneMinus()).mul(0.3));

  // The drops of landings: rings that run to the banks of the one step they fell into.
  const life = v.director.p.drop.life;
  for (let i = 0; i < DROPS; i++) {
    const drop = as<V4>(v.u.drops.element(int(i)));
    const force = as<F>(as<V4>(v.u.dropForce.element(int(i))).x);
    const age = clock.sub(drop.w).sub(v.director.p.drop.fall);
    const off = at.xz.sub(drop.xz);
    const d = length(off);
    const front = age.mul(v.director.p.drop.speed);
    const same = step(at.y.sub(drop.y).abs(), 0.02).mul(step(0, age));
    const behind = front.sub(d);
    // Three or four crests, the first the highest, dying as they go.
    const env = smoothstep(-0.25, 0.12, behind).mul(exp(behind.max(0).mul(-0.5))).mul(fall(0, life, as<F>(age))).mul(float(1).div(d.mul(0.22).add(1)));
    const wave = behind.mul((Math.PI * 2) / p.drop.wave);
    const amount = same.mul(env).mul(force).mul(fall(p.drop.wave * 0.2, p.drop.wave * 0.55, grain));
    slope = as<V2>(slope.add(off.div(d.max(0.05)).mul(cos(wave).mul(amount).mul(p.drop.slope))));
    crest = as<F>(crest.add(smoothstep(0.35, 1, cos(wave.add(0.9))).mul(amount).mul(p.drop.crest)));
  }

  const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
  const view = normalize(toEye);
  const back = as<V3>(reflect(view.negate(), normal));
  const dir = as<V3>(normalize(vec3(back.x, back.y.max(0.012), back.z)));
  const up = as<F>(clamp(at.y.sub(land.levels[0] as number).div(EYE.y - (land.levels[0] as number)), 0, 1));
  const hour = waterHoursNode(up);
  const [toDawn, toDay] = hour;
  const sky = skyNode(v, look, dir, hour, { octaves: 3, stars: true });
  // A dulled mirror gives the sky's mean rather than its picture.
  const mean = as<V3>(hourColor(look, 'middle', hour).mul(hushed(v, look)));
  const picture = as<V3>(mix(sky.color, mean, dulled));

  const graze = pow(view.y.clamp(0, 1).oneMinus(), 3);
  const share = mix(float(p.mirror[0]), float(p.mirror[1]), graze).mul(u.mirror);
  const mud = as<V3>(mix(tint(p.mud[0]), tint(p.mud[1]), toDay).mul(hushed(v, look)));
  let color = as<V3>(picture.mul(share).add(mud.mul(graze.oneMinus()).mul(0.5)));

  // The bank behind the step, upside down in it.
  const facing = as<F>(max(dot(ahead, uphill), 0));
  const toBank = shore.y.div(facing.max(0.2)).add(slope.y.mul(6)).add(slope.x.mul(4));
  const rise = mix(float(land.rise(0)), float(land.rise(land.count - 1)), up.mul(0.65)).add(land.shape.bank.height);
  const reach = rise.div(steep).mul(p.shade.reach);
  const shaded = fall(0.35, 1, as<F>(toBank.div(reach.max(0.05)))).mul(facing.sqrt()).mul(p.shade.dark);
  color = as<V3>(mix(color, color.mul(0.16).add(mud.mul(0.2)), shaded));
  // At its own bank the water runs out over mud.
  const edge = smoothstep(0, 0.34, shore.x.add(slope.x.mul(2)));
  color = as<V3>(color.mul(edge.mul(0.55).add(0.45)));

  // From afar, the colour of what is planted.
  const field = fieldNode(at, level);
  const planted = smoothstep(field.mul(0.96), field.mul(0.96).add(0.04), v.u.planted);
  const rows = smoothstep(p.rice.from, p.rice.full, away).mul(p.rice.amount).mul(planted).mul(smoothstep(0.3, 1.2, shore.x)).mul(smoothstep(0.2, 0.9, shore.y));
  color = as<V3>(mix(color, tint(p.rice.color).mul(mix(float(0.05), float(0.62), toDay.max(toDawn.mul(0.5)))).mul(hushed(v, look)), rows));

  // Crests and the clear's gust catch the light of the sky they lean towards.
  const bright = as<V3>(hourColor(look, 'horizon', hour).add(tint(look.moon.color).mul(toDawn.oneMinus().mul(0.16))));
  const facets = smoothstep(0, 0.05, dot(slope, ahead)).mul(0.85).add(0.15);
  const catches = crest.mul(quiet).add(clearFront(at).mul(u.sheen).mul(facets).mul(paws));
  color = as<V3>(color.add(bright.mul(catches).mul(share).mul(0.62)));

  // The lanterns that walk by: each a streak of light on whatever water lies on the way to the eye.
  let warm = as<F>(float(0));
  for (let i = 0; i < LAMPS; i++) {
    const lamp = as<V4>(v.u.lamps.element(int(i)));
    const high = lamp.y.sub(at.y);
    const above = toEye.y;
    const spot = mix(cameraPosition.xz, lamp.xz, above.div(max(above.add(high), 0.1)));
    const off = at.xz.sub(spot).add(slope.mul(14));
    const deep = dot(off, ahead).div(p.lamp.long);
    const wide = dot(off, vec2(ahead.y.negate(), ahead.x)).div(p.lamp.wide);
    warm = as<F>(warm.add(exp(deep.mul(deep).add(wide.mul(wide)).negate()).mul(lamp.w).mul(step(0.2, high)).mul(step(high, 12))));
  }
  color = as<V3>(color.add(vec3(1, 0.56, 0.2).mul(warm.mul(p.lamp.light))));

  const mist = mistNode(v, look, at);
  const seen = as<V3>(mix(mist.color, color, mist.clear));
  const material = new MeshBasicNodeMaterial();
  material.name = 'monsoon water';
  material.colorNode = vec4(written(seen), 1);
  reveal(material, as<F>(u.presence));
  material.fog = false;
  material.mrtNode = mrt({ emissive: vec4(max(seen.sub(vec3(0.75, 0.75, 0.75)), vec3(0, 0, 0)).mul(p.bloom).mul(frameUniforms.flashLimit).mul(daylight.mul(-0.5).add(1)), 1) });
  return material;
}
