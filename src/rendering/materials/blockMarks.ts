import type { Node } from 'three/webgpu';
import { abs, atan, clamp, cos, exp, float, fract, length, max, min, mix, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { MARK } from '../../game/mods/config';
import { frameUniforms } from '../shaders/uniforms';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

export interface Inlay {
  /** Light of the sign, added to what the block shines with. */
  readonly light: V3;
  /** How much of the block's own colour and light stays: a sign needs a quiet ground. */
  readonly body: F;
  /** Colour the body takes on instead. */
  readonly tint: V3;
}

/** Amber for what explodes, acid green for what spreads, pale blue for time. Shapes tell them apart as well. */
const HEAT = vec3(3.1, 1.05, 0.16);
const ACID = vec3(0.5, 2.5, 0.22);
const ICE = vec3(0.75, 2.1, 2.7);

/**
 * The sign of a special block, drawn as light in its front face: a bomb shows the shape of its
 * explosion (a cross, a circle, a square) and beats like a heart; an infected block has something
 * moving in it; a clock turns its hand; a cracked block shows where it will break. `front` is 1 on
 * the face that looks at the player.
 */
export function markInlay(mark: F, p: V3, front: F, seed: V3, t: F): Inlay {
  const is = (id: number): F => step(abs(mark.sub(id)), 0.5) as unknown as F;
  const soft = (d: F, width: number): F => smoothstep(width, width - 0.035, d) as unknown as F;
  const x = p.x;
  const y = p.y;
  const r = length(vec2(x, y)) as unknown as F;
  const sq = max(abs(x), abs(y)) as unknown as F;
  const bar = (hw: number, hh: number): F => max(abs(x).sub(hw), abs(y).sub(hh)) as unknown as F;

  // Bombs: two quick beats, then a rest. Calmer where flashes are turned down.
  const beat = fract(t.mul(0.9));
  const pulse = exp(beat.mul(-7)).add(exp(max(beat.sub(0.22), 0).mul(-7)).mul(step(0.22, beat)).mul(0.7));
  const heart = mix(float(0.85), float(0.62).add(pulse.mul(0.75)), frameUniforms.flashLimit);
  const cross = soft(min(bar(0.33, 0.045), bar(0.045, 0.33)) as unknown as F, 0.04);
  const disc = max(soft(abs(r.sub(0.28)) as unknown as F, 0.055), soft(r, 0.12));
  const square = max(soft(abs(sq.sub(0.27)) as unknown as F, 0.055), soft(sq, 0.1));
  const big = max(max(soft(abs(sq.sub(0.36)) as unknown as F, 0.05), soft(abs(r.sub(0.24)) as unknown as F, 0.05)), soft(r, 0.13));
  const bomb = is(MARK.bombCross).mul(cross).add(is(MARK.bombRound).mul(disc)).add(is(MARK.bombSquare).mul(square)).add(is(MARK.bombBig).mul(big));
  const isBomb = clamp(is(MARK.bombCross).add(is(MARK.bombRound)).add(is(MARK.bombSquare)).add(is(MARK.bombBig)), 0, 1);

  // Infection: drops that wander through the block, melt together and part again.
  const isInfected = is(MARK.infected);
  const at = seed.x.mul(1.7).add(seed.y.mul(2.3));
  const drop = (k: number, size: number): F => {
    const c = vec2(sin(t.mul(0.7 + k * 0.23).add(at).add(k * 2.1)), cos(t.mul(0.6 + k * 0.17).add(at.mul(1.3)).add(k * 1.7))).mul(0.2);
    const d = length(vec2(x, y).sub(c));
    return float(size).div(d.mul(d).add(0.012)) as unknown as F;
  };
  const goo = drop(0, 0.011).add(drop(1, 0.008)).add(drop(2, 0.0065));
  const infected = smoothstep(0.55, 0.85, goo).mul(0.75).add(smoothstep(0.38, 0.55, goo).mul(smoothstep(0.72, 0.55, goo)).mul(0.6));

  // A clock: its rim, twelve o'clock, and a hand that goes round once a second.
  const isClock = is(MARK.clock);
  const turn = t.mul(Math.PI * 2 * 0.5);
  const along = x.mul(sin(turn)).add(y.mul(cos(turn)));
  const off = abs(x.mul(cos(turn)).sub(y.mul(sin(turn))));
  const hand = smoothstep(0.045, 0.02, off).mul(step(0, along)).mul(step(along, 0.24));
  const clock = max(max(soft(abs(r.sub(0.31)) as unknown as F, 0.05), hand), soft(max(abs(x), abs(y.sub(0.23))) as unknown as F, 0.045));

  // Cracks: three jagged lines from a point near the middle, dark, with a breath of light in them.
  const isCracked = is(MARK.cracked);
  const from = vec2(fract(sin(at.mul(12.9)).mul(437.5)).sub(0.5), fract(sin(at.mul(78.2)).mul(437.5)).sub(0.5)).mul(0.22);
  const q = vec2(x, y).sub(from);
  const turnTo = atan(q.y, q.x).add(at);
  const jag = sin(length(q).mul(31).add(at.mul(3))).mul(0.16).add(sin(length(q).mul(67)).mul(0.07));
  const spoke = abs(fract(turnTo.add(jag).div((Math.PI * 2) / 3)).sub(0.5)).mul(length(q)).mul((Math.PI * 2) / 3);
  const crack = smoothstep(0.036, 0.016, spoke);

  const some = step(0.5, mark);
  const light = HEAT.mul(bomb).mul(heart).add(ACID.mul(infected).mul(isInfected)).add(ICE.mul(clock).mul(isClock)).add(vec3(0.7, 0.3, 0.12).mul(crack).mul(isCracked).mul(sin(t.mul(9).add(at)).mul(0.25).add(0.45)));
  // A lit edge in the colour of the sign finds the block from the corner of the eye.
  const rim = smoothstep(0.36, 0.46, sq).mul(0.32);
  const edge = HEAT.mul(isBomb).mul(heart).add(ACID.mul(isInfected)).add(ICE.mul(isClock)).mul(rim);
  const quiet = isBomb.mul(0.86).add(isInfected.mul(0.8)).add(isClock.mul(0.7)).add(isCracked.mul(crack.mul(0.75).add(0.25)));
  const tint = vec3(0.02, 0.012, 0.01).mul(isBomb).add(vec3(0.02, 0.1, 0.03).mul(isInfected)).add(vec3(0.01, 0.05, 0.075).mul(isClock));
  return {
    light: light.add(edge).mul(front).mul(some) as unknown as V3,
    body: float(1).sub(clamp(quiet, 0, 1)) as unknown as F,
    tint: tint.mul(some) as unknown as V3,
  };
}
