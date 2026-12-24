import { clamp, float, max, mix, smoothstep } from 'three/tsl';
import { as, asPaint, fieldAt, GLOW, turnNodes, viewOf, type F, type Sheet, type V3 } from './sheet';

/**
 * How a body is painted here, whatever it is (a crane, a boat, a pine): by day in shell white where
 * it is white, a little grey where it turns from the light, and in ink where it is dark; by night in
 * silver, its dark parts left dark. It turns from one to the other when the wet front reaches the
 * place where it is just then, so a bird that crosses the front changes as it flies through it.
 *
 * On gold a painter lays the white of a crane thickly, over whatever is there. So a third of a
 * body's dots are a ground that hides what is behind it, in its own broad tones. They are the first
 * of its dots, and larger; the others draw it.
 */
export interface BodyInk {
  /** Ink of the dark parts, thickness of the white, and light at night. */
  readonly ink: number;
  readonly wash: number;
  readonly glow: number;
  /** How far it hides what is behind it. */
  readonly solid: number;
}

/** Share of a body's dots that hide what is behind it, and how much larger they are. */
export const BLANK = { share: 0.32, size: 2.3 } as const;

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

/** What is known of a place on a body. */
export interface BodyPlace {
  /** 0 black .. 1 white, and how far it is painted in cinnabar instead. */
  readonly white: F;
  readonly red?: F;
  /** 1 where the surface turns away from the eye, and how far it turns to the light from above (-1..1). */
  readonly rim: F;
  readonly lit?: F;
}

/** The paints of a place on a body, by day and by night: the same whether dots carry them or a brush lays them on. */
function paintsAt(s: Sheet, at: V3, { white, red, rim, lit = as<F>(float(0.4)) }: BodyPlace, p: BodyInk, glow: F, lag: number) {
  const view = viewOf(at);
  const field = fieldAt(s, view.az, view.el);
  const turn = turnNodes(s, as<F>(field.x), lag);
  const valley = smoothstep(0.45, 0.9, field.y);
  // How much of its ink the air leaves: all of it near by.
  const air = smoothstep(420, 90, view.distance);
  const ink = mix(s.tones.far, s.tones.near, air.mul(0.8).add(0.2));
  // The white side of it: greyer below and where it turns away, as a painter rounds a body.
  const round = lit.mul(0.5).add(0.5).clamp(0, 1).mul(0.34).add(0.7).mul(float(1).sub(rim.mul(0.3)));
  const shell = mix(s.tones.far, s.tones.white, round.clamp(0, 1));
  const plain = mix(ink, shell, white);
  const day = (red ? mix(plain, s.tones.sun.mul(round), red) : plain).mul(turn.ink).mul(float(1).sub(valley.mul(0.8)));
  // At night the ground keeps a breath of moonlight, so that a body is one shape and not a cloud of sparks.
  const moonlit = mix(s.tones.distant, s.tones.moonlit, 0.4).mul(white.mul(0.62).add(0.015)).mul(round).mul(p.glow).mul(glow).mul(turn.night);
  const shine = white.mul(0.95).add(0.05).mul(round).mul(rim.mul(0.15).add(0.85)).mul(p.glow).mul(glow).mul(turn.night.max(valley.mul(0.5))).mul(air.mul(0.5).add(0.5));
  return { day: as<V3>(day), moonlit: as<V3>(moonlit), shine: as<F>(shine), turn, air, hides: as<F>(max(turn.night, turn.ink).mul(p.solid)) };
}

/** The paint of one dot of a body. `blank` is 1 for a dot of the ground, `shown` 0..1. */
export function bodyNodes(s: Sheet, at: V3, place: BodyPlace, blank: F, shown: F, p: BodyInk, glow: F, lag = 0.02): BodyNodes {
  const { day, moonlit, shine, turn, air, hides } = paintsAt(s, at, place, p, glow, lag);
  const cover = mix(float(p.ink), float(p.wash), place.white).mul(turn.ink).mul(air.mul(0.5).add(0.5));
  return {
    tone: asPaint(as<V3>(mix(day, day.mul(0.9).add(moonlit), blank))),
    cover: as<F>(mix(cover, hides, blank).mul(shown).clamp(0, 1)),
    shine: as<F>(shine.mul(float(1).sub(blank)).mul(shown).div(GLOW).clamp(0, 1)),
    night: turn.night,
  };
}

/** The paint of a surface laid on with a brush: how far it hides what is behind it, and its light, as it is to be seen. */
export function surfaceNodes(s: Sheet, at: V3, place: BodyPlace, shown: F, p: BodyInk, glow: F, lag = 0.02): { cover: F; color: V3; night: F } {
  const { day, moonlit, shine, turn, hides } = paintsAt(s, at, place, p, glow, lag);
  return { cover: as<F>(hides.mul(shown).clamp(0, 1)), color: as<V3>(day.add(moonlit).add(s.tones.moonlit.mul(shine))), night: turn.night };
}

/** Its colour, for normal blending: ink and light at the opacity both need together (`bodyOpacity`). */
export const bodyLight = (s: Sheet, n: BodyNodes, pale: V3 = s.tones.moonlit): V3 => as<V3>(n.tone.mul(n.cover).add(pale.mul(n.shine).mul(GLOW)).div(max(n.cover.add(n.shine), 1e-4)));
export const bodyOpacity = (n: BodyNodes): F => as<F>(clamp(n.cover.add(n.shine), 0, 1));
/** How much larger a dot is drawn for being blank, or on the outline. */
export const bodyDot = (blank: F, rim: F): F => as<F>(mix(rim.mul(0.2).add(1), float(BLANK.size), blank));
