import type { ClearInfo, EffectContext, LineClearEffect } from '@prismfall/sdk';

/**
 * The line clears of Eternal City: cleared blocks go to rose leaves, as the Romans strewed them at their
 * feasts. The warm air over the fires takes them up, and with them go sparks.
 *
 * - Every line: small leaves in the blocks' crimson, some of them paler, and a few golden sparks between them.
 * - A QUAD: more of both, higher up. What the city does (the altars flare up, the signal fires on the
 *   aqueduct, the galley's salute) is the layers' own (`city.ts`, `fires.ts`, `galley.ts`).
 *
 * Combos build gradually. All of it leaves the playfield within two seconds, thin enough that falling
 * pieces stay clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
const PALE: Color = [1, 0.62, 0.66];
const GOLD: Color = [1, 0.62, 0.2];

const between = (a: Color, b: Color, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function roses(ctx: EffectContext, clear: ClearInfo, strength: number, lift: number): void {
  const rand = Math.random;
  const share = strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  const pace = ctx.reducedMotion ? 0.55 : 1;
  for (const cell of clear.cells) {
    const p = ctx.cellToWorld(cell.x, cell.y);
    // It begins in the middle of the rows and runs to their ends.
    const wait = Math.abs(cell.x - 4.5) * 0.022;
    const leaves = ctx.bursts.budget(3.4 * share);
    for (let i = 0; i < leaves; i++) {
      const own = rand();
      const c = between(cell.color, PALE, own < 0.72 ? rand() * 0.18 : 0.4 + rand() * 0.45);
      const k = 0.95 + rand() * 0.75;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + rand() * 0.5,
          vx: ((cell.x - 4.5) * 0.42 + (rand() - 0.5) * 3.4) * pace,
          vy: (2.2 + rand() * 5.6) * lift * pace,
          vz: (0.6 + rand() * 2.8) * pace,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: 0.16 + rand() * rand() * 0.2,
          life: 1.15 + rand() * 0.95,
          delay: wait + rand() * 0.12,
          gravity: -1.7 - rand() * 1.6,
          drag: 1.1,
          swirl: 1.8 + rand() * 1.8,
          shape: 'petal',
        },
        clear.time,
      );
    }
    const sparks = ctx.bursts.budget(1.7 * share * lift);
    for (let i = 0; i < sparks; i++) {
      const k = 0.7 + rand() * 0.8;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.7,
          z: p.z + rand() * 0.4,
          vx: (rand() - 0.5) * 2.2 * pace,
          vy: (3.5 + rand() * 6) * lift * pace,
          vz: (0.4 + rand() * 1.6) * pace,
          r: GOLD[0] * k,
          g: GOLD[1] * k,
          b: GOLD[2] * k,
          size: 0.026 + rand() * 0.045,
          life: 0.6 + rand() * 0.8,
          delay: wait + rand() * 0.2,
          gravity: 1.2,
          drag: 0.7,
          swirl: 2.2,
          shape: 'spark',
        },
        clear.time,
      );
    }
  }
}

export const rosesAway: LineClearEffect = {
  id: 'romeRosesAway',
  description: 'Cleared blocks go to rose leaves that the warm air of the fires carries up, with golden sparks among them.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    roses(ctx, clear, (0.85 + clear.intensity * 0.5) * build, quad ? 1.35 : 1);
  },
};
