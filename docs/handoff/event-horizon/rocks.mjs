/* global console, URL */
// When is each asteroid of Event Horizon in the picture? One letter for ten seconds, over twelve
// minutes: l on the left, r on the right, a dot out of sight; the last line counts them. The six
// that are always there (`from` 0) are spaced so that this count never reaches 0 in either format.
//   node docs/handoff/event-horizon/rocks.mjs
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../../../content/stages/event-horizon/stage.json', import.meta.url), 'utf8'));
const { hole, rocks } = manifest.environment.layers.find((l) => l.id === 'rocks').params;
const DEG = Math.PI / 180;
const [cx, cy] = hole.offset.map((a) => Math.tan(a * DEG));
/** Half width and half height of the picture, as tangents from the view axis. */
const PICTURES = { '21:9': [0.91, 0.384], '16:9': [0.683, 0.384] };

for (const [name, [w, h]] of Object.entries(PICTURES)) {
  const count = Array(72).fill(0);
  let nearest = 90;
  console.log(name);
  rocks.forEach((r, i) => {
    let line = '';
    for (let k = 0; k < count.length; k++) {
      // As `rockAt` in rocks.ts.
      const a = r.at * DEG + (2 * Math.PI * 10 * k) / r.turn;
      const [x, y] = [cx + r.reach * Math.cos(a), cy + r.reach * Math.sin(a)];
      const half = r.size / r.distance / 2;
      const seen = Math.abs(x) < w + 0.2 * half && Math.abs(y) < h + 0.2 * half;
      line += seen ? (x < 0 ? 'l' : 'r') : '.';
      if (seen) nearest = Math.min(nearest, Math.atan(Math.hypot(x, y) - half) / DEG);
      if (seen && !r.from) count[k]++;
    }
    console.log(`  ${i} ${line} ${Math.round((r.size / r.distance) * 1410)} px long${r.from ? `, from daylight ${r.from}` : ''}`);
  });
  console.log(`  n ${count.join('')} fewest ${Math.min(...count)}; nearest to the view axis ${nearest.toFixed(1)} degrees`);
}
