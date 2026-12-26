import type { ClearInfo, EffectContext, LineClearEffect } from '@game/sdk';

/**
 * The line clears of Open Arms: what is cleared opens to both sides, as arms do, and goes down as golden rain, the
 * glitter that hangs in the air on New Year's Eve when a great shell has burst.
 *
 * - Every line: stars that leap up and outwards from the middle, stop in the air and sink, gold among them, and finer
 *   glitter that stays behind and thins out.
 * - A QUAD: more of both, higher. What the city does (the chain of shells along Ipanema, the willows on both sides of
 *   the board, the floodlight of the statue) is `fireworks.ts` and `summit.ts`.
 *
 * Combos build gradually. All of it is gone within three seconds, thin enough that falling pieces stay
 * clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
/** Kept under white: brighter than this the screen would show it pale. */
const GOLD: Color = [1, 0.6, 0.14];
const WHITE: Color = [1, 0.95, 0.84];

function open(ctx: EffectContext, clear: ClearInfo, strength: number, reach: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    // From the middle outwards: the inner ones go first and the outer ones farthest.
    const aside = (cell.x - 4.5) / 4.5;
    const wait = Math.abs(aside) * 0.14;
    const stars = ctx.bursts.budget(3.2 * share);
    for (let i = 0; i < stars; i++) {
      const golden = rand() < 0.75;
      const heat = rand() * rand() * 0.35;
      const own = golden ? GOLD : cell.color;
      const k = golden ? 0.85 + rand() * 0.45 : 0.8 + rand() * 0.6;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.5,
          vx: (aside * 7.5 * reach + (rand() - 0.5) * 3) * pace,
          vy: (2.2 + rand() * 6.5) * reach * pace,
          vz: (0.3 + rand() * 2.2) * pace,
          r: (own[0] + (WHITE[0] - own[0]) * heat) * k,
          g: (own[1] + (WHITE[1] - own[1]) * heat) * k,
          b: (own[2] + (WHITE[2] - own[2]) * heat) * k,
          size: 0.11 + rand() * rand() * 0.22,
          life: 1.4 + rand() * 1.2,
          delay: wait + rand() * 0.12,
          gravity: -(1.7 + rand() * 1.5),
          drag: 2.1,
          swirl: 0.5,
          shape: rand() < 0.2 ? 'spark' : 'soft',
        },
        clear.time,
      );
    }
    const glitter = ctx.bursts.budget(4 * share);
    for (let i = 0; i < glitter; i++) {
      const k = 0.55 + rand() * 0.65;
      const own = rand() < 0.8 ? GOLD : cell.color;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95 + aside * 0.8,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.4,
          vx: (aside * 3 * reach + (rand() - 0.5) * 2.2) * pace,
          vy: (0.4 + rand() * 3.4) * reach * pace,
          vz: (0.2 + rand() * 1.2) * pace,
          r: own[0] * k,
          g: own[1] * k,
          b: own[2] * k,
          size: 0.055 + rand() * 0.09,
          life: 1.5 + rand() * 1.4,
          delay: wait + 0.06 + rand() * 0.2,
          gravity: -(0.7 + rand() * 0.8),
          drag: 1.7,
          swirl: 1.1,
          shape: 'soft',
        },
        clear.time,
      );
    }
  }
}

export const goldenRain: LineClearEffect = {
  id: 'rioGoldenRain',
  description: 'Cleared blocks open to both sides and sink as golden glitter.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    open(ctx, clear, (0.85 + clear.intensity * 0.5) * build, quad ? 1.3 : 1);
  },
};
