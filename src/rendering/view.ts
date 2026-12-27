import type { Engine } from '../game/core/engine';
import type { GameEvent } from '../game/core/types';
import type { AudioFeatures, BeatEvent } from '../audio/analysis/features';

export interface ViewFrame {
  readonly now: number;
  /** Seconds since the previous frame (clamped). */
  readonly dt: number;
  readonly engine: Engine | null;
  readonly events: readonly GameEvent[];
  readonly paused: boolean;
  /** Music features for this frame (stub metronome until the audio engine runs). */
  readonly audio?: Readonly<AudioFeatures>;
  readonly beats?: readonly BeatEvent[];
  /** 0..1 progress toward the current goal (Voyage leg, Sprint lines), if any. */
  readonly progress?: number;
  /** Real music is playing (the worlds' music director interprets it); default true. */
  readonly musicActive?: boolean;
}

/** The well on the screen, in CSS pixels. */
export interface BoardRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** One unit of the board's space: a cell of the ordinary well. */
  readonly unit: number;
  /** Height of the row above the well that holds the pieces to come and the held one, with its words; 0 where they stand beside it. */
  readonly row: number;
}

/** How the well is set into the screen. */
export interface ViewLayout {
  /** The pieces outside the well stand above it instead of beside it. */
  readonly tall: boolean;
  /** Room the picture of the well leaves free at the edges of the screen, in CSS pixels. */
  readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}

/** A presentation of the game. Reads engine state; never mutates it. */
export interface GameView {
  readonly kind: 'webgpu' | 'webgl2' | 'canvas2d';
  render(frame: ViewFrame): void;
  resize(): void;
  setLayout?(layout: ViewLayout): void;
  /** Board bounds in CSS pixels, used to anchor the DOM HUD. */
  boardRect(): BoardRect | null;
  dispose(): void;
}
