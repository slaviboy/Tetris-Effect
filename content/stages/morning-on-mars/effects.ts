import type { ClearInfo, EffectContext, LineClearEffect } from '@game/sdk';

/**
 * The line clears of Morning on Mars: cleared blocks go to sand, and the gust that a clear sends over the
 * ground takes it along, low and all to one side, as wind does.
 *
 * - Every line: fine grains in the blocks' blue, that turn to the colour of the ground as they fly.
 * - A QUAD: more of them, further, and some that spark, as grains do that have rubbed against one another.
 *   What the place does (the whirlwind, the helicopter, the clouds) is the layers' own (`dust.ts`,
 *   `helicopter.ts`, `sky.ts`).
 *
 * Combos build gradually. The sand leaves the playfield within a second, so that falling pieces stay
 * clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
const RUST: Color = [0.9, 0.42, 0.18];
const SPARK: Color = [0.62, 0.86, 1.35];

const between = (a: Color, b: Color, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function sand(ctx: EffectContext, clear: ClearInfo, strength: number, far: number, sparks: number): void {
  const rand = Math.random;
  const per = 4.2 * strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  for (const cell of clear.cells) {
    const n = ctx.bursts.budget(per);
    const p = ctx.cellToWorld(cell.x, cell.y);
    for (let i = 0; i < n; i++) {
      const own = rand();
      const bright = own > 1 - sparks;
      const c = bright ? SPARK : between(cell.color, RUST, own < 0.5 ? rand() * 0.35 : 0.55 + rand() * 0.45);
      const k = bright ? 0.9 + rand() * 0.4 : 0.42 + rand() * 0.5;
      // The wind takes hold of the fine grains at once, the coarse ones lag.
      const fine = rand();
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.92,
          y: p.y + (rand() - 0.5) * 0.92,
          z: p.z + rand() * 0.45,
          vx: (4 + 9.5 * fine) * far * pace,
          vy: (0.5 - rand() * 1.1) * pace,
          vz: (0.8 + rand() * 2.8) * pace,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: bright ? 0.035 + rand() * 0.04 : 0.028 + rand() * rand() * 0.075,
          life: bright ? 1.1 + rand() * 0.9 : 0.75 + rand() * 0.8,
          // It is blown away from the side the wind comes from.
          delay: (cell.x / (ctx.cols - 1)) * 0.234 + rand() * 0.11,
          gravity: 0.9 + rand() * 1.2,
          drag: 0.35,
          swirl: 0.7 + rand() * 0.9,
          shape: 'spark',
        },
        clear.time,
      );
    }
  }
}

export const sandAway: LineClearEffect = {
  id: 'marsSandAway',
  description: 'Cleared blocks go to sand that a gust carries off over the ground; a QUAD sends sparks with it.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    sand(ctx, clear, (0.85 + clear.intensity * 0.5) * build, quad ? 1.45 : 1, quad ? 0.22 : 0.05);
  },
};
