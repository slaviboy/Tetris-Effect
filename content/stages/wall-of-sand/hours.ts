import { Color, Vector3 } from 'three/webgpu';
import { clamp01, smooth } from './storm';

/**
 * The light of the hours, from the night a run begins in to full day. The host's own night is not used
 * here: the storm wall must be a dark blue mountain at night and a burning one in the morning, and no
 * grade over a finished day can do that. Every colour is written as it is to be seen on the screen;
 * what is a light is multiplied with the surface it falls on.
 */

/** Hours, by the daylight the run has earned: deep night, the first grey, sunrise on the crest, full day. */
export const AT = [0, 0.3, 0.62, 1] as const;
type Hours = readonly [string, string, string, string];

export const HOURS = {
  /** The sky overhead, half way down, and where it meets the wall. */
  zenith: ['#02040d', '#0a1436', '#1c3f86', '#1f63b8'],
  upper: ['#060b1d', '#1d2656', '#5f6bb0', '#4f93d2'],
  low: ['#0b1430', '#4a3a70', '#e08b8a', '#a9c6d8'],
  /** Direct light (moon, then sun) on what stands in it, and the light of the whole sky. */
  sun: ['#6d80ab', '#75739f', '#ffa15e', '#ffe0ae'],
  sky: ['#141b33', '#2e3057', '#5c5a8a', '#6a7f9c'],
  /** The wall: its lit side, its shaded side, and the raised dust at its foot, which also hides the land behind it. */
  lit: ['#2c3c6c', '#6a5c8e', '#ff9a4c', '#f2a458'],
  shade: ['#050813', '#131538', '#38223f', '#402024'],
  foot: ['#10172b', '#352e50', '#94523f', '#a9693a'],
  /** The air inside the storm, away from the light and towards it. */
  murk: ['#0c0a10', '#2a1a22', '#4e2413', '#642c10'],
  murkLight: ['#1c1a26', '#5a3a3c', '#c0672a', '#e8953a'],
  /** Lightning seen through sand. */
  glow: ['#ffb469', '#ffb469', '#ffc27a', '#ffd9a0'],
  /** In its red channel: how hazy the clear air is (per thousand units). */
  air: ['#3a0000', '#5a0000', '#780000', '#6a0000'],
} as const satisfies Record<string, Hours>;
export type HourColor = keyof typeof HOURS;

/** How strong each light is by the hour, over what a colour can say. */
export const STRENGTH: Partial<Record<HourColor, readonly [number, number, number, number]>> = {
  sun: [0.5, 0.55, 1.25, 1.75],
  sky: [0.75, 0.8, 0.8, 0.85],
  glow: [2.2, 2, 1.4, 1.1],
};

const STOPS = Object.fromEntries(
  (Object.keys(HOURS) as HourColor[]).map((k) => [
    k,
    HOURS[k].map((hex, i) => {
      const c = new Color(hex);
      const s = STRENGTH[k]?.[i] ?? 1;
      return new Vector3(c.r * s, c.g * s, c.b * s);
    }),
  ]),
) as Record<HourColor, Vector3[]>;

/** A colour at an hour of 0..1, written to `out`. */
export function atHour(which: HourColor, day: number, out: Vector3): Vector3 {
  const stops = STOPS[which];
  let i = 0;
  while (i < AT.length - 2 && day > AT[i + 1]!) i++;
  return out.lerpVectors(stops[i]!, stops[i + 1]!, smooth(AT[i]!, AT[i + 1]!, day));
}

/** A direction by degrees to the right of straight ahead and degrees up. */
export function skyDirection(azimuth: number, elevation: number, out = new Vector3()): Vector3 {
  const [a, e] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180];
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Where the light comes from at night and by day: behind the viewer's left shoulder, so that it rakes over the wall's face. */
export const MOON = [-92, 34] as const;
export const SUN = [-97, 20] as const;

interface LightUniforms {
  readonly color: Readonly<Record<HourColor, { value: Vector3 }>>;
  readonly light: { value: Vector3 };
  readonly lit: { value: number };
  readonly rising: { value: number };
}

const moon = skyDirection(...MOON);
const sun = skyDirection(...SUN);

/** Sets the light for an hour of 0 (night) .. 1 (day). */
export function hourLight(u: LightUniforms, day: number): void {
  const d = clamp01(day);
  for (const k of Object.keys(HOURS) as HourColor[]) atHour(k, d, u.color[k].value);
  u.light.value.lerpVectors(moon, sun, smooth(0.25, 0.6, d)).normalize();
  // The first sunlight takes the crest and then comes down the wall; the moon before it shone on all of it.
  u.rising.value = smooth(0.26, 0.42, d);
  u.lit.value = 400 - 520 * smooth(0.36, 0.84, d);
}
