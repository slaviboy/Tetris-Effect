/* global console, process */
/**
 * Runs the real motion of the monarchs on plain numbers (what `motion.ts` gives the shader) and
 * prints what cannot be judged from the code: how fast they go, how sharply they turn, how close
 * they come to the board, how many are in the air. Run it after changing `habits`, `temper`, the
 * RIVER or the STREAM.
 *
 *   node docs/handoff/monarch-grove/measure.mjs                  everything (a few seconds, up to a minute on a busy machine)
 *   node docs/handoff/monarch-grove/measure.mjs counts river     only these parts
 *
 * Parts: counts night day far wake clear lock river rivers away
 *
 * - "fastest": world units a second. By day and after a clear under 30 looks like a butterfly; the
 *   river reaches about 110, in the distance.
 * - "quick turns": share of the frames in the air in which the body turns faster than 900 degrees a
 *   second. A few in ten thousand are normal by day, a few in a thousand in the river.
 * - "room": how far outside the calm cone the closest one flew (its edge is soft: -1 is still right).
 */
import { params, sdk, world } from './load.mjs';

const M = await world('motion.ts');
const V = await world('grove.ts');
const S = await world('swarm.ts');
const p = S.monarchSwarm.schema.parse(params('monarchs'));
const H = { ...M.HABITS, ...p.habits, wakeSeconds: p.temper.wakeSeconds };
const n = (v) => new M.Num(v);
const vec = (x, y, z) => ({ x: n(x), y: n(y), z: n(z) });
const apart = (a, b) => Math.hypot(a.x.v - b.x.v, a.y.v - b.y.v, a.z.v - b.z.v);

const grown = S.homes(p, 1);
const near = [...grown.near, ...grown.fine, ...grown.mid];
const rand = sdk.seeded(5);
const pick = (list, count) => Array.from({ length: count }, () => list[Math.floor(rand() * list.length)]);

const never = { start: n(-1000), share: n(0) };
const air = (at, t) => {
  const o = { x: 0, y: 0, z: 0 };
  sdk.currentsAt(at.x.v, at.y.v, at.z.v, t.v, o);
  return vec(o.x, o.y, o.z);
};
const grove = (time, more = {}) => ({ time: n(time), turn: n(time / H.breathPeriod), breath: n(1), bask: n(1), wind: n(1), calm: n(1), clears: [], locks: [], rivers: [never, never], air, ...more });
const joins = V.TREES.map((t) => ({ river: M.nearestOn(M.RIVER, Math.abs(t.x), 0, t.z, M.RIVER_COMES), stream: M.nearestOn(M.STREAM, Math.abs(t.x), 0, t.z) }));
const insect = (h, mood = {}) => ({
  home: vec(h.x, h.y, h.z),
  size: n(h.size),
  out: n(h.out),
  lean: n(h.lean),
  lie: n(h.lie),
  climb: n(h.climb),
  a: n(h.a),
  b: n(h.b),
  wake: n(h.wake),
  radius: n(h.radius),
  reach: n(h.lie > 0.5 ? -1 : h.reach),
  tip: n(h.tip),
  front: n(mood.front ?? 0),
  active: n(mood.active ?? 0),
  lift: n(mood.lift ?? 1000),
  join: n(joins[h.tree].river),
  joinStream: n(joins[h.tree].stream),
  roams: n(V.TREES[h.tree].size === 'far' ? 0 : 1),
  deep: n(h.deep),
  shade: n(h.shade),
  arrive: n((Math.log(Math.max(9, Math.hypot(h.x, h.y, h.z)) / 9) / Math.log(500 / 9)) * 2.8),
});

/** Follows `list` for `seconds` at 60 frames a second and prints what was met on the way. */
function run(label, list, seconds, mood, more = {}) {
  const hz = 60;
  let fastest = 0;
  let sharpest = 0;
  let quick = 0;
  let room = Infinity;
  let lowest = Infinity;
  let up = 0;
  let frames = 0;
  let where = '';
  const turned = (a, b) => ((Math.acos(Math.min(1, Math.max(-1, a.x.v * b.x.v + a.y.v * b.y.v + a.z.v * b.z.v))) * 180) / Math.PI) * hz;
  for (const h of list) {
    let before = null;
    for (let k = 0; k <= seconds * hz; k++) {
      const t = k / hz;
      const i = insect(h, mood(t));
      const g = grove(100 + t, more);
      const q = M.pose(i, g, H, M.openness(i, g, H));
      frames++;
      if (q.aloft.v > 0.3) {
        up++;
        room = Math.min(room, Math.abs(q.at.x.v) - M.clearOf(q.at.z).v);
        lowest = Math.min(lowest, q.at.y.v);
      }
      if (before) {
        const speed = apart(q.at, before.at) * hz;
        if (speed > fastest) {
          fastest = speed;
          where = `${V.TREES[h.tree].id}, ${t.toFixed(1)} s`;
        }
        const turn = Math.max(turned(q.head, before.head), turned(q.back, before.back));
        sharpest = Math.max(sharpest, turn);
        if (turn > 900) quick++;
      }
      before = q;
    }
  }
  const share = (v) => `${(100 * v).toFixed(2)} %`;
  const flight = up === 0 ? 'nobody in the air' : `aloft ${share(up / frames)}, quick turns ${share(quick / up)} (sharpest ${sharpest.toFixed(0)} deg/s), room ${room.toFixed(1)}, lowest ${lowest.toFixed(1)}`;
  console.log(`${label.padEnd(7)} fastest ${fastest.toFixed(1)} u/s (${where}), ${flight}`);
}

const awake = { active: 0.4, front: 1.25 };
const river = (start) => ({ start: n(start), share: n(p.temper.riverShare) });
const clear = (start, share, long) => ({ start: n(start), share: n(share), open: n(1), long: n(long) });
const parts = {
  counts() {
    for (const detail of ['low', 'medium', 'high', 'ultra']) {
      const all = S.homes(p, S.share(detail, 1, p.density));
      const insects = S.SIZES.reduce((sum, size) => sum + all[size].length, 0);
      const dots = S.SIZES.reduce((sum, size) => sum + all[size].length * p.dots[size], 0);
      console.log(`${detail.padEnd(7)} ${S.SIZES.map((size) => `${size} ${all[size].length}`).join(', ')}: ${insects} insects, ${dots} dots`);
    }
  },
  night: () => run('night', pick(near, 26), 20, () => ({ active: p.temper.nightFlight })),
  day: () => run('day', pick(near, 26), 50, () => awake),
  far: () => run('far', pick(grown.far, 20), 40, () => awake),
  wake: () => run('wake', pick(near, 26), 26, (t) => ({ active: 0.2 * Math.min(1, t / 12), front: Math.min(1.25, t / H.wakeSeconds), lift: t })),
  clear: () => run('clear', pick(near, 26), 10, () => ({ active: 0.3, front: 1.25 }), { clears: [clear(101, 1, 4.4)] }),
  lock() {
    const [x, y, z] = S.clusters([...grown.near, ...grown.fine])[0][0];
    const around = near.filter((h) => Math.hypot(h.x - x, h.y - y, h.z - z) < H.lockReach);
    run('lock', pick(around, 40), 5, () => ({ active: 0.1, front: 1.25 }), { locks: [{ at: vec(x, y, z), start: n(100.5) }] });
  },
  river: () => run('river', pick(near, 40), 16, () => ({ active: 0.3, front: 1.25 }), { rivers: [river(100.5), never] }),
  rivers: () => run('rivers', pick(near, 26), 18, () => ({ active: 0.3, front: 1.25 }), { rivers: [river(100.5), river(103)], clears: [clear(100.5, 0.2, 4.7), clear(103, 0.2, 4.7)] }),
  /** How many of the near and middle insects are away from home after a QUAD, second by second. */
  away() {
    const some = pick(near, 150);
    for (const t of [1, 2, 3, 4, 5, 6, 8, 10, 12, 14.5]) {
      const gone = some.filter((h) => {
        const i = insect(h, { front: 1.25 });
        return apart(M.place(i, grove(200, { rivers: [river(200 - t), never] }), H).at, i.home) > 6;
      });
      console.log(`${String(t).padStart(4)} s after a QUAD: ${((100 * gone.length) / some.length).toFixed(0)} % away`);
    }
  },
};
const wanted = process.argv.slice(2).filter((name) => name in parts);
for (const name of wanted.length > 0 ? wanted : Object.keys(parts)) parts[name]();
