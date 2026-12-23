/* global console, process */
/**
 * What has to follow when a tree or a wet patch is moved in `grove.ts`: the pools of shade on the
 * floor (stage.json) and the feet of the firs (slots.json). Prints both, ready to paste, and names
 * every place in slots.json that is now in the way: in the calm cone, in a wet patch, in a trunk.
 * Changes no file.
 *
 *   node docs/handoff/monarch-grove/places.mjs
 */
import { json, world } from './load.mjs';

const { TREES, PUDDLES, clearHalf } = await world('grove.ts');
const tenth = (v) => Math.round(v * 10) / 10;
const trunks = TREES.filter((t) => !t.spray);

console.log('stage.json, layer "floor", params.shade:');
const pools = [
  ...trunks.filter((t) => t.size !== 'far').map((t) => ({ at: [tenth(t.x), tenth(t.z)], radius: t.size === 'near' ? 7 : 9, strength: 0.75 })),
  ...PUDDLES.map((p) => ({ at: [tenth(p.x), tenth(p.z)], radius: tenth(Math.max(p.rx, p.rz) * 1.35), strength: 0.7 })),
];
console.log(pools.map((pool) => `  ${JSON.stringify(pool)}`).join(',\n'));

console.log('\nslots.json, slot "firs", params.instances (keep each yaw):');
for (const t of trunks) console.log(`  {"position": [${tenth(t.x)}, 0, ${tenth(t.z)}], "scale": ${t.height}}  ${t.id}`);

/** Room each kind needs around its middle. */
const ROOM = { snags: 1.2, ferns: 1.4, logs: 2, 'young-firs': 1.6 };
let blocked = 0;
for (const slot of json('slots.json')) {
  const own = ROOM[slot.layer.id];
  if (own === undefined) continue;
  for (const { position } of slot.layer.params.instances) {
    const [x, , z] = position;
    const why = [];
    if (Math.abs(x) - own < clearHalf(z) + 1) why.push('in the calm cone');
    if (PUDDLES.some((p) => Math.hypot((x - p.x) / (p.rx + own), (z - p.z) / (p.rz + own)) < 1)) why.push('in a wet patch');
    if (trunks.some((t) => Math.hypot(x - t.x, z - t.z) < 2.6 + own)) why.push('in a trunk');
    if (why.length > 0) {
      blocked++;
      console.log(`${slot.layer.id} at ${position.join(', ')}: ${why.join(', ')}`);
    }
  }
}
console.log(blocked === 0 ? '\nEvery other place in slots.json is free.' : `\n${blocked} places to move.`);
process.exitCode = blocked === 0 ? 0 : 1;
