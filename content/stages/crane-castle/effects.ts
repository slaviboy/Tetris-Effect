import type { ClearInfo, EffectContext, LineClearEffect } from '@game/sdk';

/**
 * The line clears of Crane Castle: one long cut with a sword, and what was there falls apart into petals.
 *
 * - Every line: a thin edge of light that runs along the row and swells for a moment, never a flash; behind it the blocks
 *   come apart into cherry petals that the wind takes to the left, among them a few in the colour of their block.
 * - A QUAD: four cuts, one just after the other, from alternate sides, and more petals. What the castle does (the ninja, the
 *   light in the garden) is `shinobi.ts` and `air.ts`.
 *
 * Combos build gradually. All of it is gone within three seconds, thin enough that falling pieces stay clear; reduced
 * motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
/** Kept under white: brighter than this the screen would show it pale. */
const PETAL: Color = [0.95, 0.3, 0.5];
const PALE: Color = [0.98, 0.56, 0.7];
const STEEL: Color = [0.86, 0.93, 1];
/** Seconds the blade takes from one wall to the other. */
const CUT = 0.17;

function cut(ctx: EffectContext, clear: ClearInfo, strength: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  const rows = [...new Set(clear.cells.map((cell) => cell.y))].sort((a, b) => b - a);
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    const row = rows.indexOf(cell.y);
    // From the right to the left, the next row back again.
    const along = row % 2 ? cell.x / 9 : 1 - cell.x / 9;
    const wait = row * 0.07 + along * CUT;
    const heading = row % 2 ? 1 : -1;
    // The edge of the blade: fine sparks that stay on the line and go out where they are.
    const edge = ctx.bursts.budget(1.6 * share);
    for (let i = 0; i < edge; i++) {
      const k = 0.6 + rand() * 0.4;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5),
          y: p.y + (rand() - 0.5) * 0.05,
          z: p.z + 0.5 + rand() * 0.1,
          vx: heading * (0.6 + rand() * 2.2) * pace,
          vy: (rand() - 0.5) * 0.3,
          vz: 0.1,
          r: STEEL[0] * k,
          g: STEEL[1] * k,
          b: STEEL[2] * k,
          size: 0.05 + rand() * 0.05,
          life: 0.35 + rand() * 0.35,
          delay: wait + rand() * 0.02,
          gravity: 0,
          drag: 5,
          swirl: 0,
          shape: 'soft',
        },
        clear.time,
      );
    }
    const petals = ctx.bursts.budget(6.4 * share);
    for (let i = 0; i < petals; i++) {
      const lot = rand();
      const own = lot < 0.16 ? cell.color : lot < 0.46 ? PALE : PETAL;
      const k = 0.7 + rand() * 0.3;
      // What is over the cut flies up, what is under it falls.
      const over = rand() < 0.6 ? 1 : -1;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + over * rand() * 0.45,
          z: p.z + rand() * 0.5,
          vx: (heading * (0.5 + rand() * 1.8) - 0.9) * pace,
          vy: (over * (0.6 + rand() * 2.6) + 0.5) * pace,
          vz: (0.2 + rand() * 1.5) * pace,
          r: own[0] * k,
          g: own[1] * k,
          b: own[2] * k,
          size: 0.19 + rand() * rand() * 0.26,
          life: 1.5 + rand() * 1.5,
          delay: wait + 0.03 + rand() * 0.08,
          gravity: -(0.5 + rand() * 0.9),
          drag: 1.5,
          swirl: 1.7,
          shape: 'petal',
        },
        clear.time,
      );
    }
  }
}

export const petalCut: LineClearEffect = {
  id: 'cranePetalCut',
  description: 'A sword cuts the row from wall to wall, and the blocks fall apart into cherry petals.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    cut(ctx, clear, (0.85 + clear.intensity * 0.45) * build);
  },
};
