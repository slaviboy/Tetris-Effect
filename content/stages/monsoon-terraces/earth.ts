import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, clamp, dot, exp, float, int, length, max, mix, mrt, mx_noise_float, normalize, positionWorld, pow, smoothstep, step, vec3, vec4 } from 'three/tsl';
import { clearFront, pixelSize, z, zColor } from '@prismfall/sdk';
import { toward, type SkyParams } from './light';
import { calmHour, calmNode, clock, fall, hourColor, hushed, LAMPLIGHT, mistNode, now, reveal, rgb, sideOf, skyLight, tint, written } from './nodes';
import { spillNode } from './spillNodes';
import { FACE_SCALE } from './stair';
import type { Terraces } from './terraces';
import { as, LAMPS, type F, type Num, type V3, type V4, type Valley } from './valley';

/** The banks between the steps and the open hillside. */
export const earthSchema = z.object({
  /** Wet mud of the walls, the moss on them, the grass of their tops, and the hillside above and below the stair (its hollows and its grass), as they look by full daylight. */
  mud: zColor.default('#4a3d2c'),
  moss: zColor.default('#4c5a2b'),
  grass: zColor.default('#74813c'),
  hill: z.tuple([zColor, zColor]).default(['#1f342b', '#4d6038']),
  /**
   * Woods and grass that no one has cut into steps: above height `from` (all of it above `full`)
   * patches `size` units across cover the stair, so the hills are not ruled with lines to the top.
   */
  wild: z.object({ from: z.number().default(-6), full: z.number().default(3), size: z.number().positive().default(70), share: z.number().min(0).max(1).default(0.6) }).prefault({}),
  /** Light on the ground from the whole sky, at night, at dawn and by day, and from the moon, the dawn and the sun themselves. */
  ambient: z.tuple([z.number().min(0), z.number().min(0), z.number().min(0)]).default([1.35, 0.6, 1]),
  /** The path people have trodden along the middle of the banks: how bare it is. */
  path: z.number().min(0).max(1).default(0.62),
  /** How much of the sky's colour the ground takes on (0 only its brightness, 1 all of it): green under a red sky would turn brown. */
  cast: z.number().min(0).max(1).default(0.55),
  moon: z.number().min(0).default(0.85),
  dawn: z.number().min(0).default(0.1),
  sun: z.number().min(0).default(0.8),
  /** The wet lip of every bank catches the sky: how much, and how wide the line is (share of the wall). */
  lip: z.object({ light: z.number().min(0).default(0.34), width: z.number().positive().default(0.16) }).prefault({}),
  /** Wet walls mirror a little of the sky where the eye grazes them. */
  wet: z.number().min(0).default(0.3),
  /** Water running down the walls while a clear's spill comes by. */
  spill: z.number().min(0).default(0.34),
  /** Light a clear's front lifts off the grass. */
  sheen: z.number().min(0).default(0.3),
  /** Light of a carried lantern on the ground, and how far it reaches (units). */
  lamp: z.object({ light: z.number().min(0).default(0.62), reach: z.number().positive().default(2.3) }).prefault({}),
});
export type EarthParams = z.infer<typeof earthSchema>;

/**
 * The banks and the hillside: dark, wet and low, so that the water does the shining. The moon and
 * the sun both stand ahead, so the walls that face the viewer are in shade and only the lips and
 * tops of the banks are lit.
 */
export function earthMaterial(v: Valley, land: Terraces, look: SkyParams, p: EarthParams, u: { sheen: Num; presence: Num }): MeshBasicNodeMaterial {
  const at = as<V3>(positionWorld);
  const packed = as<V4>(attribute<'vec4'>('face', 'vec4'));
  const normal = as<V3>(normalize(packed.xyz));
  const face = as<F>(packed.w.mul(FACE_SCALE));
  const wall = as<F>(step(face, 1.0005));
  const w = p.wild;
  const patches = mx_noise_float(at.mul(vec3(1, 0.5, 1)).div(w.size)).add(mx_noise_float(at.mul(vec3(1, 0.5, 1)).div(w.size * 0.37)).mul(0.45));
  // Soft at the rim: a sharp one would climb the steps like a flight of pixels.
  const grown = smoothstep(-0.12, 0.34, patches.add(w.share * 0.9 - 0.45)).mul(smoothstep(w.from, w.full, at.y));
  const open = as<F>(smoothstep(2.4, 2.6, face).max(grown));
  const toEye = as<V3>(cameraPosition.sub(at));
  const away = as<F>(length(toEye));
  const view = as<V3>(toEye.div(away));
  const pixel = as<F>(pixelSize(away));
  const [toDawn, toDay] = now;

  // What grows on it: patches of moss and mud on the walls, grass on the tops, all finer near by.
  const fine = fall(0.05, 0.16, pixel);
  const patch = mx_noise_float(at.mul(vec3(0.42, 0.9, 0.42)));
  const grit = mx_noise_float(at.mul(vec3(2.3, 3.7, 2.3))).mul(fine);
  const wallColor = mix(tint(p.mud), tint(p.moss), smoothstep(-0.25, 0.45, patch.add(grit.mul(0.5)).add(face.sub(0.45).mul(0.7))));
  const grown0 = mix(tint(p.moss), tint(p.grass), smoothstep(-0.3, 0.4, patch.add(grit.mul(0.7)).add(0.12)));
  // Trodden bare along the middle, here more and there less, and wet where it meets the water.
  const bare = fall(0.06, 0.42, as<F>(face.sub(1.42).abs())).mul(smoothstep(-0.25, 0.3, mx_noise_float(at.mul(vec3(0.7, 0.2, 0.7)).add(9)).add(grit.mul(0.4)))).mul(p.path);
  const topColor = mix(grown0, tint(p.mud).mul(1.15), bare).mul(fall(1.6, 2, face).mul(0.5).add(0.5));
  const broad = mx_noise_float(at.mul(0.052)).add(mx_noise_float(at.mul(0.17)).mul(0.5)).add(grit.mul(0.3));
  const hillColor = mix(tint(p.hill[0]), tint(p.hill[1]), smoothstep(-0.35, 0.5, broad));
  const ground = as<V3>(mix(mix(wallColor, topColor, smoothstep(0.86, 1.06, face)), hillColor, open).mul(grit.mul(0.28).add(1)));

  // The light: the whole sky from above, and the moon or the sun over the hills ahead.
  // Grown over, a wall is only the slope behind its bushes.
  const slope = as<V3>(normalize(mix(normal, vec3(normal.x.mul(0.3), 1, normal.z.mul(0.3)), grown)));
  const over = slope.y.mul(0.5).add(0.5);
  const occluded = mix(float(1), mix(float(0.42), float(1), clamp(face, 0, 1)), open.oneMinus());
  const moon = max(dot(slope, rgb(toward(look.moon.azimuth, look.moon.elevation + 14))), 0);
  const sun = max(dot(slope, rgb(toward(look.sun.azimuth, look.sun.elevation + 14))), 0);
  const direct = tint(look.moon.color)
    .mul(moon.mul(p.moon).mul(0.16).mul(toDawn.oneMinus()).mul(v.u.open.mul(0.7).add(0.3)))
    .add(tint(look.dawn.lit).mul(sun.mul(p.dawn).mul(toDawn).mul(toDay.oneMinus())))
    .add(tint(look.sun.color).mul(sun.mul(p.sun).mul(toDay)));
  let color = as<V3>(ground.mul(skyLight(v, look, p.cast).mul(over).mul(occluded).mul(mix(mix(float(p.ambient[0]), float(p.ambient[1]), toDawn), float(p.ambient[2]), toDay)).add(direct.mul(hushed(v, look)))));

  // The wet lip: a line of sky along every step, brightest towards the moon or the dawn.
  const flat = normalize(vec3(view.x.negate(), 0, view.z.negate()));
  const lineAt = face.sub(1).div(p.lip.width);
  const toLight = pow(max(dot(flat, rgb(toward(look.moon.azimuth, 0))), 0), 10).mul(toDawn.oneMinus()).add(pow(max(dot(flat, rgb(toward(look.sun.azimuth, 0))), 0), 8).mul(toDawn));
  const lip = exp(lineAt.mul(lineAt).negate()).mul(open.oneMinus()).mul(toDay.mul(-0.7).add(1)).mul(fall(0.12, 0.3, pixel).mul(0.7).add(0.3)).mul(toLight.mul(0.75).add(0.25)).mul(patch.mul(0.35).add(0.8));
  color = as<V3>(color.add(hourColor(look, 'horizon', now).mul(lip.mul(p.lip.light)).mul(hushed(v, look))));

  // Wet walls: the sky in them at a slant, and the water of a spill running down.
  const slant = pow(max(dot(normal, view), 0).oneMinus(), 4);
  const running = spillNode(v, land, as<F>(at.y.add(land.rise(0) * 0.5)));
  const threads = smoothstep(0, 0.5, mx_noise_float(vec3(at.x.mul(7.5), at.y.mul(0.9).add(clock.mul(3.1)), at.z.mul(7.5)))).mul(fall(0.05, 0.14, pixel).mul(0.65).add(0.35));
  const film = as<F>(wall.mul(running).mul(threads).mul(p.spill).mul(fall(0.12, 0.3, pixel).mul(0.7).add(0.3)));
  color = as<V3>(color.add(hourColor(look, 'horizon', now).mul(slant.mul(p.wet).mul(open.oneMinus()).mul(0.5).add(film))));
  color = as<V3>(color.add(ground.mul(clearFront(at).mul(u.sheen)).mul(1.4)));
  // In the shadow of the cloud at the head of the valley, behind the board.
  color = as<V3>(color.mul(calmNode(look, sideOf(as<V3>(view.negate())), calmHour)));

  // The lanterns that are carried by.
  let warm = as<F>(float(0));
  for (let i = 0; i < LAMPS; i++) {
    const lamp = as<V4>(v.u.lamps.element(int(i)));
    const to = lamp.xyz.sub(at);
    const d2 = dot(to, to);
    warm = as<F>(warm.add(lamp.w.div(d2.div(p.lamp.reach * p.lamp.reach).add(1).pow(2)).mul(max(dot(normal, to.div(d2.sqrt().max(0.05))), 0).mul(0.7).add(0.3))));
  }
  // By lamplight grass is hardly green any more.
  const plain = as<V3>(mix(ground, vec3(dot(ground, vec3(0.2126, 0.7152, 0.0722))), 0.6));
  color = as<V3>(color.add(plain.add(0.012).mul(rgb(LAMPLIGHT)).mul(warm.mul(p.lamp.light * 3))));

  const mist = mistNode(v, look, at);
  const material = new MeshBasicNodeMaterial();
  material.name = 'monsoon earth';
  material.colorNode = vec4(written(as<V3>(mix(mist.color, color, mist.clear))), 1);
  reveal(material, as<F>(u.presence));
  material.fog = false;
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
  return material;
}
