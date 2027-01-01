import { awayFromMiddle, type ClearInfo, type EffectContext, type LineClearEffect } from '@game/sdk';

/**
 * Enchanted Wilderness' line clears: the cleared blocks go up in spores, as a puffball does when
 * somebody touches it, and the gust that a clear sends through the wood carries them away to both
 * sides, past the ferns.
 *
 * - Every line: fine spores in the blocks' own green, some of them the pale green of the mushrooms.
 * - A QUAD: more of them, thrown further, and golden ones that hang in the air a little longer, as
 *   fireflies do. What the wood does (every mushroom shines, the stag calls, leaves come down) is the
 *   layers' own (`foxfire.ts`, `herd.ts`, `leaves.ts`, `flies.ts`).
 *
 * Combos build gradually. The spores leave the playfield within a second, so that falling pieces stay
 * clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
const FOX: Color = [0.4, 1, 0.7];
const GOLD: Color = [1, 0.78, 0.3];

const between = (a: Color, b: Color, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function spores(ctx: EffectContext, clear: ClearInfo, strength: number, far: number, gold: number): void {
  const rand = Math.random;
  const per = 3.8 * strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.6 : 1;
  for (const cell of clear.cells) {
    const n = ctx.bursts.budget(per);
    const p = ctx.cellToWorld(cell.x, cell.y);
    // The gust starts in the middle: what is there has the longest way.
    const out = 1.25 - Math.abs(p.x) * 0.06;
    for (let i = 0; i < n; i++) {
      const away = awayFromMiddle(p.x);
      const own = rand();
      const golden = own > 1 - gold;
      const c = golden ? GOLD : own < 0.55 ? cell.color : between(cell.color, FOX, 0.6);
      const k = golden ? 0.9 + rand() * 0.5 : 0.5 + rand() * 0.55;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + 0.1 + rand() * 0.4,
          vx: away * (2.2 + rand() * 5.2) * out * far * pace,
          vy: (0.4 + rand() * 1.7) * pace,
          vz: (-0.8 - rand() * 2.6) * pace,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: golden ? 0.05 + rand() * 0.05 : 0.03 + rand() * rand() * 0.07,
          life: golden ? 1.9 + rand() * 1.4 : 0.9 + rand() * 0.9,
          delay: Math.abs(p.x) * 0.012 + rand() * 0.12,
          gravity: -0.25,
          drag: 0.75,
          swirl: 1.1 + rand() * 1.1,
          shape: 'spark',
        },
        clear.time,
      );
    }
  }
}

export const sporesAway: LineClearEffect = {
  id: 'wildSporesAway',
  description: 'Cleared blocks go up in glowing spores that a gust carries off to both sides; a QUAD sends golden ones with them.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    spores(ctx, clear, (0.8 + clear.intensity * 0.5) * build, quad ? 1.7 : 1, quad ? 0.3 : 0.06);
  },
};
