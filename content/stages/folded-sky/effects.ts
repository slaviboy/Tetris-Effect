import { Color } from 'three/webgpu';
import { makeRecipeEffect, type TransitionEffect } from '@game/sdk';

/** Cleared rows fold into paper scraps that rise and turn like cranes taking off. */
export const foldIntoCranes = makeRecipeEffect(
  'foldIntoCranes',
  {
    shape: 'petal',
    perCell: 6,
    motion: 'rise',
    speed: [2, 5],
    gravity: 1.4,
    drag: 0.9,
    swirl: 2.2,
    life: [1.4, 2.4],
    size: [0.22, 0.42],
    color: 'mix',
    brightness: 1.3,
    secondary: { share: 0.4, shape: 'shard', motion: 'radial', speed: [3, 7], gravity: -3, life: [0.6, 1.1], size: [0.12, 0.24], color: 'white', brightness: 1.6 },
  },
  'Rows fold into paper scraps that rise like cranes.',
);

/** Entrance: sheets of paper fall and tumble across the view. */
export const paperFold: TransitionEffect = {
  id: 'paperFold',
  description: 'Sheets of coloured paper tumble in from above.',
  play(ctx) {
    const colours = ['#f4efe6', '#e85a4a', '#4a7ad8', '#f2c14e'].map((h) => new Color(h).convertSRGBToLinear());
    const n = ctx.bursts.budget(500 * ctx.intensityScale * (ctx.reducedMotion ? 0.35 : 1));
    for (let i = 0; i < n; i++) {
      const c = colours[i % colours.length]!;
      ctx.bursts.emit(
        { x: (Math.random() - 0.5) * 90, y: 14 + Math.random() * 8, z: -24 + Math.random() * 30, vx: 2 + Math.random() * 4, vy: -4 - Math.random() * 4, vz: 0, r: c.r, g: c.g, b: c.b, size: 0.3 + Math.random() * 0.4, life: 3 + Math.random() * 1.5, delay: Math.random() * ctx.duration * 0.7, drag: 0.4, swirl: 2.6, shape: 'petal' },
        ctx.time,
      );
    }
  },
};
