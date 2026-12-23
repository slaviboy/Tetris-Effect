/* global console, process, URL */
/**
 * Where a model can stand in the cave of Echo Hollow. The rock is a formula (`field.ts`), so a place
 * that looks free on a plan may lie behind a column or inside a bank: this asks the rock itself.
 * Changes no file.
 *
 *   node docs/handoff/echo-hollow/places.mjs rock <x> <z> <size> [lift]    a place on the rock; size: the longest side
 *   node docs/handoff/echo-hollow/places.mjs water <x> <z> <size> [lift]   the same, afloat on the lake
 *   node docs/handoff/echo-hollow/places.mjs find <left|right> <depth from> <depth to> <size>   the best places on dry rock
 *   node docs/handoff/echo-hollow/places.mjs loop <x> <z> <rx> <rz>        a round for fish, just under the surface
 *   node docs/handoff/echo-hollow/places.mjs air <x> <y> <z>               how far the nearest rock is (below 0: inside it)
 *
 * `across` is the tangent of the angle to the side: 0.21 the edge of the board, 0.31 of its boxes,
 * 0.36 the calm cone (stay outside), 0.68 the edge of a 16:9 picture, 0.90 of 21:9. `seen` is the
 * share of a square of that size which no rock hides from the player, `free` the share of its
 * surroundings that is air. Good places have both above 70 %.
 */
import { readFileSync } from 'node:fs';
import { Cave, EYE } from '../../../content/stages/echo-hollow/field.ts';

const stage = JSON.parse(readFileSync(new URL('../../../content/stages/echo-hollow/stage.json', import.meta.url), 'utf8'));
const { seed = 11, lake = -12.5 } = stage.environment.layers.find((l) => l.id === 'cave').params;
const cave = Cave.now({ seed, lake });
const hit = { x: 0, y: 0, z: 0 };

const n = (v, digits = 1) => v.toFixed(digits);
const percent = (v) => `${Math.round(100 * v)} %`;
const depthOf = (z) => EYE.z - z;
const across = (x, z) => (x - EYE.x) / depthOf(z);
/** Nothing stands between the eye and this place. */
const visible = (x, y, z) => {
  const far = Math.hypot(x - EYE.x, y - EYE.y, depthOf(z));
  const first = cave.look(across(x, z), (y - EYE.y) / depthOf(z), hit);
  return first < 0 || first > far - 0.8;
};
const shareOf = (places, test) => places.filter((p) => test(...p)).length / places.length;
const front = (x, z, foot, size) => [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((h) => [-0.35, 0, 0.35].map((w) => [x + w * size, foot + h * size, z]));
const round = (x, z, foot, size) => [0.3, 0.6, 0.9].flatMap((h) => Array.from({ length: 12 }, (_, i) => [x + Math.cos((i * Math.PI) / 6) * size * 0.35, foot + h * size, z + Math.sin((i * Math.PI) / 6) * size * 0.35]));
const isAir = (x, y, z) => cave.air(x, y, z) > 0;

function judge(x, z, size, foot) {
  return { x, z, size, foot, seen: shareOf(front(x, z, foot, size), (...p) => isAir(...p) && visible(...p)), free: shareOf(round(x, z, foot, size), isAir) };
}
function print({ x, z, size, foot, seen, free }) {
  const pixels = (1407 * size) / Math.hypot(depthOf(z), x);
  const calm = Math.abs(across(x, z)) - (0.35 * size) / depthOf(z) < 0.36 ? '  REACHES INTO THE CALM CONE' : '';
  console.log(`[${n(x)}, ${n(z)}] across ${n(across(x, z), 2)}, depth ${n(depthOf(z), 0)}, foot at ${n(foot)}, size ${size} = ${n(pixels, 0)} px at 1080 lines, seen ${percent(seen)}, free ${percent(free)}${calm}`);
}

const [what, ...rest] = process.argv.slice(2);
const [a, b, c, d = 0] = rest.map(Number);
if (what === 'rock') print(judge(a, b, c, cave.floor(a, b) + d));
else if (what === 'water') {
  console.log(`the bed is ${n(lake - cave.floor(a, b))} under the surface`);
  print(judge(a, b, c, lake + d));
} else if (what === 'air') console.log(n(cave.air(a, b, c), 2));
else if (what === 'find' && (rest[0] === 'left' || rest[0] === 'right')) {
  const [from, to, size] = rest.slice(1).map(Number);
  const found = [];
  for (let depth = from; depth <= to; depth += 2) {
    for (let side = 0.4; side <= 0.88; side += 0.02) {
      const x = (rest[0] === 'left' ? -1 : 1) * side * depth;
      const z = EYE.z - depth;
      const foot = cave.floor(x, z);
      if (foot > lake - 0.2 && foot < lake + 7) found.push(judge(x, z, size, foot));
    }
  }
  found.sort((p, q) => q.seen + 0.7 * q.free - p.seen - 0.7 * p.free);
  const best = [];
  for (const p of found) if (best.length < 6 && best.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 7)) best.push(p);
  best.forEach(print);
} else if (what === 'loop') {
  const places = Array.from({ length: 48 }, (_, i) => [a + c * Math.cos((i * Math.PI) / 24), b + d * Math.sin((i * Math.PI) / 24)]);
  const sides = places.map(([x, z]) => Math.abs(across(x, z)));
  console.log(`highest bed ${n(Math.max(...places.map((p) => cave.floor(...p))))} (the lake: ${lake}), least room to the side ${n(Math.min(...places.map(([x, z]) => cave.air(x, lake + 0.3, z))))}`);
  console.log(`across ${n(Math.min(...sides), 2)} to ${n(Math.max(...sides), 2)}, seen ${percent(shareOf(places, (x, z) => visible(x, lake + 0.05, z)))} of the way, one unit = ${n(1407 / Math.hypot(a, depthOf(b)), 0)} px at 1080 lines`);
} else {
  console.error('usage: places.mjs rock|water <x> <z> <size> [lift] | find <left|right> <depth from> <depth to> <size> | loop <x> <z> <rx> <rz> | air <x> <y> <z>');
  process.exit(2);
}
