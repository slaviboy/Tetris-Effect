import { clamp, float, max, mix, smoothstep } from 'three/tsl';
import { as, asPaint, fieldAt, GLOW, turnNodes, viewOf, type F, type Sheet, type V3 } from './sheet';

/**
 * How a body is painted here, whatever it is (a crane, a boat, a pine): by day one pale wash where
 * it is white, black where it is dark and along its outline; by night a pale shape with a lit edge.
 * It turns from one to the other when the wet front reaches the place where it is just then, so a
 * bird that crosses the front changes as it flies through it.
 *
 * A painter leaves the paper bare where a crane stands before a mountain. So a quarter of a body's
 * dots only hide what is behind it: by day in its own broad tones (paper with a breath of ink where
 * it is white), by night in darkness. They are the first of its dots, and larger; the others draw it.
 */
export interface BodyInk {
  /** Ink of outline and dark parts, of the wash over white ones, and light at night. */
  readonly ink: number;
  readonly wash: number;
  readonly glow: number;
  /** How far it hides what is behind it. */
  readonly solid: number;
}

/** Share of a body's dots that hide what is behind it, and how much larger they are. */
export const BLANK = { share: 0.26, size: 2.3 } as const;

/** The order to draw a body's dots in: the blank ones first, taken evenly from all over it. `blank` is their number. */
export function drawingOrder(count: number, solid: number): { order: number[]; blank: number } {
  const all = Array.from({ length: count }, (_, i) => i);
  const hides = (i: number): boolean => solid > 0 && ((i + 0.5) * 0.61803) % 1 < BLANK.share;
  const first = all.filter(hides);
  return { order: [...first, ...all.filter((i) => !hides(i))], blank: first.length };
}

export interface BodyNodes {
  /** Colour by day, and how much of it there is. */
  readonly tone: V3;
  readonly cover: F;
  /** Light by night. */
  readonly shine: F;
  readonly night: F;
}

/** `white` 0 black .. 1 white, `rim` 1 where the surface turns away from the eye, `blank` 1 for a dot that only hides, `shown` 0..1. */
export function bodyNodes(s: Sheet, at: V3, white: F, rim: F, blank: F, shown: F, p: BodyInk, glow: F, lag = 0.02): BodyNodes {
  const view = viewOf(at);
  const field = fieldAt(s, view.az, view.el);
  const turn = turnNodes(s, as<F>(field.x), lag);
  const valley = smoothstep(0.45, 0.9, field.y);
  const dark = max(float(1).sub(white), rim.mul(0.86));
  // How much of its ink the air leaves: all of it near by.
  const air = smoothstep(420, 90, view.distance);
  const ink = mix(s.tones.far, s.tones.near, air.mul(0.8).add(0.2));
  const drawn = mix(mix(ink, s.tones.far, 0.55), ink, dark);
  const cover = mix(float(p.wash), float(p.ink), dark).mul(turn.ink).mul(float(1).sub(valley)).mul(air.mul(0.6).add(0.4));
  const shine = mix(float(0.22), float(1), white).mul(rim.mul(0.75).add(0.45)).mul(p.glow).mul(glow).mul(turn.night.max(valley.mul(0.5))).mul(air.mul(0.5).add(0.5));
  // A blank dot is as light as the paper around it is just now, which at night is nothing.
  const paper = asPaint(as<V3>(mix(s.tones.paper, s.tones.far, p.wash * 0.3).mul(turn.paper).mul(float(1).sub(valley)).mul(0.88)));
  const hides = max(turn.night, turn.ink).mul(p.solid);
  return {
    tone: as<V3>(mix(drawn, mix(ink.mul(turn.ink), paper, white), blank)),
    cover: as<F>(mix(cover, hides, blank).mul(shown).clamp(0, 1)),
    shine: as<F>(shine.mul(float(1).sub(blank)).mul(shown).div(GLOW).clamp(0, 1)),
    night: turn.night,
  };
}

/** Its colour, for normal blending: ink and light at the opacity both need together (`bodyOpacity`). */
export const bodyLight = (s: Sheet, n: BodyNodes, pale: V3 = s.tones.moonlit): V3 => as<V3>(n.tone.mul(n.cover).add(pale.mul(n.shine).mul(GLOW)).div(max(n.cover.add(n.shine), 1e-4)));
export const bodyOpacity = (n: BodyNodes): F => as<F>(clamp(n.cover.add(n.shine), 0, 1));
/** How much larger a dot is drawn for being blank, or on the outline. */
export const bodyDot = (blank: F, rim: F): F => as<F>(mix(rim.mul(0.35).add(1), float(BLANK.size), blank));
