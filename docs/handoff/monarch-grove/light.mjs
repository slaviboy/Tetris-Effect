/* global console, process */
/**
 * What the player sees of a whole tree through the run, asleep and awake: the mean over wings turned
 * every way, in the open and under others, after the host's night has taken its share. Linear RGB.
 * Run it after changing `light`, `glow` or `tint` of the `monarchs` layer:
 *
 *   node docs/handoff/monarch-grove/light.mjs
 *   node docs/handoff/monarch-grove/light.mjs '{"dawn": 0.6, "sunStrength": 1.2}'
 *
 * A woken tree must be clearly redder than a sleeping one at every hour, and no channel may pass
 * 0.78 by much: above that the tone curve bleaches orange to salmon (the brighter values at night
 * are the warm light along the edges, which is meant to shine).
 */
import { params, sdk, world } from './load.mjs';

const M = await world('motion.ts');
const L = await world('light.ts');
const S = await world('swarm.ts');
const p = S.monarchSwarm.schema.parse(params('monarchs'));
const lamps = S.lamps({ ...p.light, ...JSON.parse(process.argv[2] ?? '{}') }, p.glow);
const n = (v) => new M.Num(v);
const vec = ([x, y, z]) => ({ x: n(x), y: n(y), z: n(z) });

/** The three colours of a wing and their shares of it. */
const PAINTS = [
  { share: 0.56, color: [0.62, 0.2, 0.025], edge: 0.2 },
  { share: 0.27, color: [0.03, 0.02, 0.015], edge: 1 },
  { share: 0.17, color: [0.75, 0.7, 0.6], edge: 1 },
];

function tree(day, sun, open) {
  const rand = sdk.seeded(3);
  const count = 3000;
  const sum = [0, 0, 0];
  let top = 0;
  for (let k = 0; k < count; k++) {
    const y = rand() * 2 - 1;
    const turn = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const lot = rand();
    const paint = lot < PAINTS[0].share ? PAINTS[0] : lot < PAINTS[0].share + PAINTS[1].share ? PAINTS[1] : PAINTS[2];
    const pane = { paint: vec(paint.color), edge: n(paint.edge), face: vec([r * Math.cos(turn), y, r * Math.sin(turn)]), eye: vec([0, 0, 1]), sun: n(sun), shade: n(0.25 + 0.75 * rand()), open: n(open), day: n(day), glow: n(p.glow.strength), bright: n(1) };
    const [a, b] = [L.asSeen(L.wingLight(pane, lamps), n(day)), L.asSeen(L.edgeLight(pane, lamps), n(day))];
    [a.x.v + b.x.v, a.y.v + b.y.v, a.z.v + b.z.v].forEach((v, c) => {
      sum[c] += v / count;
      top = Math.max(top, v);
    });
  }
  const luma = 0.2126 * sum[0] + 0.7152 * sum[1] + 0.0722 * sum[2];
  return `${sum.map((v) => v.toFixed(3)).join(' ')}  luminance ${luma.toFixed(3)}  brightest ${top.toFixed(2)}`;
}

for (const day of [0, 0.05, 0.2, 0.5, 1]) console.log(`daylight ${day}\n  asleep ${tree(day, 0, 0.3)}\n  awake  ${tree(day, 1, 0.6)}`);
