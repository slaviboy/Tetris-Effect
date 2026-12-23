import { clamp, float, int, max, smoothstep, step } from 'three/tsl';
import { SPILLS } from './director';
import { clock, fall } from './nodes';
import type { Terraces } from './terraces';
import { as, type F, type V4, type Valley } from './valley';

/** 0 at the lowest water of the stair, 1 at its highest (`Terraces.rank`). */
export function rankNode(land: Terraces, y: F): F {
  const lo = land.levels[0] as number;
  return as<F>(clamp(y.sub(lo).div((land.levels[land.count - 1] as number) - lo), 0, 1));
}

/** How much water comes over the bank of a step at height `y` now, from any of the clears under way (`spillAt` in director.ts). */
export function spillNode(v: Valley, land: Terraces, y: F): F {
  const p = v.director.p.spill;
  const rank = rankNode(land, y);
  let sum = as<F>(float(0));
  for (let i = 0; i < SPILLS; i++) {
    const s = as<V4>(v.u.spills.element(int(i)));
    const t = clock.sub(s.x);
    const at = float(p.from).sub(rank).mul(p.pace);
    const part = step(rank, p.from).mul(smoothstep(s.y.sub(0.001), s.y.add(0.1), rank));
    sum = as<F>(max(sum, smoothstep(at, at.add(0.3), t).mul(fall(0, 1, as<F>(t.sub(at.add(p.runs * 0.5)).div(p.runs * 0.5)))).mul(part).mul(s.z)));
  }
  return sum;
}
