import type { ClearInfo, EffectContext, LineClearEffect } from '@game/sdk';

/**
 * The line clears of Broken Skyline: what was there glows through, turns to ash, and a blast takes it away.
 *
 * - Every line: from its middle to the walls the blocks burn up, white for a moment in the host's own way, then they are
 *   embers and grey flakes. A breath later the blast comes: everything is torn to both sides, slows down and sinks.
 * - A QUAD: the lowest row first, and a stronger blast. What the world does (the great bomb) is `air.ts`.
 *
 * Combos build gradually. All of it is gone within three seconds, thin enough that falling pieces stay clear; reduced
 * motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
/** Kept under white: brighter than this the screen would show it pale. */
const HOT: Color = [1, 0.62, 0.24];
const EMBER: Color = [0.98, 0.3, 0.06];
const ASH: Color = [0.34, 0.32, 0.31];
/** Seconds from the middle of a row to its walls. */
const RUN = 0.16;

function burn(ctx: EffectContext, clear: ClearInfo, strength: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.5 : 1;
  const rows = [...new Set(clear.cells.map((cell) => cell.y))].sort((a, b) => a - b);
  const blast = 1 + 0.22 * (rows.length - 1);
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    const from = ctx.cellToWorld((ctx.cols - 1) / 2, cell.y);
    const off = p.x - from.x;
    const half = Math.max(1, ctx.cols / 2);
    const away = off === 0 ? (rand() < 0.5 ? -1 : 1) : Math.sign(off);
    const wait = rows.indexOf(cell.y) * 0.05 + Math.min(1, Math.abs(off) / half) * RUN;
    const embers = ctx.bursts.budget(5.2 * share);
    for (let i = 0; i < embers; i++) {
      const lot = rand();
      const own = lot < 0.2 ? cell.color : lot < 0.55 ? HOT : EMBER;
      const k = 0.7 + rand() * 0.3;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.5,
          vx: away * (1.5 + rand() * 5.5) * blast * pace,
          vy: (rand() * 2.6 - 0.5) * pace,
          vz: (0.2 + rand() * 1.1) * pace,
          r: own[0] * k,
          g: own[1] * k,
          b: own[2] * k,
          size: 0.05 + rand() * rand() * 0.1,
          life: 0.9 + rand() * 1.3,
          delay: wait + rand() * 0.1,
          gravity: 0.5 + rand() * 0.7,
          drag: 2.1,
          swirl: 1.1,
          shape: 'soft',
        },
        clear.time,
      );
    }
    const flakes = ctx.bursts.budget(3.4 * share);
    for (let i = 0; i < flakes; i++) {
      const k = 0.6 + rand() * 0.6;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + 0.1 + rand() * 0.5,
          vx: away * (0.8 + rand() * 4.2) * blast * pace,
          vy: (rand() * 1.7 - 0.2) * pace,
          vz: (0.1 + rand() * 1.2) * pace,
          r: ASH[0] * k,
          g: ASH[1] * k,
          b: ASH[2] * k,
          size: 0.12 + rand() * rand() * 0.2,
          life: 1.5 + rand() * 1.5,
          delay: wait + 0.05 + rand() * 0.12,
          gravity: -(0.35 + rand() * 0.7),
          drag: 1.7,
          swirl: 1.9,
          shape: 'petal',
        },
        clear.time,
      );
    }
  }
}

export const burnAway: LineClearEffect = {
  id: 'skylineBurnAway',
  description: 'The blocks burn through from the middle of the row to the walls, and a blast takes their embers and their ash to both sides.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    burn(ctx, clear, (0.85 + clear.intensity * 0.45) * build);
  },
};
