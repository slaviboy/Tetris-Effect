import { Color } from 'three/webgpu';
import { z, zColor } from '@prismfall/sdk';

/**
 * The light of the world from the moon at the start of a run to the low sun of day, both in the same
 * place behind the board: a row of keys over `game.daylight`, mixed in linear light. The sky, the ice
 * and every dot take their colours from here, so they always belong together.
 *
 * The colours are what the screen shows (before the grade). The world's own materials undo the
 * host's night grade (which keeps 72 % of additive light), because this table is the night.
 */
export const COLOURS = ['zenith', 'upper', 'horizon', 'bank', 'light', 'shade', 'lit', 'water', 'smoke'] as const;
export type ColourName = (typeof COLOURS)[number];
export const AMOUNTS = ['strength', 'glow', 'colour', 'stars', 'aurora'] as const;
export type AmountName = (typeof AMOUNTS)[number];

export const zKey = z.object({
  /** Daylight (0..1) this key stands at. */
  at: z.number().min(0).max(1),
  /** The sky overhead, ten degrees up, and at the horizon. */
  zenith: zColor,
  upper: zColor,
  horizon: zColor,
  /** The bank of frost smoke lying on the horizon. */
  bank: zColor,
  /** The moon's or the sun's light, as the crystals throw it. */
  light: zColor,
  /** Snow in shadow and snow in the light. */
  shade: zColor,
  lit: zColor,
  /** Open water where it mirrors nothing. */
  water: zColor,
  /** Sea smoke and spindrift. */
  smoke: zColor,
  /** Times the light of the display. */
  strength: z.number().min(0),
  /** The light's glow in the haze. */
  glow: z.number().min(0),
  /** How much colour the eye sees in the arcs (0 by moonlight .. 1 by day). */
  colour: z.number().min(0).max(1),
  stars: z.number().min(0),
  aurora: z.number().min(0),
});
export type PaletteKey = z.infer<typeof zKey>;

/** Moonlight, the blue hour, the violet and the rose of a sun coming up, and pale gold on blue ice. */
export const PALETTE: readonly PaletteKey[] = [
  { at: 0, zenith: '#111b3e', upper: '#182a54', horizon: '#2c4875', bank: '#1c3056', light: '#b4ccff', shade: '#22365e', lit: '#86a9de', water: '#03060c', smoke: '#8fb0e6', strength: 0.85, glow: 0.5, colour: 0.42, stars: 1, aurora: 1 },
  { at: 0.3, zenith: '#131d49', upper: '#26326c', horizon: '#57599a', bank: '#30376e', light: '#c4c0ff', shade: '#2a3c6e', lit: '#a3a9ea', water: '#04070f', smoke: '#9aa2e0', strength: 0.95, glow: 0.7, colour: 0.7, stars: 0.6, aurora: 0.55 },
  { at: 0.58, zenith: '#172655', upper: '#45447f', horizon: '#b0708f', bank: '#5c4e80', light: '#ffc2cc', shade: '#38508a', lit: '#f0a9c6', water: '#060a16', smoke: '#d4a4c4', strength: 1.1, glow: 0.9, colour: 0.95, stars: 0.12, aurora: 0.08 },
  { at: 0.82, zenith: '#1c3266', upper: '#5a5790', horizon: '#d28b80', bank: '#80658c', light: '#ffd2a8', shade: '#42609c', lit: '#ffb8a2', water: '#080d1a', smoke: '#eeb8ac', strength: 1.25, glow: 1, colour: 1, stars: 0, aurora: 0 },
  { at: 1, zenith: '#223d74', upper: '#646a9f', horizon: '#dc9c86', bank: '#907898', light: '#ffdcb0', shade: '#4a69a8', lit: '#ffc0a0', water: '#0a1120', smoke: '#f4c8b0', strength: 1.35, glow: 1, colour: 1, stars: 0, aurora: 0 },
];

/** The palette at one moment. `set` allocates nothing. */
export class DayPalette {
  readonly colours = Object.fromEntries(COLOURS.map((c) => [c, new Color()])) as Record<ColourName, Color>;
  readonly amounts = Object.fromEntries(AMOUNTS.map((a) => [a, 0])) as Record<AmountName, number>;
  private readonly keys: readonly { readonly at: number; readonly colours: Record<ColourName, Color>; readonly amounts: Record<AmountName, number> }[];

  constructor(keys: readonly PaletteKey[]) {
    const sorted = [...(keys.length > 0 ? keys : PALETTE)].sort((a, b) => a.at - b.at);
    this.keys = sorted.map((k) => ({
      at: k.at,
      colours: Object.fromEntries(COLOURS.map((c) => [c, new Color(k[c])])) as Record<ColourName, Color>,
      amounts: Object.fromEntries(AMOUNTS.map((a) => [a, k[a]])) as Record<AmountName, number>,
    }));
    this.set(0);
  }

  set(daylight: number): this {
    const { keys } = this;
    let i = 0;
    while (i < keys.length - 2 && daylight > keys[i + 1]!.at) i++;
    const a = keys[i]!;
    const b = keys[Math.min(i + 1, keys.length - 1)]!;
    const t = b.at > a.at ? Math.min(1, Math.max(0, (daylight - a.at) / (b.at - a.at))) : 0;
    for (const c of COLOURS) this.colours[c].lerpColors(a.colours[c], b.colours[c], t);
    for (const n of AMOUNTS) this.amounts[n] = a.amounts[n] + (b.amounts[n] - a.amounts[n]) * t;
    return this;
  }
}
