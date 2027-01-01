import { awayFromMiddle, type ClearInfo, type EffectContext, type LineClearEffect, type TransitionEffect } from '@game/sdk';

/**
 * The Web's line clears, made of what is there: dew and silk.
 *
 * - Every line: the blocks come apart into drops, which fall out of the board like dew off a shaken
 *   thread, a few of them still with the block's own light in them.
 * - Two lines and more: threads fly out of the rows to both sides, strung with beads.
 * - A QUAD: more of both, thrown further. What the meadow does (the web shakes, its dew rains down,
 *   fireflies start up) is the layers' own (`silk.ts`, `sky.ts`).
 *
 * Combos build gradually. The particles leave the playfield quickly, so that falling pieces stay
 * clear; reduced motion and the effects intensity setting scale everything down.
 */

type Color = readonly [number, number, number];
const VIOLET: Color = [0.42, 0.3, 0.72];
const SILK: Color = [0.62, 0.66, 0.78];
const WATER: Color = [0.72, 0.84, 1];

const between = (a: Color, b: Color, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function drops(ctx: EffectContext, clear: ClearInfo, strength: number, far: number): void {
  const rand = Math.random;
  const per = 3.4 * strength * ctx.intensityScale * (ctx.reducedMotion ? 0.5 : 1);
  for (const cell of clear.cells) {
    const n = ctx.bursts.budget(per);
    const p = ctx.cellToWorld(cell.x, cell.y);
    for (let i = 0; i < n; i++) {
      const away = awayFromMiddle(p.x);
      const own = rand() < 0.3;
      const c = own ? between(cell.color, VIOLET, 0.35) : between(cell.color, WATER, 0.7);
      const k = own ? 1 + rand() * 0.5 : 0.45 + rand() * 0.4;
      ctx.bursts.emit(
        {
          x: p.x + (rand() - 0.5) * 0.9,
          y: p.y + (rand() - 0.5) * 0.9,
          z: p.z + 0.1 + rand() * 0.5,
          vx: away * (0.6 + rand() * 1.9) * far,
          vy: 0.3 + rand() * 1.5 * far,
          vz: -0.3 - rand() * 1.4,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: 0.035 + rand() * rand() * 0.075,
          life: 0.8 + rand() * 0.8,
          delay: rand() * 0.16,
          gravity: 5.5,
          drag: 0.35,
          shape: 'spark',
        },
        clear.time,
      );
    }
  }
}

/** Threads thrown out of the board's cleared rows: beads along each way. */
function threads(ctx: EffectContext, clear: ClearInfo, count: number, reach: number, brightness: number): void {
  const rand = Math.random;
  const scale = ctx.intensityScale * (ctx.reducedMotion ? 0.4 : 1);
  const rows = clear.rows.length ? clear.rows : [0];
  const middle = rows.reduce((a, b) => a + b, 0) / rows.length;
  const centre = ctx.cellToWorld((ctx.cols - 1) / 2, middle);
  const wall = Math.abs(ctx.cellToWorld(-0.5, middle).x);
  const n = Math.max(4, Math.round(count * scale));
  for (let s = 0; s < n; s++) {
    // To the sides, out of the board, never up over the playfield.
    const side = s % 2 === 0 ? -1 : 1;
    const angle = (rand() - 0.5) * 1.3;
    const [dx, dy] = [Math.cos(angle) * side, Math.sin(angle) * 0.6];
    const beads = ctx.bursts.budget(10 * scale);
    for (let b = 0; b < beads; b++) {
      const f = (b + 1) / beads;
      const speed = reach * f * (0.85 + rand() * 0.2);
      const c = between(SILK, VIOLET, rand() * 0.35);
      const k = brightness * (1 - f * 0.4);
      ctx.bursts.emit(
        {
          x: centre.x + dx * (wall + 0.2),
          y: centre.y + dy * 2,
          z: centre.z - 0.4,
          vx: dx * speed,
          vy: dy * speed + (rand() - 0.5) * 0.3,
          vz: -0.5 - rand() * 1.5,
          r: c[0] * k,
          g: c[1] * k,
          b: c[2] * k,
          size: 0.026 + rand() * 0.028,
          life: 1.1 + rand() * 0.7,
          delay: f * 0.18 + rand() * 0.04,
          gravity: 0.5,
          drag: 1.4,
          shape: 'spark',
        },
        clear.time,
      );
    }
  }
}

export const silkUnravel: LineClearEffect = {
  id: 'webSilkUnravel',
  description: 'Blocks come apart into drops of dew that fall out of the board; two lines and more throw threads strung with beads to both sides, a QUAD the most.',
  trigger(ctx, clear) {
    const build = 1 + Math.min(1, Math.max(0, clear.combo) / 8) * 0.6;
    const quad = clear.lines >= 4 || clear.perfectClear;
    drops(ctx, clear, (0.8 + clear.intensity * 0.5) * build, quad ? 1.9 : 1);
    if (clear.lines >= 2) threads(ctx, clear, (quad ? 24 : 10 + clear.lines * 3) * build, (quad ? 26 : 16) * build, quad ? 1.5 : 1.05);
  },
};

export const webArrival: TransitionEffect = {
  id: 'webArrival',
  description: 'Gossamer drifts across the view, and drops glitter in it, as the meadow comes up.',
  play(ctx) {
    const scale = ctx.intensityScale * (ctx.reducedMotion ? 0.35 : 1);
    const rand = Math.random;
    const range = (a: number, b: number) => a + rand() * (b - a);
    // Threads on the wind: rows of fine beads that travel together.
    for (let i = 0, n = Math.round(26 * scale); i < n; i++) {
      const [x, y, z, lean, delay] = [range(-40, 30), range(-10, 17), range(-22, 2), range(-0.35, 0.35), rand() * ctx.duration * 0.7];
      const [vx, vy] = [range(1.2, 2.6), range(-0.2, 0.4)];
      const beads = ctx.bursts.budget(15);
      for (let b = 0; b < beads; b++) {
        const k = range(0.35, 0.8);
        ctx.bursts.emit({ x: x + b * 0.52, y: y + b * 0.52 * lean + 0.25 * Math.sin(b * 0.6 + i), z, vx, vy, vz: 0, r: SILK[0] * k, g: SILK[1] * k, b: SILK[2] * k, size: range(0.025, 0.05), life: range(2, 2.9), delay: delay + b * 0.02, drag: 0.4, swirl: 0.25, shape: 'spark' }, ctx.time);
      }
    }
  },
};
