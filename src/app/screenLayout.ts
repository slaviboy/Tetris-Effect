import type { ViewLayout } from '../rendering/view';

/** Distances from the four edges of the screen, in CSS pixels. */
export type Edges = ViewLayout['insets'];

export const NO_EDGES: Edges = { top: 0, right: 0, bottom: 0, left: 0 };

export interface Screen {
  readonly width: number;
  readonly height: number;
  /** What a notch, rounded corners or the bar of a phone take. */
  readonly safe: Edges;
  /** The size the player wants the display to have. */
  readonly hud: number;
  /** Buttons for the thumbs are wanted, and how large (1 is the usual size); null for none. */
  readonly buttons: number | null;
  /** The game has power-ups: they need a place a thumb can reach. */
  readonly power: boolean;
  /** What the mode has of its own to show: nothing, gauges (1), or a task or an effect with its words (2). */
  readonly panel: 0 | 1 | 2;
  /** A replay is on, with its controls at the bottom. */
  readonly replay: boolean;
}

/** How the well and what belongs to it are arranged on a screen. */
export interface ScreenLayout extends ViewLayout {
  /** There is little height: the numbers stand beside their names instead of under them. */
  readonly low: boolean;
  /** Size of the writing: 1 where there is room for it, times what the player set. */
  readonly scale: number;
  /** One of the eight buttons for the thumbs; null without any. */
  readonly pad: { readonly width: number; readonly height: number } | null;
}

/** What has to fit beside each other, in cells: the well with its pieces, with some air round them. */
const BESIDE = { width: 19.2 * 1.1, height: 21.2 * 1.1 } as const;
/** From here on a cell is large enough for writing of the full size. */
const FULL_CELL = 30;
/** Under this one the numbers are set in lines. */
const LOW_CELL = 24;
const LEAST_SCALE = 0.72;
/** Higher than this for its width, a screen has the pieces above the well: beside it they would make it narrow. */
const TALL = 0.8;
/** At full size, from the top of a tall screen: the numbers, and what the mode shows under them, or some air. */
const NUMBERS = 54;
/** What the buttons at both ends of the numbers take, however small the writing is. */
const TOP_BUTTONS = 48;
const PANEL = [9, 35, 62] as const;
/** The three power-ups with their energy under them, and the air round them. */
const POWER = 84;
const POWER_AIR = 14;
const BUTTON = 62;
const WIDEST_BUTTON = 118;
/** A thumb needs this much. */
const LEAST_BUTTON = 44;
export const PAD_GAP = 8;
/** What the controls of a replay take from the bottom. In a window they float; a part of their room is air the well has there anyway. */
const REPLAY_BAR = { tall: 148, low: 60, wide: 60 } as const;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Two rows of buttons with the gaps round them. */
export const padHeight = (button: number): number => button * 2 + PAD_GAP * 3;

export function screenLayout(s: Screen): ScreenLayout {
  if (s.width / s.height < TALL) {
    const size = clamp(s.width / 420, 0.84, 1.15);
    const scale = size * s.hud;
    const pad = s.buttons === null ? null : { width: Math.min(WIDEST_BUTTON, (s.width - PAD_GAP * 5) / 4), height: Math.max(LEAST_BUTTON, BUTTON * size * s.buttons) };
    const bottom = s.safe.bottom + (s.power ? POWER * scale + POWER_AIR : 0) + (pad ? padHeight(pad.height) : 0) + (s.replay ? REPLAY_BAR.tall : 0);
    return { tall: true, low: false, insets: { top: s.safe.top + Math.max(TOP_BUTTONS, NUMBERS * scale) + PANEL[s.panel] * scale, right: 0, bottom, left: 0 }, scale, pad };
  }
  const cell = Math.min(s.width / BESIDE.width, s.height / BESIDE.height);
  const low = cell < LOW_CELL;
  const size = clamp(cell / FULL_CELL, LEAST_SCALE, 1);
  // The thumbs have the lower corners: the numbers beside the well must not come under them.
  const side = (s.width - cell * 10) / 2 - Math.max(s.safe.left, s.safe.right) - 100 * size;
  const button = clamp((side - PAD_GAP * 3) / 2, LEAST_BUTTON, BUTTON * (s.buttons ?? 1));
  return {
    tall: false,
    low,
    insets: s.replay ? { ...NO_EDGES, bottom: low ? REPLAY_BAR.low : REPLAY_BAR.wide } : NO_EDGES,
    scale: size * s.hud,
    pad: s.buttons === null ? null : { width: button, height: button },
  };
}
