/**
 * Writes content/stages/painted-springs/slots.json, the places kept for models: works out the
 * rounds of the bison so that companions keep their distance for hours, and prints the rest as it
 * stands here.
 *
 *   node docs/handoff/painted-springs/slots.mjs          writes the world's slots.json
 *   node docs/handoff/painted-springs/slots.mjs <file>   writes somewhere else (an absolute path), to compare first
 *
 * Use it to change the herd: where a family walks (`behind`, `outside`), its speed, its stops, how
 * far apart its members go. Speed, phase and stops of a member follow from the leader's, so changing
 * them by hand in the JSON lets the herd drift into itself. Then run the world's tests:
 * slots.test.ts follows everybody for minutes.
 */
import console from 'node:console';
import process from 'node:process';
import { CatmullRomCurve3, Vector3 } from 'three';
import { save } from './json.mjs';

const round = (v, n = 2) => Number(v.toFixed(n));

// ---- Paths and schedules as the engine measures them (modelMotion.ts).
function lengthOf(points) {
  const c = new CatmullRomCurve3(points.map(([x, , z]) => new Vector3(x, 0, z)), true, 'centripetal');
  const pts = c.getSpacedPoints(Math.max(32, points.length * 48));
  pts.pop();
  pts.push(pts[0].clone());
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]);
  return l;
}
/** Seconds after passing the start of its path at which a walker has covered `d`. */
function timeAt(d, plan) {
  const stops = [...plan.stops].sort((a, b) => a.at - b.at);
  const marks = [0, ...stops.map((s) => s.at), 1];
  let t = 0;
  for (let k = 0; k < marks.length - 1; k++) {
    const len = (marks[k + 1] - marks[k]) * plan.length;
    const from = marks[k] * plan.length;
    const e0 = k > 0 ? plan.ease : 0;
    const e1 = k < marks.length - 2 ? plan.ease : 0;
    const whole = len / plan.speed + (e0 + e1) / 2;
    if (d <= from + len) {
      const s = d - from;
      const ramp = (plan.speed * e0) / 2;
      const last = (plan.speed * e1) / 2;
      if (s < ramp) return t + Math.sqrt((2 * s * e0) / plan.speed);
      if (s > len - last) return t + whole - Math.sqrt((2 * (len - s) * e1) / plan.speed);
      return t + e0 + (s - ramp) / plan.speed;
    }
    t += whole;
    if (k < stops.length) t += stops[k].for;
  }
  return t;
}
/** Seconds of a whole round, stops included. */
const cycleOf = (plan) => timeAt(plan.length, plan);

/** A closed round through ten uneven points of an oval. */
const oval = (cx, cz, a, b, wobble, scale = 1) =>
  Array.from({ length: 10 }, (_, i) => {
    const t = (i / 10) * Math.PI * 2;
    const w = scale * (1 + wobble[i % wobble.length]);
    return [round(cx + Math.cos(t) * a * w), 0, round(cz + Math.sin(t) * b * w)];
  });

/**
 * A family on one round. Each has a track of its own beside the leader's (scaled a little about the
 * same middle, walked at a speed scaled alike, so that all take the same time), follows `behind`
 * units after the leader and starts and stops `late` seconds after it.
 */
function family({ track, speed, ease, stroll, stops, members, start }) {
  const lead = { length: lengthOf(track(1)), speed, ease, stops };
  const cycle = cycleOf(lead);
  return members.map((m) => {
    const points = track(m.beside);
    const length = lengthOf(points);
    const share = m.behind / lead.length;
    const own = stops
      .map((s, k) => ({ at: round((((s.at - share) % 1) + 1) % 1, 4), for: s.for, clip: m.clips[k] }))
      .sort((a, b) => a.at - b.at);
    const phase = (((start * cycle - m.late - timeAt(m.behind, lead)) / cycle) % 1 + 1) % 1;
    return {
      position: points[0],
      scale: m.scale,
      walk: { to: points[points.length - 1], via: points.slice(1, -1), closed: true, smooth: true, speed: round((speed * length) / lead.length, 5), phase: round(phase, 4), ease, stroll, stops: own },
    };
  });
}

const daylight = [{ feature: 'game.daylight', mode: 'mul', curve: 'linear', attackMs: 5000, releaseMs: 5000, target: 'glow', amount: -0.95, min: 0 }];
const haze = { color: '#8ea6bd', density: 0.003 };
const sun = [0.86, 0.45, 0.42];

// ---- 1. The herd: one family behind the great spring, a smaller one further left.
const behind = (s) => oval(-86, -117, 14.5, 7.4, [0.02, -0.05, 0.04, 0, -0.04, 0.03, 0.05, -0.03, 0.02, -0.04], s);
const outside = (s) => oval(-105, -97.4, 9.2, 6.8, [0, 0.05, -0.03, 0.04, -0.02, 0.03, -0.05, 0.02, 0.04, -0.03], s);
const bison = [
  ...family({
    track: behind, speed: 2.6, ease: 2.2, stroll: 0.14, start: 0.3,
    stops: [{ at: 0.27, for: 22 }, { at: 0.74, for: 27 }],
    members: [
      { scale: 5.6, beside: 1, behind: 0, late: 0, clips: ['Graze', 'Idle'] },
      { scale: 4.8, beside: 0.94, behind: 12.4, late: 3.4, clips: ['Idle', 'Graze'] },
      { scale: 2.9, beside: 1.03, behind: 20.6, late: 4.6, clips: ['Graze', 'Graze'] },
      { scale: 4.7, beside: 1.05, behind: 30, late: 8.5, clips: ['Graze', 'Idle'] },
    ],
  }),
  ...family({
    track: outside, speed: 2.4, ease: 2.2, stroll: 0.14, start: 0.62,
    stops: [{ at: 0.35, for: 25 }, { at: 0.86, for: 18 }],
    members: [
      { scale: 4.9, beside: 1, behind: 0, late: 0, clips: ['Graze', 'Graze'] },
      { scale: 2.8, beside: 1.05, behind: 8.6, late: 1.4, clips: ['Idle', 'Graze'] },
      { scale: 4.5, beside: 0.96, behind: 18.4, late: 5, clips: ['Graze', 'Idle'] },
    ],
  }),
];

// ---- 2. The heron: slow steps behind the near pool, long waits.
const wader = [[25, 0, -38.3], [28.8, 0, -36.8], [32.8, 0, -37.4], [34, 0, -39.4], [31, 0, -41], [27, 0, -40.7]];

// ---- 3. and 4. What stands still: [azimuth, distance from the eye, height, heading] and [x, z, height, heading].
const DEG = Math.PI / 180;
const stand = ([az, d, height, yaw]) => ({ position: [round(d * Math.sin(az * DEG), 1), -0.4, round(30.26 - d * Math.cos(az * DEG), 1)], yaw, scale: height });
const pines = [
  [-20.4, 384, 24, 10], [-22.6, 412, 28, 130], [-25.4, 366, 22, 250], [-27.6, 446, 30, 60], [-31, 470, 29, 200], [-34.8, 462, 31, 320], [-38, 374, 24, 95], [-40.4, 408, 28, 170], [-42.8, 352, 22, 285],
  [21.4, 492, 27, 40], [24.4, 524, 30, 215], [27.8, 502, 26, 120], [31.2, 546, 31, 300], [34.6, 512, 27, 75], [38.2, 552, 32, 190], [41.6, 520, 28, 350],
].map(stand);
const trunks = [
  [-117.5, -137, 15, 20], [-126.5, -133.5, 12, 140], [-133, -138.5, 17, 260],
  [52.5, -36.8, 13, 70], [57.6, -32.6, 10.5, 200], [62.6, -38.2, 14.5, 330],
  [108.2, -129.7, 13, 110], [110.3, -118.8, 15, 240], [98.5, -122.5, 11, 15],
  [-140.5, -243, 16, 85], [-147.5, -228.5, 13, 300], [-104, -251, 15, 190],
].map(([x, z, height, yaw]) => ({ position: [x, -0.25, z], yaw, scale: height }));

const slots = [
  {
    id: 'bison',
    what: 'A small herd of American bison in the steam behind the great spring: a bull, cows and two calves in two families, each on a round of its own. They graze, lift their heads, walk a few lengths and stop again; by night their coats are edged with the warm light of the water, by day they are dark shapes in white mist, legs lost in the vapour.',
    lookFor: 'One mesh with one material is best (each of the seven is drawn once for its body and once for its dots, times its meshes). Rigged, with a walk and a grazing or eating clip at least, and an idle that lifts or shakes the head if there is one. Realistic, shaggy, with the hump and the light shoulder cape against the dark hindquarters (that contrast is what the dots show; if the coat of the file is much lighter or darker than #3d2c20, set `occlude.color` to its middle tone, or the gaps between the dots read as spots). Textured, under 500,000 faces, CC0, CC BY or CC BY-SA, never a rip from a game or a film. The clip names below are placeholders: Walk, Graze, Idle.',
    search: ['american bison animated walk graze', 'buffalo bison rigged realistic', 'bison bull low poly game ready textured animation'],
    scaleFor: 'a model one metre tall at the hump, facing the way its clip walks',
    layer: {
      id: 'bison',
      type: 'model',
      params: {
        src: '/content/shared/creatures/bison.glb',
        render: 'particles',
        animation: { clip: 'Walk', inPlace: true, stride: 'feet', vary: 0 },
        haze,
        ground: { color: '#a9bac8', height: 2.2 },
        instances: bison,
        particles: {
          count: 6000, even: true, size: 0.23, brightness: 1, style: 'glowEdges', blend: 'normal', crisp: 0.8, texels: 512, jitter: 0,
          tint: '#6b4e38', colorMix: 0.25, shading: 0.8, light: sun, saturation: 1, spread: 5, wind: [-1.5, 0.8, 0], bloom: 0.06, seed: 21, clearWave: 0.6,
          occlude: { fill: 0.92, color: '#3d2c20' },
          glow: {
            color: '#ffb27a', textureMix: 0.25, core: 0.3, edge: 1.25, twinkle: 0.4, sparkle: 0.06, drift: 0.03, flow: 0.25, flowRate: 0.08, shed: 0.06, shedLife: 3, shedSpread: 1.2,
            breathe: 0.3, shimmer: 0.3, overlay: 0.6, size: 1.1, brightness: 0.9,
            trail: { share: 0.16, seconds: 2.8, spread: 1, rise: 1.2, threads: 40, speed: [2, 6], size: 1, brightness: 0.4, color: '#ffc79a' },
          },
        },
      },
      bind: daylight,
    },
    events: [
      { layer: 'bison', on: 'clear>=2', quantize: 'beat', cooldown: 14, action: 'clip', params: { clip: 'Idle', instances: 'random', fade: 0.6, halt: true } },
      { layer: 'bison', on: 'clear>=4', quantize: 'beat', cooldown: 16, action: 'pulse', params: { target: 'pace', amount: 0.7, attack: 1.5, hold: 5, release: 5 } },
      { layer: 'bison', on: 'perfect', quantize: 'beat', cooldown: 16, action: 'pulse', params: { target: 'pace', amount: 0.7, attack: 1.5, hold: 5, release: 5 } },
    ],
  },
  {
    id: 'heron',
    what: 'A great blue heron at the far edge of the near pool, on the right: it stands in the cooled overflow for half a minute at a time, takes a few slow steps, and stands again. The small geyser plays beside it and it does not mind.',
    lookFor: 'Rigged, with a slow walk and an idle; a clip that strikes at the water or preens is a gift. Blue-grey with a pale neck and long thin legs, wings folded in the walk. Under 200,000 faces, CC0, CC BY or CC BY-SA, never a rip from a game or a film. A grey heron does as well. Placeholders below: Walk, Idle, Preen.',
    search: ['great blue heron animated walk idle', 'grey heron rigged bird realistic', 'heron wading bird animation'],
    scaleFor: 'a model one metre tall from the feet to the crown, facing the way its clip walks',
    layer: {
      id: 'heron',
      type: 'model',
      params: {
        src: '/content/shared/creatures/heron.glb',
        render: 'particles',
        animation: { clip: 'Walk', inPlace: true, stride: 'feet', vary: 0 },
        haze,
        ground: { color: '#c9b48e', height: 0.5 },
        instances: [
          {
            position: wader[0],
            scale: 3.4,
            walk: {
              to: wader[wader.length - 1], via: wader.slice(1, -1), closed: true, smooth: true, speed: 1.3, phase: 0.16, ease: 1.4, stroll: 0.3,
              stops: [{ at: 0.13, for: 27, clip: 'Idle' }, { at: 0.42, for: 16, clip: 'Preen' }, { at: 0.72, for: 33, clip: 'Idle' }],
            },
          },
        ],
        particles: {
          count: 4200, size: 0.085, brightness: 1.15, style: 'glowEdges', blend: 'normal', crisp: 0.85, texels: 512, jitter: 0,
          tint: '#9fb0c4', colorMix: 0.12, shading: 0.6, light: sun, saturation: 1, spread: 3, wind: [1.5, 0.8, 0], bloom: 0.06, seed: 23, clearWave: 0.6,
          occlude: { fill: 0.92, color: '#4c5866' },
          glow: {
            color: '#a9c4ff', textureMix: 0.3, core: 0.3, edge: 1.25, twinkle: 0.4, sparkle: 0.06, drift: 0.015, flow: 0.12, flowRate: 0.08, shed: 0.04, shedLife: 2, shedSpread: 0.6,
            breathe: 0.3, shimmer: 0.4, overlay: 0.6, size: 1.1, brightness: 0.9,
          },
        },
      },
      bind: daylight,
    },
    events: [{ layer: 'heron', on: 'clear>=3', quantize: 'beat', cooldown: 12, action: 'clip', params: { clip: 'Idle', fade: 0.5, halt: true } }],
  },
  {
    id: 'lodgepole-pines',
    what: 'The dark edge of the forest: stands of lodgepole pine along the foot of the plateau on both sides, half lost in the haze, with the steam of far springs between them. On the right they show over the back of the travertine hill.',
    lookFor: 'Best is one model that holds a small stand of four to eight tall, narrow pines (fewer draw calls); a single tree works too, then plant three where there is one now. Thin straight trunks, short branches, dark green. One mesh, one material: it stands sixteen times. Leaf cards are fine for dots. No rig. Under 150,000 faces, CC0, CC BY or CC BY-SA, never a rip from a game or a film.',
    search: ['lodgepole pine tree realistic', 'pine forest group conifer trees', 'tall narrow pine trees cluster'],
    scaleFor: 'a model one metre tall',
    layer: {
      id: 'lodgepole-pines',
      type: 'model',
      params: {
        src: '/content/shared/creatures/lodgepole-pines.glb',
        render: 'particles',
        haze: { color: '#8ea6bd', density: 0.0016 },
        instances: pines,
        particles: {
          count: 2200, even: true, size: 0.72, brightness: 1, style: 'glowEdges', blend: 'normal', crisp: 0.6, jitter: 0,
          tint: '#2f4a3a', colorMix: 0.3, shading: 0.7, light: sun, saturation: 1, spread: 5, wind: [0, 0.6, 0], bloom: 0.03, seed: 29, clearWave: 0.5,
          occlude: { fill: 0.94, color: '#0f1a17' },
          glow: { color: '#8597e0', textureMix: 0.1, core: 0.15, edge: 1.1, twinkle: 0.3, sparkle: 0.02, drift: 0.05, flow: 0, shed: 0, breathe: 0.1, shimmer: 0.3, overlay: 0.2, size: 0.8, brightness: 0.4 },
        },
      },
      bind: daylight,
    },
    events: [],
  },
  {
    id: 'dead-trunks',
    what: 'Pines that the hot water has killed: bare white trunks standing in the sinter in groups of three, their feet turned to stone as white as the ground ("bobby socks"). Behind the jade pool, by the far blue one, on the right of the near pool, and on top of the travertine hill against the sky.',
    lookFor: 'A standing dead conifer: straight, silver-grey, broken branch stubs, no foliage, no ground plane or grass at its foot. One mesh, one material; `occlude.color` should be the middle tone of the bark. No rig. Two or three different trunks in one file are a gift (then use `include`). Under 100,000 faces, CC0, CC BY or CC BY-SA, never a rip from a game or a film.',
    search: ['dead pine tree trunk standing', 'dead tree snag bare branches photoscan', 'burnt conifer trunk silver grey'],
    scaleFor: 'a model one metre tall',
    layer: {
      id: 'dead-trunks',
      type: 'model',
      params: {
        src: '/content/shared/creatures/dead-trunk.glb',
        render: 'particles',
        haze: { color: '#8ea6bd', density: 0.0021 },
        ground: { color: '#efe8da', height: 2.6 },
        instances: trunks,
        particles: {
          count: 3000, even: true, size: 0.16, brightness: 1.1, style: 'glowEdges', blend: 'normal', crisp: 0.8, texels: 512, jitter: 0,
          tint: '#d8d0c2', colorMix: 0.35, shading: 0.6, light: sun, saturation: 0.7, spread: 4, wind: [0, 0.6, 0], bloom: 0.04, seed: 31, clearWave: 0.6,
          occlude: { fill: 0.94, color: '#968f82' },
          glow: { color: '#ffc48e', textureMix: 0.2, core: 0.2, edge: 1.2, twinkle: 0.35, sparkle: 0.03, drift: 0.02, flow: 0, shed: 0, breathe: 0.2, shimmer: 0.3, overlay: 0.35, size: 1, brightness: 0.6 },
        },
      },
      bind: daylight,
    },
    events: [],
  },
];
console.log(save(process.argv[2] ?? 'slots.json', slots));
for (const b of bison) console.log(b.scale, b.position.join(','), 'speed', b.walk.speed, 'phase', b.walk.phase, b.walk.stops.map((s) => `${s.at}/${s.for}`).join(' '), 'length', lengthOf([b.position, ...b.walk.via, b.walk.to]).toFixed(1));
