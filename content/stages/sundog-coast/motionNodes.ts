import { clamp, cos, exp, float, max, min, mix, pow, sin, smoothstep, step } from 'three/tsl';
import { LEAN, LIFT_HANG, LIFT_RISE, RIBBON_ENDS } from './motion';
import { cast, type F, type V4 } from './opticsNodes';

/**
 * motion.ts for the shaders: the same movements, line for line and from the same constants. Change a
 * formula there and here together; twins.test.ts holds the one against the other.
 */

/** `swell`: light that rises before its moment and drains after it. */
export function swellNode(since: F, lead: number, after: number): F {
  const before = min(since, 0).div(lead);
  return cast<F>(mix(exp(max(since, 0).div(-after)), exp(before.mul(before).negate()), step(since, 0)));
}

/** `smokeAt`: a dot of sea smoke at `age` 0..1 of its life. */
export const smokeNode = (age: F): { rise: F; lean: F; seen: F } => ({
  rise: cast<F>(age.mul(float(1.5).sub(age.mul(0.5)))),
  lean: cast<F>(age.mul(LEAN).add(age.mul(age).mul(1 - LEAN))),
  seen: cast<F>(smoothstep(0, 0.12, age).mul(float(1).sub(smoothstep(0.42, 1, age)))),
});

/** What is seen of drifting snow at `along` 0..1 of its ribbon (`ribbonAt`). */
export const ribbonNode = (along: F): F => cast<F>(smoothstep(0, RIBBON_ENDS[0], along).mul(float(1).sub(smoothstep(1 - RIBBON_ENDS[1], 1, along))));

/** `liftAt`: height of dust `age` seconds (0 or more) after a front has passed. */
export const liftNode = (age: F, hang: F): F =>
  cast<F>(
    float(1)
      .sub(exp(age.div(-LIFT_RISE)))
      .mul(float(1).sub(smoothstep(hang.mul(LIFT_HANG), hang, age))),
  );

/** `puffAt`: a grain of powder at `t` 0..1 of its life. */
export const puffNode = (t: F): { out: F; up: F; seen: F } => ({
  out: cast<F>(float(1).sub(exp(t.mul(-3.4)))),
  up: cast<F>(
    float(1)
      .sub(exp(t.mul(-9)))
      .mul(pow(max(float(1).sub(t), 0), 1.4)),
  ),
  seen: cast<F>(smoothstep(0, 0.05, t).mul(float(1).sub(smoothstep(0.35, 1, t)))),
});

/** `bodyAt`: a point of the whale's body in a pose (forward, height, pitch, bend). The arc's chord by its series: exact to a millionth here. */
export function bodyNode(pose: V4, along: F, above: F): { forward: F; height: F; angle: F } {
  const half = pose.w.mul(along).mul(0.5);
  const h2 = half.mul(half);
  const chord = along.mul(float(1).sub(h2.div(6)).add(h2.mul(h2).div(120)));
  const angle = pose.z.add(half.mul(2));
  const mean = pose.z.add(half);
  return {
    forward: cast<F>(pose.x.add(cos(mean).mul(chord)).sub(sin(angle).mul(above))),
    height: cast<F>(pose.y.add(sin(mean).mul(chord)).add(cos(angle).mul(above))),
    angle: cast<F>(angle),
  };
}

/** `blowAt`: a drop of its breath `age` seconds (0 or more) after it was blown out; `t` is the share of its life. */
export function blowNode(age: F, life: F): { t: F; up: F; out: F; seen: F } {
  const t = cast<F>(clamp(age.div(life), 0, 1));
  return {
    t,
    up: cast<F>(
      float(1)
        .sub(exp(age.div(-0.42)))
        .mul(float(1).sub(t.mul(t).mul(0.35))),
    ),
    out: cast<F>(
      float(1)
        .sub(exp(age.div(-1.5)))
        .mul(0.88)
        .add(0.12),
    ),
    seen: cast<F>(smoothstep(0, 0.04, t).mul(float(1).sub(smoothstep(0.3, 1, t)))),
  };
}
