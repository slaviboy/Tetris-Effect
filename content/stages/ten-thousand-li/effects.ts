import type { ClearInfo, EffectContext, LineClearEffect } from '@game/sdk';

/**
 * The line clears of Ten Thousand Li: what is cleared goes up in sparks, as from a signal fire, and the wind over the
 * ridge takes them along.
 *
 * - Every line: embers that leap out of the blocks, rise, bend to the right in the wind and go out one after the other;
 *   among them a few in the colour of the block they come from.
 * - A QUAD: more of them, higher. What the Wall does (the fires on the towers, the guns) is `beacons.ts`.
 *
 * Combos build gradually. All of it is gone within three seconds, thin enough that falling pieces stay clear; reduced
 * motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
/** Kept under white: brighter than this the screen would show it pale. */
const EMBER: Color = [1, 0.36, 0.06];
const GOLD: Color = [1, 0.66, 0.2];

function rise(ctx: EffectContext, clear: ClearInfo, strength: number, reach: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    // The wind comes from the left: that end goes first.
    const wait = (cell.x / (ctx.cols - 1)) * 0.16;
    const embers = ctx.bursts.budget(4.2 * share);
    for (let i = 0; i < embers; i++) {
      const lot = rand();
      const own = lot < 0.2 ? cell.color : EMBER;
      const heat = lot < 0.2 ? 0 : rand() ** 1.6;
      const k = 0.75 + rand() * 0.5;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.5,
          vx: (1.2 + rand() * 3.4) * reach * pace,
          vy: (1.6 + rand() * 5.2) * reach * pace,
          vz: (0.2 + rand() * 1.8) * pace,
          r: (own[0] + (GOLD[0] - own[0]) * heat) * k,
          g: (own[1] + (GOLD[1] - own[1]) * heat) * k,
          b: (own[2] + (GOLD[2] - own[2]) * heat) * k,
          size: 0.06 + rand() * rand() * 0.2,
          life: 1.1 + rand() * 1.5,
          delay: wait + rand() * 0.16,
          // Hot air carries them on.
          gravity: 0.7 + rand() * 1.3,
          drag: 1.5,
          swirl: 1.5,
          shape: rand() < 0.16 ? 'spark' : 'soft',
        },
        clear.time,
      );
    }
    // Glowing flakes that stay behind and sink.
    const flakes = ctx.bursts.budget(1.6 * share);
    for (let i = 0; i < flakes; i++) {
      const k = 0.5 + rand() * 0.5;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.95,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.4,
          vx: (0.6 + rand() * 1.8) * pace,
          vy: (0.2 + rand() * 1.6) * pace,
          vz: (0.1 + rand() * 1) * pace,
          r: cell.color[0] * k,
          g: cell.color[1] * k,
          b: cell.color[2] * k,
          size: 0.07 + rand() * 0.11,
          life: 1.3 + rand() * 1.3,
          delay: wait + 0.05 + rand() * 0.15,
          gravity: -(0.4 + rand() * 0.6),
          drag: 1.8,
          swirl: 1.2,
          shape: 'soft',
        },
        clear.time,
      );
    }
  }
}

export const risingSparks: LineClearEffect = {
  id: 'wallRisingSparks',
  description: 'Cleared blocks go up in sparks that the wind takes along.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    rise(ctx, clear, (0.85 + clear.intensity * 0.5) * build, quad ? 1.35 : 1);
  },
};
