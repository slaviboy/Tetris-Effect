import { abs, acos, dot, exp, float, floor, fract, fwidth, max, mix, pow, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { bakedNoise } from '@game/sdk';
import { RUN, f, v2, v3, v4, type Air, type F, type V3 } from './air';
import { skyDirection } from './hours';
import { skyLight, sunward } from './nodes';

/**
 * The folded sky: a sheet of high, thin cloud that the wind has laid in long pleats. They sweep over the viewer from
 * one place on the horizon, where the moon goes down, like the folds of a fan; each one is a veil that hangs from a
 * bright crest, with a shaded valley behind it and clear sky in its gaps. A QUAD folds the sheet for real: the pleats
 * draw straight, their creases sharpen, and a second set of creases runs across them in a zigzag, as in a sheet of
 * folded paper.
 */

/** Where the folds run together (degrees to the right of straight ahead). */
export const MEET = 24;
/** Width of a pleat, in heights of the sheet over the viewer; the zigzag's length along it and how far it swings out. */
export const PLEAT = { wide: 0.42, zig: 1.25, swing: 0.34 } as const;

const A = (MEET * Math.PI) / 180;

export interface Folded {
  /** How much of the sky the sheet hides, 0..1. */
  readonly cover: F;
  /** 0 in the shade of a fold .. 1 on its crest. */
  readonly lit: F;
  /** 1 on a crest itself, where a light that runs through the folds shows first. */
  readonly crest: F;
  /** How much of it is folded paper here, 0..1. */
  readonly paper: F;
}

const noise = (x: F, y: number, z: F): F => f(bakedNoise(v3(vec3(x, y, z))));

/** What the sheet is like in a direction. `fold`: 0 as the wind left it .. 1 folded like paper; `much`: how much of it there is. */
export function foldsIn(air: Air, dir: V3, fold: F, much: F, fine: boolean): Folded {
  const up = f(dir.y.max(0));
  // Where the line of sight goes through the sheet: ahead along the folds, and across them to the right.
  const over = v2(vec2(dir.x, dir.z).div(up.add(0.075)));
  const s = f(over.x.mul(Math.sin(A)).sub(over.y.mul(Math.cos(A))).add(air.u.drift.x));
  const t = f(over.x.mul(Math.cos(A)).add(over.y.mul(Math.sin(A))).add(air.u.drift.y));

  // The wind has laid them in long curves. Folded like paper they draw straight, and kink.
  const sweep = f(
    sin(s.mul(0.62).add(sin(t.mul(0.41).add(0.6)).mul(1.3)).add(0.9)).mul(0.62)
      .add(sin(s.mul(1.31).add(t.mul(0.7)).add(2.4)).mul(0.24))
      .add(sin(s.mul(2.7).sub(t.mul(1.3)).add(sin(s.mul(0.8)).mul(1.4))).mul(0.09)),
  );
  const kink = f(fract(s.div(PLEAT.zig)));
  const zig = f(abs(kink.mul(2).sub(1)).sub(0.5).mul(PLEAT.swing));
  const phase = f(t.add(sweep.mul(fold.mul(-0.82).add(1))).add(zig.mul(fold)).div(PLEAT.wide));
  const n = f(floor(phase));
  const x = f(fract(phase));
  /** How much of a pleat one point of the picture covers: near the horizon they run together. */
  const pixel = f(fwidth(phase));
  const far = f(smoothstep(mix(float(0.22), 0.1, fold), mix(float(0.75), 0.42, fold), pixel));

  // As the wind leaves it: a veil that gets denser up to its crest and ends there.
  const end = f(max(pixel.mul(1.4), 0.1));
  const drop = f(smoothstep(1, float(1).sub(end), x));
  const veil = f(smoothstep(0, 0.86, x).pow(1.5).mul(drop));
  // Every one of them has its own strength, which comes and goes along it.
  const own = f(smoothstep(-0.42, 0.3, noise(f(s.mul(0.24)), 9.1, f(n.mul(0.731)))));
  // Hair: ice that falls out of the sheet and is drawn out along the folds.
  let hair: F = noise(f(s.mul(0.9)), 7.3, f(phase.mul(2.7).add(n.mul(0.31))));
  if (fine) hair = f(hair.mul(0.6).add(noise(f(s.mul(1.9)), 3.2, f(phase.mul(7.9))).mul(0.42)).add(noise(f(s.mul(3.4)), 5.8, f(phase.mul(17))).mul(0.24)));
  hair = f(hair.mul(far.oneMinus()));
  // The sheet has holes, through which one sees the sky or the stars.
  const field = f(noise(f(s.mul(0.17)), 6.6, f(t.mul(0.21))).add(noise(f(s.mul(0.6)), 2.4, f(t.mul(0.7))).mul(0.4)));
  const there = f(smoothstep(-0.3, 0.34, field.add(much.mul(1.2)).sub(0.6)));
  const loose = f(mix(veil.mul(own).mul(hair.mul(1.5).add(1)), 0.34, far).clamp(0, 1));

  // As folded paper: every pleat has two sides, and the zigzag turns each of them once more.
  const half = f(smoothstep(float(0.5).sub(end.mul(0.3)), float(0.5).add(end.mul(0.3)), x));
  const turn = f(smoothstep(0.48, 0.52, kink));
  const side = f(mix(half, half.oneMinus(), turn));
  // Two sides of a pleat, two of the zigzag: four tones, and on each of them the light runs off a little.
  const facet = f(side.mul(0.5).add(half.mul(0.2)).add(turn.mul(0.1)).add(x.sub(0.5).abs().mul(0.18)).add(hair.mul(0.34)).add(0.12));
  const edge = f(max(smoothstep(end.mul(0.7), 0, x.min(x.oneMinus())), smoothstep(end.mul(0.7), 0, abs(x.sub(0.5))).mul(0.6)).mul(far.oneMinus()));
  const sheet = f(facet.mul(0.26).add(0.62).add(hair.mul(0.2)).add(edge.mul(0.1)).clamp(0, 1));

  const cover = f(mix(loose, sheet, fold).mul(mix(there, there.mul(0.45).add(0.55), fold)));
  const lit = f(mix(smoothstep(0.1, 0.92, x).mul(0.86).add(hair.mul(0.35)).add(0.08), facet.add(edge.mul(0.32)), fold).mul(far.oneMinus()).add(far.mul(0.62)).clamp(0, 1.4));
  const crest = f(mix(smoothstep(0.55, 0.9, x).mul(drop), facet.mul(0.5).add(edge), fold).mul(far.mul(-0.6).add(1)).mul(cover.mul(0.7).add(0.3)));
  return { cover, lit, crest, paper: fold };
}

/** How many radians a direction lies from where the folds meet. */
export function fromMeet(dir: V3): F {
  const meet = skyDirection(MEET, 0);
  return f(acos(dot(dir, vec3(meet.x, meet.y, meet.z)).clamp(-1, 1)));
}

/** How much light runs through the folds, `off` radians from where they meet. */
export function runningLight(air: Air, off: F): F {
  let sum = f(float(0));
  for (let i = 0; i < RUN.most; i++) {
    const r = v4(air.u.runs.element(i));
    const d = f(off.sub(r.x));
    // Sharp where it goes, a long fading trail behind it.
    const wide = f(d.greaterThan(0).select(float(RUN.wide * 0.35), float(RUN.wide * 2.4)));
    sum = f(sum.add(exp(d.div(wide).mul(d.div(wide)).negate()).mul(r.y)));
  }
  return sum;
}

/** The sky with its folds in a direction, and how much of what stands behind them they hide. `lift`: how much brighter the music makes their crests. */
export function foldedSky(air: Air, dir: V3, o: { readonly fine: boolean; readonly lift?: F; readonly much?: F }): { readonly color: V3; readonly cover: F } {
  const { u } = air;
  const c = u.color;
  const off = fromMeet(dir);
  const run = runningLight(air, off);
  // A QUAD folds them from the horizon upwards, with its light.
  const front = f(u.fold.mul(RUN.reach * 1.3));
  const fold = f(u.fold.mul(smoothstep(front, front.sub(0.7), off)));
  const folds = foldsIn(air, dir, fold, f(o.much ? u.amount.folds.mul(o.much) : u.amount.folds), o.fine);
  // Thin cloud is full of light where one sees it before the moon or the sun.
  const [moon, sun] = [f(dot(dir, v3(u.moon)).max(0)), f(dot(dir, v3(u.sun)).max(0))];
  const through = v3(v3(c.moon).mul(pow(moon, 22).mul(0.3).add(pow(moon, 5).mul(0.05))).add(v3(c.key).mul(pow(sun, 12).mul(0.12).mul(smoothstep(-3, 3, u.sunHigh)))));
  // The crests nearer to the sunrise burn hotter.
  const crest = v3(mix(c.crest, mix(c.crest, c.warm, 0.6), smoothstep(0.4, 1, sunward(air, dir)).mul(u.amount.rosy)));
  // The shaded sides of the paper are its own colour, only darker: they must not look like gaps in it.
  const shade = v3(mix(c.shade, v3(crest.mul(0.42)).add(v3(c.shade).mul(0.22)), folds.paper));
  let sheet = v3(mix(shade, crest, folds.lit).add(through.mul(folds.lit.mul(0.7).add(0.3))));
  if (o.lift) sheet = v3(sheet.mul(o.lift.mul(folds.crest).mul(0.7).add(1)));
  const thin = f(smoothstep(0.012, 0.12, dir.y));
  const cover = f(folds.cover.mul(thin).mul(0.92));
  const flame = v3(mix(crest, vec3(1, 1, 1), 0.3));
  const color = v3(mix(skyLight(air, dir), sheet, cover).add(flame.mul(run.mul(folds.crest.mul(0.8).add(0.05)).mul(thin))));
  return { color, cover };
}
