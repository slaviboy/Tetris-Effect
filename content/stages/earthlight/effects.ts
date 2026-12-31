import { Color } from 'three/webgpu';
import { makeRecipeEffect, type TransitionEffect } from '@game/sdk';

/** Cleared rows fall apart into beads of glass, which fly as they do on the Moon: straight, far, and slowly down again. */
export const glassBeads = makeRecipeEffect(
  'glassBeads',
  {
    shape: 'soft',
    perCell: 12,
    motion: 'radial',
    speed: [1.5, 6],
    gravity: -2.4,
    drag: 0.12,
    swirl: 0,
    life: [1.6, 3],
    size: [0.06, 0.15],
    color: 'mix',
    brightness: 1.5,
    streak: false,
    secondary: { share: 0.35, shape: 'soft', motion: 'up', speed: [2, 6.5], gravity: -2.4, drag: 0.05, life: [2, 3.4], size: [0.04, 0.09], color: 'white', brightness: 1.3 },
  },
  'Rows fall apart into beads of volcanic glass that fly in the weak gravity of the Moon.',
);

/** Entrance: dust of the Moon goes up from below and comes down again, without any air to hold it. */
export const moonDust: TransitionEffect = {
  id: 'moonDust',
  description: 'Fine dust rises in arcs from below and falls again.',
  play(ctx) {
    const colours = ['#cfd8ea', '#8fa8d8', '#ffd9a8', '#ff8a3c'].map((h) => new Color(h).convertSRGBToLinear());
    const n = ctx.bursts.budget(620 * ctx.intensityScale * (ctx.reducedMotion ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const c = colours[i % 9 === 0 ? 3 : i % 3]!;
      const side = Math.random() - 0.5;
      ctx.bursts.emit(
        { x: side * 70, y: -15 - Math.random() * 4, z: -26 + Math.random() * 28, vx: side * 5, vy: 9 + Math.random() * 6, vz: 0, r: c.r, g: c.g, b: c.b, size: 0.08 + Math.random() ** 2 * 0.22, life: 3 + Math.random() * 1.6, delay: Math.random() * ctx.duration * 0.6, drag: 0, gravity: -5, shape: 'soft' },
        ctx.time,
      );
    }
  },
};
