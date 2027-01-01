import { awayFromMiddle, type ClearInfo, type EffectContext, type LineClearEffect } from '@game/sdk';

/**
 * The Veil's line clears: the cleared blocks come apart into mist. Every block dissolves into delicate
 * wisps that lift and drift off sideways, tinted with its own colour fading into the cold grey of the
 * fog, and into a few fine motes. Each step of a combo adds a little more. The particles are dim and
 * leave the playfield quickly, so the board never lies under smoke; reduced motion and the effects
 * intensity setting scale everything down. What the wood does (the mist opens, and at a QUAD the giant
 * looks up) is the layers' own (`stag.ts`, `air.ts`).
 */

const FOG: [number, number, number] = [0.42, 0.47, 0.55];

function mixc(a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function dissolve(ctx: EffectContext, clear: ClearInfo, strength: number): void {
  const rand = Math.random;
  const per = 3.2 * strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  for (const cell of clear.cells) {
    const n = ctx.bursts.budget(per);
    const p = ctx.cellToWorld(cell.x, cell.y);
    for (let i = 0; i < n; i++) {
      const tint = mixc(cell.color, FOG, 0.45 + rand() * 0.35);
      const b = 0.32 + rand() * 0.22;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + 0.2 + rand() * 0.4,
          vx: awayFromMiddle(p.x) * (0.6 + rand() * 1.6),
          vy: 0.4 + rand() * 1.1,
          vz: -0.4 - rand() * 1.2,
          r: tint[0] * b,
          g: tint[1] * b,
          b: tint[2] * b,
          size: 0.45 + rand() * 0.75,
          life: 1.3 + rand() * 1.4,
          delay: rand() * 0.12,
          gravity: 0.5,
          drag: 0.9,
          shape: 'soft',
          swirl: 1.6 + rand() * 0.8,
        },
        clear.time,
      );
    }
    // A few fine motes that catch the light as the block comes apart.
    const m = ctx.bursts.budget(per * 0.5);
    for (let i = 0; i < m; i++) {
      const c = mixc(cell.color, [0.8, 0.86, 0.95], 0.5);
      ctx.bursts.emit({ x: p.x + (rand() - 0.5) * 0.8, y: p.y + (rand() - 0.5) * 0.8, z: p.z + 0.4, vx: awayFromMiddle(p.x) * rand() * 2.2, vy: 0.6 + rand() * 1.8, vz: -rand() * 1.5, r: c[0] * 0.9, g: c[1] * 0.9, b: c[2] * 0.9, size: 0.07 + rand() * 0.08, life: 1.4 + rand() * 1.2, delay: rand() * 0.2, gravity: 0.8, drag: 1.1, shape: 'soft', swirl: 2.4 }, clear.time);
    }
  }
}

export const veilDissolve: LineClearEffect = {
  id: 'veilDissolve',
  description: 'Cleared blocks come apart into wisps of mist and fine motes that drift off sideways.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    dissolve(ctx, clear, (0.8 + clear.intensity * 0.5) * build);
  },
};
