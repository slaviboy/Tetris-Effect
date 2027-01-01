import type { ClearInfo, EffectContext, LineClearEffect, TransitionEffect } from '@game/sdk';

/**
 * Dark Storm's line clears: the gale takes the cleared rows with it.
 *
 * - Every line: the blocks come apart into spray, and the wind tears it away to the left, the way it
 *   blows over the whole sea. A few drops still have the block's own light in them.
 * - Two lines and more: spindrift besides, thin veils drawn out along the wind.
 * - A QUAD: more of both, thrown further. What the storm does (lightning finds the ship, her bow throws
 *   up a wave, a gust runs over the water) is the layers' own (`lightning.ts`, `spray.ts`, `sea.ts`).
 *
 * Combos build gradually. The wind carries everything off the playfield within a second, so that falling
 * pieces stay clear; reduced motion and the effects intensity setting scale it all down.
 */

type Color = readonly [number, number, number];
const WATER: Color = [0.62, 0.74, 0.95];
const FOAM: Color = [0.5, 0.58, 0.72];

const between = (a: Color, b: Color, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The gust comes from the right: the blocks there go first. */
const reaches = (ctx: EffectContext, x: number): number => (1 - x / (ctx.cols - 1)) * 0.117;

function drops(ctx: EffectContext, clear: ClearInfo, strength: number, far: number): void {
  const rand = Math.random;
  const per = 3.6 * strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.6 : 1;
  for (const cell of clear.cells) {
    const n = ctx.bursts.budget(per);
    const p = ctx.cellToWorld(cell.x, cell.y);
    for (let i = 0; i < n; i++) {
      const own = rand() < 0.35;
      const c = own ? cell.color : between(cell.color, WATER, 0.75);
      const k = own ? 0.9 + rand() * 0.5 : 0.4 + rand() * 0.4;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + 0.1 + rand() * 0.4,
          vx: -(4.5 + rand() * 9) * far * pace,
          vy: (0.2 + rand() * 2.4) * far * pace,
          vz: -0.4 - rand() * 1.6,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: 0.03 + rand() * rand() * 0.07,
          life: 0.6 + rand() * 0.7,
          delay: reaches(ctx, cell.x) + rand() * 0.1,
          gravity: 4.5,
          drag: 0.25,
          shape: 'spark',
        },
        clear.time,
      );
    }
  }
}

/** Spindrift: soft veils off the cleared rows, dim enough to see the blocks through them. */
function veils(ctx: EffectContext, clear: ClearInfo, count: number, far: number): void {
  const rand = Math.random;
  const pace = ctx.reducedMotion ? 0.6 : 1;
  for (const row of clear.rows) {
    const n = ctx.bursts.budget(count * ctx.intensityScale * (ctx.reducedMotion ? 0.4 : 1));
    for (let i = 0; i < n; i++) {
      const x = rand() * (ctx.cols - 1);
      const p = ctx.cellToWorld(x, row);
      const k = 0.1 + rand() * 0.12;
      ctx.bursts.emit(
        {
          x: p.x,
          y: p.y + (rand() - 0.5) * 0.7,
          z: p.z - 0.3 - rand() * 0.6,
          vx: -(5 + rand() * 6) * far * pace,
          vy: 0.3 + rand() * 1.1,
          vz: -0.8 - rand() * 1.4,
          r: FOAM[0] * k,
          g: FOAM[1] * k,
          b: FOAM[2] * k,
          size: 0.4 + rand() * 0.6,
          life: 0.7 + rand() * 0.7,
          delay: reaches(ctx, x) + rand() * 0.14,
          gravity: 0.6,
          drag: 0.5,
          shape: 'soft',
          swirl: 0.5,
        },
        clear.time,
      );
    }
  }
}

export const stormSurge: LineClearEffect = {
  id: 'stormSurge',
  description: 'Cleared blocks come apart into spray that the gale tears away to the left; two lines and more with veils of spindrift, a QUAD the most.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    drops(ctx, clear, (0.8 + clear.intensity * 0.5) * build, quad ? 1.5 : 1);
    if (clear.lines >= 2) veils(ctx, clear, (quad ? 11 : 7) * build, quad ? 1.35 : 1);
  },
};

/** The world's entrance: a squall crosses the view. */
export const stormFront: TransitionEffect = {
  id: 'stormFront',
  description: 'A squall sweeps in: sheets of wind-driven rain and spray cross the view from right to left.',
  play(ctx, params) {
    const rand = Math.random;
    const colors = (params.colors as string[] | undefined) ?? [];
    const toRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
    const palette: readonly Color[] = colors.length > 0 ? colors.map(toRgb) : [WATER, FOAM];
    const n = ctx.bursts.budget(900 * ctx.intensityScale * (ctx.reducedMotion ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const c = palette[i % palette.length]!;
      const b = 0.35 + rand() * 0.5;
      ctx.bursts.emit(
        {
          x: 22 + rand() * 10,
          y: -14 + rand() * 36,
          z: -6 - rand() * 20,
          vx: -26 - rand() * 14,
          vy: -12 - rand() * 6,
          vz: 0,
          r: c[0] * b,
          g: c[1] * b,
          b: c[2] * b,
          size: 0.06 + rand() * 0.06,
          life: 1.4 + rand() * 0.8,
          delay: rand() * ctx.duration * 0.7,
          gravity: 0,
          drag: 0,
          shape: 'spark',
          swirl: 0,
        },
        ctx.time,
      );
    }
  },
};
