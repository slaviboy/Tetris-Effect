import type { ClearInfo, EffectContext, LineClearEffect } from '@game/sdk';

/**
 * The line clears of Ozymandias: cleared blocks go to gold leaf, beaten thin, that flutters away on the wind over the
 * sand, and the lapis they were made of goes with it as blue dust.
 *
 * - Every line: leaves of gold that turn as they fly, and grains of blue.
 * - A QUAD: more of both, higher up. What the place does (the casing shines through up to its golden tip, the sky
 *   turns back, the wind gets up) is the layers' own (`pyramid.ts`, `sky.ts`, `sand.ts`).
 *
 * Combos build gradually. All of it leaves the playfield within two seconds, thin enough that falling pieces stay
 * clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
const GOLD: Color = [1, 0.6, 0.16];
const PALE: Color = [1, 0.82, 0.44];

const between = (a: Color, b: Color, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function leaves(ctx: EffectContext, clear: ClearInfo, strength: number, lift: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    // The wind takes them from the left.
    const wait = (cell.x / (ctx.cols - 1)) * 0.234;
    const many = ctx.bursts.budget(3 * share);
    for (let i = 0; i < many; i++) {
      const c = between(GOLD, PALE, rand() * rand());
      const k = 0.85 + rand() * 0.95;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.5,
          vx: (1.6 + rand() * 4.6) * pace,
          vy: (0.8 + rand() * 4.4) * lift * pace,
          vz: (0.4 + rand() * 2.6) * pace,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: 0.12 + rand() * rand() * 0.2,
          life: 1.05 + rand() * 0.9,
          delay: wait + rand() * 0.12,
          gravity: -1.2 - rand() * 1.4,
          drag: 0.9,
          swirl: 2 + rand() * 2.2,
          shape: rand() < 0.6 ? 'square' : 'shard',
        },
        clear.time,
      );
    }
    const grains = ctx.bursts.budget(2.6 * share);
    for (let i = 0; i < grains; i++) {
      const k = 0.7 + rand() * 0.8;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.4,
          vx: (1 + rand() * 3.4) * pace,
          vy: (0.2 + rand() * 2.6) * lift * pace,
          vz: (0.2 + rand() * 1.6) * pace,
          r: cell.color[0] * k,
          g: cell.color[1] * k,
          b: cell.color[2] * k,
          size: 0.035 + rand() * 0.06,
          life: 0.7 + rand() * 0.8,
          delay: wait + rand() * 0.16,
          gravity: -1.6,
          drag: 0.8,
          swirl: 1.2,
          shape: 'soft',
        },
        clear.time,
      );
    }
  }
}

export const goldAway: LineClearEffect = {
  id: 'gizaGoldAway',
  description: 'Cleared blocks go to gold leaf that turns on the wind, and to blue dust of lapis.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    leaves(ctx, clear, (0.85 + clear.intensity * 0.5) * build, quad ? 1.4 : 1);
  },
};
