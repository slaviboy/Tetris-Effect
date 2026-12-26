import type { ClearInfo, EffectContext, LineClearEffect } from '@prismfall/sdk';

/**
 * The line clears of Dawn Patrol: what is cleared becomes lighter than air. The blocks go to sparks, as they fly
 * from a burner, and to warm dust in their own colour, and all of it rises on the hot air.
 *
 * - Every line: sparks that climb and wander, and dust that follows them.
 * - A QUAD: more of both, and faster up. What the valley does (every burner to the horizon, the great balloon
 *   beside the board) is the fleet's own (`fleet.ts`).
 *
 * Combos build gradually. All of it is gone in little more than two seconds, thin enough that falling pieces stay
 * clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
const FLAME: Color = [1, 0.74, 0.34];
const EMBER: Color = [1, 0.34, 0.08];

function rise(ctx: EffectContext, clear: ClearInfo, strength: number, lift: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    // Hot air goes up in the middle first and draws the rest in after it.
    const aside = (cell.x - 4.5) / 4.5;
    const wait = Math.abs(aside) * 0.12;
    const sparks = ctx.bursts.budget(3.4 * share);
    for (let i = 0; i < sparks; i++) {
      const t = rand();
      const k = 1.2 + rand() * 1.1;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.5,
          vx: (-aside * 1.3 + (rand() - 0.5) * 2.6) * pace,
          vy: (1.4 + rand() * 4.8) * lift * pace,
          vz: (0.3 + rand() * 2) * pace,
          r: (FLAME[0] + (EMBER[0] - FLAME[0]) * t) * k,
          g: (FLAME[1] + (EMBER[1] - FLAME[1]) * t) * k,
          b: (FLAME[2] + (EMBER[2] - FLAME[2]) * t) * k,
          size: 0.1 + rand() * rand() * 0.2,
          life: 1.25 + rand() * 1,
          delay: wait + rand() * 0.14,
          gravity: (3 + rand() * 4) * lift,
          drag: 0.75,
          swirl: 1.6 + rand() * 2,
          shape: rand() < 0.25 ? 'spark' : 'soft',
        },
        clear.time,
      );
    }
    const dust = ctx.bursts.budget(2.8 * share);
    for (let i = 0; i < dust; i++) {
      const k = 0.7 + rand() * 0.75;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.4,
          vx: (-aside * 0.8 + (rand() - 0.5) * 1.8) * pace,
          vy: (0.6 + rand() * 2.8) * lift * pace,
          vz: (0.2 + rand() * 1.3) * pace,
          r: cell.color[0] * k,
          g: cell.color[1] * k,
          b: cell.color[2] * k,
          size: 0.06 + rand() * 0.1,
          life: 1 + rand() * 0.9,
          delay: wait + rand() * 0.18,
          gravity: (1.6 + rand() * 2.4) * lift,
          drag: 0.8,
          swirl: 1.3,
          shape: 'soft',
        },
        clear.time,
      );
    }
  }
}

export const lighterThanAir: LineClearEffect = {
  id: 'dawnLighterThanAir',
  description: 'Cleared blocks go to sparks and warm dust that rise on hot air.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    rise(ctx, clear, (0.85 + clear.intensity * 0.5) * build, quad ? 1.35 : 1);
  },
};
