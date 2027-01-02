/// <reference types="@webgpu/types" />
/**
 * The half of `fluid.ts` that runs in Chrome, on the graphics card: hot air, smoke and dust as a real fluid, and a path
 * tracer that looks at what comes of it, one light at a time.
 *
 * The fluid. A box of air, cut into cells: in each of them how fast the air moves (on the cells' faces), how much lighter
 * than its surroundings it is, how much smoke and dust it carries and how hot it glows. Every step carries all of it along
 * with the wind it makes (MacCormack's way, which keeps fine curls), adds what lifts and what turns, and then takes out
 * whatever would press air into less room than it has (several grids, each half as fine as the one before).
 *
 * The pictures. Rays from an eye far away wander through the smoke as light does, back to where it comes from. One walk
 * tells five things at once: the smoke's own fire, a far light from the left, one from the right, the sky, and the ground.
 */

export interface Source {
  /** Middle (cells from the axis, over the ground, towards the eye) and reach; `flat` 0..1 makes a disc of it. All as shares of the box's height. */
  readonly at: readonly [number, number, number];
  readonly wide: number;
  readonly flat?: number;
  /** What it adds in a step: lift, smoke, heat, dust. And a push upwards and to the right (cells a step). */
  readonly gives: readonly [lift: number, smoke: number, heat: number, dust: number];
  readonly push?: readonly [x: number, y: number, z: number];
  /** From which step to which. */
  readonly from?: number;
  readonly to?: number;
  /** How uneven it is, and how fast that changes. */
  readonly rough?: number;
  readonly flicker?: number;
}

export interface FluidJob {
  readonly name: string;
  readonly grid: readonly [x: number, y: number, z: number];
  /** How many cells high the same box is when it is not worked out roughly. */
  readonly finest?: number;
  /** After which steps a picture is taken. */
  readonly frames: readonly number[];
  readonly seed: number;
  /** What is there at the start: a hot ball (shares of the height), and dust on the ground. */
  readonly ball?: { readonly high: number; readonly wide: number; readonly rough: number; readonly squash?: number };
  readonly floor?: { readonly wide: number; readonly high: number; readonly much: number };
  /** Lift of hot air, weight of dust, how much lift is lost as it rises, curls kept alive, rubbing at the ground. */
  readonly lift: number;
  readonly weight: number;
  readonly layer: number;
  readonly swirl: number;
  readonly drag: number;
  /** Heat lost by glowing and by mixing; smoke that thins out. */
  readonly glow: number;
  readonly fade: number;
  readonly thin: number;
  /** Heat used up in every step, however much there is: gas burns for so long and then not at all, which gives flames their tips. */
  readonly burn?: number;
  /** Wind (cells a step) at the ground and at the top of the box. */
  readonly wind: readonly [low: number, high: number];
  /** The ground gives dust where the air over it is faster than this, out to that share of the height. */
  readonly dust: { readonly from: number; readonly to: number; readonly much: number; readonly wide: number };
  /** The ball swells by itself for so many steps. */
  readonly swell: { readonly much: number; readonly steps: number };
  /** Curls that are too small for the cells: how hard they shake smoke, dust and the air over the ground (shares of its speed), and how large they are (share of the height). */
  readonly shake?: { readonly much: number; readonly wide: number };
  /** The blast: how fast the air over the ground runs away from the middle at the start (cells a step), from where, and how high it reaches (shares of the height). */
  readonly blast?: { readonly fast: number; readonly from: number; readonly wide: number; readonly high: number };
  readonly sources: readonly Source[];
  /** How thick smoke and dust are (light lost in a height of the box), how white, how bright the heat, how sharp its edge; and mist that forms over a height. */
  readonly look: {
    readonly smoke: number;
    readonly dust: number;
    readonly white: number;
    readonly dusty: number;
    readonly fire: number;
    readonly power: number;
    readonly forward: number;
    readonly mist?: { readonly from: number; readonly to: number; readonly more: number };
    /** Billows finer than the cells, carried along by the air: how deep they are cut, and how large the largest are (share of the height). */
    readonly billow?: { readonly much: number; readonly wide: number };
    /** Moist air: where it lies (shares of the height), how thick the layer is, and how far it has to be lifted until it turns into a veil of cloud; `thick`: light lost in a height of the box. */
    readonly veils?: { readonly at: readonly [number, number, number]; readonly deep: number; readonly lift: number; readonly thick: number };
    /** Smoke thinner than this is not seen: clouds have edges. */
    readonly edge?: number;
  };
  /** The picture: points, how wide it is and where its foot lies (shares of the height), and how far away the eye is. */
  readonly picture: { readonly wide: number; readonly high: number; readonly across: number; readonly low: number; readonly away: number; readonly eye: number; readonly middle?: number };
  readonly rays: number;
  /** Ways to the two far lights. */
  readonly left: readonly [number, number, number];
  readonly right: readonly [number, number, number];
}

const GROUP = 4;
const BLOCK = 8;

const HEAD = /* wgsl */ `
struct Q {
  lift: f32, weight: f32, layer: f32, swirl: f32,
  drag: f32, glow: f32, fade: f32, thin: f32,
  windLow: f32, windHigh: f32, dustFrom: f32, dustTo: f32,
  dustMuch: f32, dustWide: f32, swell: f32, step: f32,
  seed: f32, sources: f32, unit: f32, rough: f32,
  ball: vec4f,
  floor: vec4f,
  at: array<vec4f, 6>,
  gives: array<vec4f, 6>,
  push: array<vec4f, 6>,
  burn: vec4f,
  shake: vec4f,
  blast: vec4f,
}
@group(0) @binding(0) var<uniform> q: Q;

fn hash3(p: vec3i) -> f32 {
  var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2147483647u + u32(q.seed) * 1274126177u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  return f32(h ^ (h >> 15u)) / 4294967295.0;
}
fn noise(p: vec3f) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3i(1, 0, 0)), u.x), mix(hash3(i + vec3i(0, 1, 0)), hash3(i + vec3i(1, 1, 0)), u.x), u.y),
    mix(mix(hash3(i + vec3i(0, 0, 1)), hash3(i + vec3i(1, 0, 1)), u.x), mix(hash3(i + vec3i(0, 1, 1)), hash3(i + vec3i(1, 1, 1)), u.x), u.y), u.z) * 2.0 - 1.0;
}
fn rough3(p: vec3f) -> f32 {
  var sum = 0.0; var a = 0.5; var at = p;
  for (var k = 0; k < 5; k++) { sum += a * noise(at); at = at * 2.03 + vec3f(17.1, 9.2, 4.7); a *= 0.55; }
  return sum;
}
`;

/** The air's speed lies on the faces of the cells: across it on the left one, upwards on the lower one, and so on. */
const SPEED = /* wgsl */ `
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var vel: texture_3d<f32>;
fn velAt(p: vec3f) -> vec3f {
  let m = 1.0 / vec3f(textureDimensions(vel));
  return vec3f(
    textureSampleLevel(vel, lin, (p + vec3f(0.5, 0.0, 0.0)) * m, 0.0).x,
    textureSampleLevel(vel, lin, (p + vec3f(0.0, 0.5, 0.0)) * m, 0.0).y,
    textureSampleLevel(vel, lin, (p + vec3f(0.0, 0.0, 0.5)) * m, 0.0).z);
}
/** Where the air at this place was a step ago (or will be in one). */
fn back(p: vec3f, way: f32) -> vec3f { return p - way * velAt(p - 0.5 * way * velAt(p)); }
`;

const carry = (way: number, speed: boolean): string => /* wgsl */ `${HEAD}${SPEED}
@group(0) @binding(3) var src: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  _ = q.lift;
  let size = textureDimensions(vel);
  if (any(id >= size)) { return; }
  let m = 1.0 / vec3f(size);
  let c = vec3f(id);
  ${speed
    ? `let a = back(c + vec3f(0.0, 0.5, 0.5), ${way}.0); let b = back(c + vec3f(0.5, 0.0, 0.5), ${way}.0); let d = back(c + vec3f(0.5, 0.5, 0.0), ${way}.0);
  textureStore(out, id, vec4f(
    textureSampleLevel(src, lin, (a + vec3f(0.5, 0.0, 0.0)) * m, 0.0).x,
    textureSampleLevel(src, lin, (b + vec3f(0.0, 0.5, 0.0)) * m, 0.0).y,
    textureSampleLevel(src, lin, (d + vec3f(0.0, 0.0, 0.5)) * m, 0.0).z, 0.0));`
    : `textureStore(out, id, textureSampleLevel(src, lin, back(c + 0.5, ${way}.0) * m, 0.0));`}
}`;

/** What was lost on the way there and back is given back, but never more than was there around the place it came from. */
const MEND_SPEED = /* wgsl */ `${HEAD}${SPEED}
@group(0) @binding(3) var src: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var there: texture_3d<f32>;
@group(0) @binding(6) var again: texture_3d<f32>;
fn span(at: vec3f, which: u32) -> vec2f {
  let top = vec3i(textureDimensions(src)) - 1;
  let b = vec3i(floor(at - 0.5));
  var low = 1e9; var high = -1e9;
  for (var k = 0; k < 8; k++) {
    let v = textureLoad(src, clamp(b + vec3i(k & 1, (k >> 1) & 1, k >> 2), vec3i(0), top), 0)[which];
    low = min(low, v); high = max(high, v);
  }
  return vec2f(low, high);
}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  _ = q.lift;
  let size = textureDimensions(vel);
  if (any(id >= size)) { return; }
  let c = vec3f(id);
  let a = span(back(c + vec3f(0.0, 0.5, 0.5), 1.0) + vec3f(0.5, 0.0, 0.0), 0u);
  let b = span(back(c + vec3f(0.5, 0.0, 0.5), 1.0) + vec3f(0.0, 0.5, 0.0), 1u);
  let d = span(back(c + vec3f(0.5, 0.5, 0.0), 1.0) + vec3f(0.0, 0.0, 0.5), 2u);
  let v = textureLoad(there, id, 0).xyz + 0.5 * (textureLoad(src, id, 0).xyz - textureLoad(again, id, 0).xyz);
  textureStore(out, id, vec4f(clamp(v, vec3f(a.x, b.x, d.x), vec3f(a.y, b.y, d.y)), 0.0));
}`;

/** Lift, smoke, heat and dust: the same, and what is added and lost in a step. */
const MEND_STUFF = /* wgsl */ `${HEAD}${SPEED}
@group(0) @binding(3) var src: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var there: texture_3d<f32>;
@group(0) @binding(6) var again: texture_3d<f32>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3f(textureDimensions(vel));
  if (any(vec3f(id) >= size)) { return; }
  let p = vec3f(id) + 0.5;
  let was = back(p, 1.0);
  let top = vec3i(size) - 1;
  let b = vec3i(floor(was - 0.5));
  var low = vec4f(1e9); var high = vec4f(-1e9);
  for (var k = 0; k < 8; k++) {
    let v = textureLoad(src, clamp(b + vec3i(k & 1, (k >> 1) & 1, k >> 2), vec3i(0), top), 0);
    low = min(low, v); high = max(high, v);
  }
  var v = clamp(textureLoad(there, id, 0) + 0.5 * (textureLoad(src, id, 0) - textureLoad(again, id, 0)), low, high);
  // What blows in from outside is clear air.
  if (any(was < vec3f(0.0)) || any(was > size)) { v = select(vec4f(0.0), v, was.y < 0.0); }
  let speed = velAt(p);
  v.x = v.x * (1.0 - q.fade) - q.layer * speed.y;
  v.y = v.y * (1.0 - q.thin);
  v.z = max(0.0, v.z - q.glow * v.z * v.z * v.z * v.z - q.fade * v.z - q.burn.x);
  // Dust from the ground, where the wind over it is strong enough.
  let out_ = length((p.xz - 0.5 * size.xz) * q.unit);
  if (p.y < 4.0 && q.dustMuch > 0.0) {
    let lot = 0.55 + 0.9 * rough3(vec3f(p.x, q.step * 0.3, p.z) * 0.09);
    let gust = smoothstep(q.dustFrom, q.dustTo, length(speed.xz)) * (1.0 - smoothstep(0.7 * q.dustWide, q.dustWide, out_));
    v.w = v.w + gust * max(0.0, lot) * q.dustMuch * max(0.0, 1.0 - v.w);
  }
  for (var k = 0; k < i32(q.sources); k++) {
    let at = q.at[k];
    var away = p - at.xyz;
    away.y *= q.push[k].w;
    let far = length(away) / at.w;
    if (far < 1.7) {
      let uneven = 1.0 + q.rough * rough3(vec3f(p.x, p.y - q.step * 0.8, p.z) * (2.6 / at.w) + vec3f(f32(k) * 31.0));
      let here = (1.0 - smoothstep(0.55, 1.0, far * uneven));
      let g = q.gives[k];
      v.x = mix(v.x, g.x, here * 0.5);
      v.y = mix(v.y, max(v.y, g.y), here * 0.5);
      v.z = mix(v.z, max(v.z, g.z), here * 0.5);
      v.w = mix(v.w, max(v.w, g.w), here * 0.5);
    }
  }
  textureStore(out, id, v);
}`;

/** How much the air turns, and about what. */
const TURN = /* wgsl */ `
@group(0) @binding(2) var vel: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
fn mid(c: vec3i) -> vec3f {
  let top = vec3i(textureDimensions(vel)) - 1;
  let a = textureLoad(vel, clamp(c, vec3i(0), top), 0).xyz;
  return 0.5 * vec3f(
    a.x + textureLoad(vel, clamp(c + vec3i(1, 0, 0), vec3i(0), top), 0).x,
    a.y + textureLoad(vel, clamp(c + vec3i(0, 1, 0), vec3i(0), top), 0).y,
    a.z + textureLoad(vel, clamp(c + vec3i(0, 0, 1), vec3i(0), top), 0).z);
}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (any(c >= vec3i(textureDimensions(vel)))) { return; }
  let x = mid(c + vec3i(1, 0, 0)) - mid(c - vec3i(1, 0, 0));
  let y = mid(c + vec3i(0, 1, 0)) - mid(c - vec3i(0, 1, 0));
  let z = mid(c + vec3i(0, 0, 1)) - mid(c - vec3i(0, 0, 1));
  let w = 0.5 * vec3f(y.z - z.y, z.x - x.z, x.y - y.x);
  textureStore(out, c, vec4f(w, length(w)));
}`;

/** What moves the air: hot air rises, dust falls, curls are kept alive, the ground rubs. */
const FORCE = /* wgsl */ `${HEAD}
@group(0) @binding(2) var vel: texture_3d<f32>;
@group(0) @binding(3) var stuff: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var turn: texture_3d<f32>;
fn at(c: vec3i) -> vec3i { return clamp(c, vec3i(0), vec3i(textureDimensions(vel)) - 1); }
fn kept(c: vec3i) -> vec3f {
  let n = vec3f(
    textureLoad(turn, at(c + vec3i(1, 0, 0)), 0).w - textureLoad(turn, at(c - vec3i(1, 0, 0)), 0).w,
    textureLoad(turn, at(c + vec3i(0, 1, 0)), 0).w - textureLoad(turn, at(c - vec3i(0, 1, 0)), 0).w,
    textureLoad(turn, at(c + vec3i(0, 0, 1)), 0).w - textureLoad(turn, at(c - vec3i(0, 0, 1)), 0).w);
  let w = textureLoad(turn, at(c), 0);
  // Never more than air that turns this fast would get: what is fed by how fast it turns grows without end.
  return q.swirl * min(1.0, 0.7 / (w.w + 1e-4)) * cross(n / (length(n) + 1e-4), w.xyz) * smoothstep(0.004, 0.03, w.w);
}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  let size = vec3i(textureDimensions(vel));
  if (any(c >= size)) { return; }
  var v = textureLoad(vel, c, 0).xyz;
  let here = kept(c);
  v += 0.5 * vec3f(here.x + kept(c - vec3i(1, 0, 0)).x, here.y + kept(c - vec3i(0, 1, 0)).y, here.z + kept(c - vec3i(0, 0, 1)).z);
  let s = 0.5 * (textureLoad(stuff, c, 0) + textureLoad(stuff, at(c - vec3i(0, 1, 0)), 0));
  v.y += q.lift * s.x - q.weight * s.w;
  // What is too small for the cells: it shakes what moves, and the pressure makes curls of it.
  if (q.shake.x > 0.0) {
    let some = max(smoothstep(0.02, 0.2, s.y + s.w), 1.0 - smoothstep(0.0, q.shake.z, f32(c.y)));
    let fast = length(v - vec3f(mix(q.windLow, q.windHigh, f32(c.y) / f32(size.y)), 0.0, 0.0));
    if (some * fast > 0.01) {
      let w = (vec3f(c) + vec3f(0.0, -q.step * 0.35, 0.0)) / q.shake.y;
      let t = vec3f(0.0, q.step * 0.021, 0.0);
      let n = vec3f(noise(w + t), noise(w + vec3f(37.2, 11.5, 5.1) - t), noise(w + vec3f(7.7, 53.9, 23.4) + t.yxz)) + 0.6 * vec3f(noise(w * 2.3 - t), noise(w * 2.3 + vec3f(19.1, 3.3, 41.0) + t), noise(w * 2.3 + vec3f(61.3, 29.9, 2.6) - t.yxz));
      v += q.shake.x * some * min(fast, 2.5) * n;
    }
  }
  // The ground holds the lowest air back; the wind goes on over it.
  let rub = q.drag * exp(-f32(c.y) / 3.0);
  v.x = mix(v.x, 0.0, rub); v.z = mix(v.z, 0.0, rub);
  for (var k = 0; k < i32(q.sources); k++) {
    let a = q.at[k];
    var away = vec3f(c) + 0.5 - a.xyz;
    away.y *= q.push[k].w;
    let share = 1.0 - smoothstep(0.5, 1.0, length(away) / a.w);
    v = mix(v, q.push[k].xyz, 0.5 * share * step(1e-5, length(q.push[k].xyz)));
  }
  // Far outside nothing but the wind blows.
  let side = min(min(c.x, size.x - 1 - c.x), min(c.z, size.z - 1 - c.z));
  let edge = 0.12 * (1.0 - smoothstep(0.0, 10.0, f32(min(side, size.y - 1 - c.y))));
  let wind = mix(q.windLow, q.windHigh, f32(c.y) / f32(size.y));
  v = mix(v, vec3f(wind, v.y * 0.9, 0.0), edge);
  if (c.y == 0) { v.y = 0.0; }
  textureStore(out, c, vec4f(v, 0.0));
}`;

/** How much more air leaves a cell than comes in; what swells is allowed to. */
const PRESSED = /* wgsl */ `${HEAD}
@group(0) @binding(2) var vel: texture_3d<f32>;
@group(0) @binding(3) var stuff: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<r32float, write>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  let top = vec3i(textureDimensions(vel)) - 1;
  if (any(c > top)) { return; }
  let a = textureLoad(vel, c, 0).xyz;
  let d = textureLoad(vel, min(c + vec3i(1, 0, 0), top), 0).x - a.x + textureLoad(vel, min(c + vec3i(0, 1, 0), top), 0).y - a.y + textureLoad(vel, min(c + vec3i(0, 0, 1), top), 0).z - a.z;
  textureStore(out, c, vec4f(d - q.swell * smoothstep(0.3, 0.9, textureLoad(stuff, c, 0).z), 0.0, 0.0, 0.0));
}`;

/** Pressure: nothing outside the box, and none that could push through the ground. */
const NEXT_TO = /* wgsl */ `
fn press(c: vec3i, here: f32) -> f32 {
  let size = vec3i(textureDimensions(p));
  if (c.y < 0) { return here; }
  if (c.x <= 0 || c.z <= 0 || c.x >= size.x - 1 || c.z >= size.z - 1 || c.y >= size.y - 1) { return 0.0; }
  return textureLoad(p, c, 0).x;
}
fn outside(c: vec3i) -> bool { let size = vec3i(textureDimensions(p)); return c.x <= 0 || c.z <= 0 || c.x >= size.x - 1 || c.z >= size.z - 1 || c.y >= size.y - 1; }
fn around(c: vec3i, here: f32) -> f32 {
  return press(c + vec3i(1, 0, 0), here) + press(c - vec3i(1, 0, 0), here) + press(c + vec3i(0, 1, 0), here) + press(c - vec3i(0, 1, 0), here) + press(c + vec3i(0, 0, 1), here) + press(c - vec3i(0, 0, 1), here);
}
`;
const SMOOTH = /* wgsl */ `
struct L { cell: f32 }
@group(0) @binding(0) var<uniform> l: L;
@group(0) @binding(1) var p: texture_3d<f32>;
@group(0) @binding(2) var rhs: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<r32float, write>;
${NEXT_TO}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (any(c >= vec3i(textureDimensions(p)))) { return; }
  if (outside(c)) { textureStore(out, c, vec4f(0.0)); return; }
  let here = textureLoad(p, c, 0).x;
  // At the ground a cell has one neighbour less, and its own pressure stands for it: taken out again.
  let many = select(6.0, 5.0, c.y == 0);
  let sum = around(c, 0.0);
  let want = (sum - l.cell * l.cell * textureLoad(rhs, c, 0).x) / many;
  textureStore(out, c, vec4f(mix(here, want, 0.857), 0.0, 0.0, 0.0));
}`;
const COARSER = /* wgsl */ `
struct L { cell: f32 }
@group(0) @binding(0) var<uniform> l: L;
@group(0) @binding(1) var p: texture_3d<f32>;
@group(0) @binding(2) var rhs: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<r32float, write>;
${NEXT_TO}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (any(c >= vec3i(textureDimensions(out)))) { return; }
  var sum = 0.0;
  for (var k = 0; k < 8; k++) {
    let f = c * 2 + vec3i(k & 1, (k >> 1) & 1, k >> 2);
    if (outside(f)) { continue; }
    let here = textureLoad(p, f, 0).x;
    sum += textureLoad(rhs, f, 0).x - (around(f, here) - 6.0 * here) / (l.cell * l.cell);
  }
  textureStore(out, c, vec4f(sum / 8.0, 0.0, 0.0, 0.0));
}`;
const FINER = /* wgsl */ `
@group(0) @binding(1) var p: texture_3d<f32>;
@group(0) @binding(2) var more: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<r32float, write>;
@group(0) @binding(4) var lin: sampler;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(p);
  if (any(id >= size)) { return; }
  textureStore(out, id, vec4f(textureLoad(p, id, 0).x + textureSampleLevel(more, lin, (vec3f(id) + 0.5) / vec3f(size), 0.0).x, 0.0, 0.0, 0.0));
}`;
const NOTHING = /* wgsl */ `
@group(0) @binding(3) var out: texture_storage_3d<r32float, write>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) { textureStore(out, id, vec4f(0.0)); }`;
/** The pressure pushes the air until as much comes into a cell as leaves it. */
const PUSH = /* wgsl */ `
@group(0) @binding(1) var p: texture_3d<f32>;
@group(0) @binding(2) var vel: texture_3d<f32>;
@group(0) @binding(3) var out: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (any(c >= vec3i(textureDimensions(p)))) { return; }
  var v = textureLoad(vel, c, 0).xyz;
  let here = textureLoad(p, c, 0).x;
  if (c.x > 0) { v.x -= here - textureLoad(p, c - vec3i(1, 0, 0), 0).x; }
  if (c.y > 0) { v.y -= here - textureLoad(p, c - vec3i(0, 1, 0), 0).x; } else { v.y = 0.0; }
  if (c.z > 0) { v.z -= here - textureLoad(p, c - vec3i(0, 0, 1), 0).x; }
  textureStore(out, c, vec4f(v, 0.0));
}`;

const START_STUFF = /* wgsl */ `${HEAD}
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3f(textureDimensions(out));
  let p = vec3f(id) + 0.5;
  if (any(p > size)) { return; }
  var v = vec4f(0.0);
  if (q.ball.w > 0.0) {
    let off = (p - q.ball.xyz) * vec3f(1.0, q.floor.w, 1.0);
    let n = rough3(off * (1.9 / q.ball.w) + vec3f(3.0));
    let fine = rough3(off * (5.5 / q.ball.w) + vec3f(23.0));
    let far = length(off) / q.ball.w * (1.0 + q.rough * (n + 0.5 * fine));
    let here = 1.0 - smoothstep(0.86, 1.0, far);
    v = vec4f(here * (1.0 + 0.35 * n), here, here * clamp(0.92 + 0.5 * n + 0.25 * fine, 0.0, 1.3), 0.0);
  }
  if (q.floor.x > 0.0) {
    let far = length(p.xz - 0.5 * size.xz) / q.floor.x;
    let n = rough3(vec3f(p.x, 0.0, p.z) * (4.0 / q.floor.x));
    v.w = q.floor.z * (1.0 - smoothstep(0.5, 1.0, far * (1.0 + 0.5 * n))) * (1.0 - smoothstep(0.6, 1.0, p.y / max(1.0, q.floor.y * (1.0 + n))));
  }
  textureStore(out, id, v);
}`;
const START_SPEED = /* wgsl */ `${HEAD}
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3f(textureDimensions(out));
  let p = vec3f(id);
  if (any(p >= size)) { return; }
  var v = vec3f(mix(q.windLow, q.windHigh, p.y / size.y), 0.0, 0.0);
  if (q.blast.x > 0.0) {
    let out_ = p.xz - 0.5 * size.xz;
    let far = length(out_);
    let ring = exp(-pow((far - q.blast.y) / q.blast.z, 2.0)) * exp(-pow(p.y / q.blast.w, 2.0)) * (1.0 + 0.7 * rough3(vec3f(p.x, 0.0, p.z) / (0.5 * q.blast.z)));
    v += q.blast.x * ring * vec3f(out_.x, 0.0, out_.y) / max(far, 1.0);
  }
  textureStore(out, id, vec4f(v, 0.0));
}`;

/** How far the air has come: since its billows were last drawn anew, and (the fourth) how far it has been lifted at all. */
const TRAIL = /* wgsl */ `${HEAD}${SPEED}
struct T { fresh: f32 }
@group(0) @binding(3) var src: texture_3d<f32>;
@group(0) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var<uniform> t: T;
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  _ = q.lift;
  let size = vec3f(textureDimensions(vel));
  if (any(vec3f(id) >= size)) { return; }
  let p = vec3f(id) + 0.5;
  let was = back(p, 1.0);
  var v = textureSampleLevel(src, lin, was / size, 0.0);
  if (any(was < vec3f(0.0)) || any(was > size)) { v = vec4f(0.0); }
  v += vec4f(p - was, p.y - was.y);
  textureStore(out, id, vec4f(v.xyz * (1.0 - t.fresh), v.w));
}`;

// ---------------------------------------------------------------- looking

const LOOK = /* wgsl */ `
struct K {
  eye: vec4f, corner: vec4f, across: vec4f, up: vec4f,
  left: vec4f, right: vec4f,
  smoke: f32, dust: f32, white: f32, dusty: f32,
  fire: f32, power: f32, forward: f32, edge: f32,
  mistFrom: f32, mistTo: f32, mistMore: f32, turn: f32,
  wide: u32, high: u32, rays: u32, seed: u32,
  billow: vec4f,
  veils: vec4f,
  veil: vec4f,
}
@group(0) @binding(0) var<uniform> k: K;
`;
/** What light meets in every cell: how much it loses there, how bright the cell is itself, how white it is, and how much of it is dust. */
const MEDIUM = /* wgsl */ `${LOOK}
@group(0) @binding(1) var stuff: texture_3d<f32>;
@group(0) @binding(2) var out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var one: texture_3d<f32>;
@group(0) @binding(4) var two: texture_3d<f32>;
fn hash3(p: vec3i) -> f32 {
  var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2147483647u + 977u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  return f32(h ^ (h >> 15u)) / 4294967295.0;
}
fn noise(p: vec3f) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3i(1, 0, 0)), u.x), mix(hash3(i + vec3i(0, 1, 0)), hash3(i + vec3i(1, 1, 0)), u.x), u.y),
    mix(mix(hash3(i + vec3i(0, 0, 1)), hash3(i + vec3i(1, 0, 1)), u.x), mix(hash3(i + vec3i(0, 1, 1)), hash3(i + vec3i(1, 1, 1)), u.x), u.y), u.z) * 2.0 - 1.0;
}
/** Round heads with sharp folds between them, 0 in a fold. */
fn heads(p: vec3f) -> f32 {
  return 0.55 * abs(noise(p)) + 0.3 * abs(noise(p * 2.13 + vec3f(7.1, 3.7, 1.9))) + 0.15 * abs(noise(p * 4.41 + vec3f(3.3, 9.1, 5.7)));
}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(stuff);
  if (any(id >= size)) { return; }
  var s = max(textureLoad(stuff, id, 0), vec4f(0.0));
  let high = (f32(id.y) + 0.5) / f32(size.y);
  let more = 1.0 + k.mistMore * smoothstep(k.mistFrom, k.mistTo, high);
  let here = vec3f(id) + 0.5;
  let a = textureLoad(one, id, 0); let b = textureLoad(two, id, 0);
  var edge = k.edge; var deep = 1.0; var low = 0.004;
  if (k.billow.x > 0.0 && s.y + s.w > 0.002) {
    // Two sets of billows, each drawn anew while the other carries the picture.
    let n = (k.billow.z * heads((here - a.xyz) / k.billow.y) + (1.0 - k.billow.z) * heads((here - b.xyz) / k.billow.y + vec3f(31.0))) * 3.4;
    edge = k.edge * max(0.25, 1.0 + k.billow.x * (1.0 - n));
    deep = clamp(1.0 + 0.8 * k.billow.x * (n - 1.0) , 0.2, 2.0);
    low = 0.004 + 0.06 * k.billow.x * max(0.0, 1.0 - n);
  }
  // Clouds have edges: what is thinner than that is not there.
  let smoke = s.y * smoothstep(0.35 * edge, edge + 1e-5, s.y) * k.smoke * more * deep / f32(size.y);
  let dust = s.w * smoothstep(low, low * 2.0 + 0.022, s.w) * k.dust * deep / f32(size.y);
  // Moist air that has been lifted far enough: a smooth veil, where no smoke is.
  var veil = 0.0;
  if (k.veil.y > 0.0) {
    let home = here.y - a.w;
    let lifted = a.w;
    for (var n = 0; n < 3; n++) {
      let off = (home - k.veils[n] * f32(size.y)) / (k.veil.x * f32(size.y));
      veil = max(veil, exp(-off * off * 2.0) * select(0.0, 1.0, k.veils[n] > 0.0));
    }
    veil *= smoothstep(k.veil.z, k.veil.z * 2.2, lifted / f32(size.y)) * k.veil.y / f32(size.y);
  }
  let sum = smoke + dust + veil;
  let share = dust / max(sum, 1e-6);
  textureStore(out, id, vec4f(sum, (smoke + dust) * k.fire * pow(s.z, k.power), mix(k.white, k.dusty, share), share));
}`;
/** The thickest smoke in every block of cells and just round it. */
const MOST = /* wgsl */ `
@group(0) @binding(1) var medium: texture_3d<f32>;
@group(0) @binding(2) var out: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(2, 2, 2) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(out))) { return; }
  let top = vec3i(textureDimensions(medium)) - 1;
  let c = vec3i(id) * ${BLOCK};
  var most = 0.0;
  for (var z = -1; z <= ${BLOCK}; z++) { for (var y = -1; y <= ${BLOCK}; y++) { for (var x = -1; x <= ${BLOCK}; x++) {
    most = max(most, textureLoad(medium, clamp(c + vec3i(x, y, z), vec3i(0), top), 0).x);
  } } }
  textureStore(out, id, vec4f(most, 0.0, 0.0, 0.0));
}`;
/** How much smoke lies between a place and the two far lights. */
const SHADE = /* wgsl */ `${LOOK}
@group(0) @binding(1) var medium: texture_3d<f32>;
@group(0) @binding(2) var out: texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var most: texture_3d<f32>;
fn through(home: vec3f, way: vec3f, size: vec3f) -> f32 {
  var p = home + way * 0.7; var sum = 0.0;
  for (var n = 0; n < 900; n++) {
    if (any(p < vec3f(0.0)) || any(p >= size) || sum > 24.0) { break; }
    let b = floor(p / ${BLOCK}.0);
    if (textureLoad(most, vec3i(b), 0).x <= 0.0) {
      let t = (select(b, b + 1.0, way > vec3f(0.0)) * ${BLOCK}.0 - p) / way;
      p += way * (max(0.0, min(t.x, min(t.y, t.z))) + 0.02);
      continue;
    }
    sum += textureSampleLevel(medium, lin, p / size, 0.0).x * 1.4;
    p += way * 1.4;
  }
  return sum;
}
@compute @workgroup_size(${GROUP}, ${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(out))) { return; }
  let size = vec3f(textureDimensions(medium));
  let p = (vec3f(id) + 0.5) * 2.0;
  textureStore(out, id, vec4f(exp(-through(p, k.left.xyz, size)), exp(-through(p, k.right.xyz, size)), 0.0, 0.0));
}`;
const TRACE = /* wgsl */ `${LOOK}
@group(0) @binding(1) var medium: texture_3d<f32>;
@group(0) @binding(2) var most: texture_3d<f32>;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var shade: texture_3d<f32>;
@group(0) @binding(5) var vel: texture_3d<f32>;
@group(0) @binding(6) var<storage, read_write> sum: array<vec4f>;
var<private> state: u32;
fn lot() -> f32 {
  state = state * 747796405u + 2891336453u;
  let w = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return f32((w >> 22u) ^ w) / 4294967296.0;
}
fn phase(c: f32) -> f32 { let g = k.forward; let d = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (d * sqrt(d)); }
fn scatter(d: vec3f) -> vec3f {
  let g = k.forward;
  let s = (1.0 - g * g) / (1.0 - g + 2.0 * g * lot());
  let c = select((1.0 + g * g - s * s) / (2.0 * g), 1.0 - 2.0 * lot(), abs(g) < 0.01);
  let r = sqrt(max(0.0, 1.0 - c * c)); let a = 6.2831853 * lot();
  let h = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(d.y) < 0.9);
  let x = normalize(cross(h, d)); let y = cross(d, x);
  return normalize(x * (r * cos(a)) + y * (r * sin(a)) + d * c);
}
/** The next thing a ray meets: true if there is one. The smoke's own light is gathered on the way. */
fn fly(home: ptr<function, vec3f>, d: vec3f, size: vec3f, share: f32, fire: ptr<function, f32>) -> bool {
  var p = *home;
  for (var n = 0; n < 1400; n++) {
    if (any(p < vec3f(0.0)) || any(p >= size)) { return false; }
    let b = floor(p / ${BLOCK}.0);
    let t = (select(b, b + 1.0, d > vec3f(0.0)) * ${BLOCK}.0 - p) / d;
    let exit = max(0.0, min(t.x, min(t.y, t.z))) + 0.004;
    let m = textureLoad(most, vec3i(b), 0).x;
    if (m <= 1e-7) { p += d * exit; continue; }
    let go = -log(1.0 - lot()) / m;
    if (go > exit) { p += d * exit; continue; }
    p += d * go;
    let v = textureSampleLevel(medium, lin, p / size, 0.0);
    *fire += share * v.y / m;
    if (lot() * m < v.x) { *home = p; return true; }
  }
  return false;
}
/** The smoke's own light straight ahead, step by step: thin glowing gas would be met by chance too seldom. */
fn ahead(home: vec3f, d: vec3f, size: vec3f) -> f32 {
  var p = home + d * lot(); var left = 1.0; var got = 0.0;
  for (var n = 0; n < 1400; n++) {
    if (any(p < vec3f(0.0)) || any(p >= size) || left < 0.004) { break; }
    let b = floor(p / ${BLOCK}.0);
    if (textureLoad(most, vec3i(b), 0).x <= 1e-7) {
      let t = (select(b, b + 1.0, d > vec3f(0.0)) * ${BLOCK}.0 - p) / d;
      p += d * (max(0.0, min(t.x, min(t.y, t.z))) + 0.02);
      continue;
    }
    let v = textureSampleLevel(medium, lin, p / size, 0.0);
    got += left * v.y;
    left *= exp(-v.x);
    p += d;
  }
  return got;
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= k.wide || id.y >= k.high) { return; }
  let size = vec3f(textureDimensions(medium));
  let at = (id.y * k.wide + id.x) * 3u;
  state = (id.x * 1973u + id.y * 9277u) ^ (k.seed * 26699u + 17u);
  state = state * 747796405u + 2891336453u;
  var a = vec4f(0.0); var b = vec4f(0.0); var c = vec4f(0.0);
  for (var r = 0u; r < k.rays; r++) {
    let spot = vec2f(f32(id.x) + lot(), f32(id.y) + lot()) / vec2f(f32(k.wide), f32(k.high));
    let goal = k.corner.xyz + k.across.xyz * spot.x + k.up.xyz * (1.0 - spot.y);
    var d = normalize(goal - k.eye.xyz);
    d = select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
    // To the box first.
    let t0 = (vec3f(0.0) - k.eye.xyz) / d; let t1 = (size - k.eye.xyz) / d;
    let near = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), max(min(t0.z, t1.z), 0.0));
    let far = min(max(t0.x, t1.x), min(max(t0.y, t1.y), max(t0.z, t1.z)));
    if (near >= far) { continue; }
    var p = k.eye.xyz + d * (near + 0.01);
    var share = 1.0; var fire = 0.0; var light = vec2f(0.0); var open = vec2f(0.0);
    var met = false;
    // One ray of each handful gathers what glows on the way; the walk adds what the smoke throws about.
    if (r == 0u) { fire = f32(k.rays) * ahead(p, d, size); }
    for (var n = 0; n < 160; n++) {
      if (!fly(&p, d, size, select(share, 0.0, n == 0), &fire)) {
        if (met) { open += share * vec2f(smoothstep(-0.12, 0.35, d.y), smoothstep(0.12, -0.35, d.y)); }
        break;
      }
      let v = textureSampleLevel(medium, lin, p / size, 0.0);
      if (!met) {
        met = true;
        let w = textureSampleLevel(vel, lin, p / size, 0.0).xyz;
        c += vec4f(w.xy, v.w, 1.0);
        b += vec4f(0.0, 0.0, v.w, 1.0);
      }
      share *= v.z;
      let s = textureSampleLevel(shade, lin, p / size, 0.0).xy;
      light += share * s * vec2f(phase(dot(d, k.left.xyz)), phase(dot(d, k.right.xyz)));
      if (share < 0.25) { if (lot() > share * 2.0) { break; } share = 0.5; }
      d = scatter(d);
      d = select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
    }
    a += vec4f(fire, light, select(0.0, 1.0, met));
    b += vec4f(open, 0.0, 0.0);
  }
  sum[at] += a; sum[at + 1u] += b; sum[at + 2u] += c;
}`;

// ---------------------------------------------------------------- the run

type Said = (text: string) => void;

export async function run(job: FluidJob, said: Said, send: (name: string, data: ArrayBuffer) => Promise<void>): Promise<void> {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no WebGPU here');
  const device = await adapter.requestDevice({ requiredFeatures: ['float32-filterable'], requiredLimits: { maxBufferSize: adapter.limits.maxBufferSize, maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize } });
  let broken = '';
  void device.lost.then((l) => (broken = `the card gave up: ${l.message}`));
  device.addEventListener('uncapturederror', (e) => (broken ||= e.error.message));
  const check = (): void => {
    if (broken) throw new Error(broken.slice(0, 1500));
  };
  const start = performance.now();
  const clock = (): string => `${((performance.now() - start) / 1000).toFixed(1)} s`;

  const [nx, ny, nz] = job.grid;
  const box = (format: GPUTextureFormat, by = 1, label = ''): GPUTexture =>
    device.createTexture({ label, dimension: '3d', size: [Math.ceil(nx / by), Math.ceil(ny / by), Math.ceil(nz / by)], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
  const pipes = new Map<string, GPUComputePipeline>();
  const pipe = async (name: string, code: string): Promise<void> => {
    const module = device.createShaderModule({ label: name, code });
    for (const m of (await module.getCompilationInfo()).messages) if (m.type === 'error') throw new Error(`${name}, line ${m.lineNum}: ${m.message}\n${code.split('\n')[m.lineNum - 1] ?? ''}`);
    pipes.set(name, await device.createComputePipelineAsync({ label: name, layout: 'auto', compute: { module, entryPoint: 'main' } }));
  };
  const codes: Readonly<Record<string, string>> = {
    speedOn: carry(1, true), speedBack: carry(-1, true), mendSpeed: MEND_SPEED, stuffOn: carry(1, false), stuffBack: carry(-1, false), mendStuff: MEND_STUFF,
    turn: TURN, force: FORCE, pressed: PRESSED, smooth: SMOOTH, coarser: COARSER, finer: FINER, nothing: NOTHING, push: PUSH,
    startStuff: START_STUFF, startSpeed: START_SPEED, trail: TRAIL, medium: MEDIUM, most: MOST, shade: SHADE, trace: TRACE,
  };
  await Promise.all(Object.entries(codes).map(([name, code]) => pipe(name, code)));
  check();

  const lin = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const numbers = device.createBuffer({ size: 4 * (28 + 72 + 12), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const a = box('rgba16float', 1, 'a');
  let [speed, stuff, b, c] = ['speed', 'stuff', 'b', 'c'].map((n) => box('rgba16float', 1, n)) as [GPUTexture, GPUTexture, GPUTexture, GPUTexture];
  // How far the air has come, twice: while one is new the other is in use.
  const trails = job.look.billow || job.look.veils ? [box('rgba16float', 1, 'trail 1'), box('rgba16float', 1, 'trail 2')] : [];
  const fresh = [0, 1].map((v) => {
    const b = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, new Float32Array([v, 0, 0, 0]));
    return b;
  });
  /** After how many steps the billows are drawn anew. */
  const ROUND = Math.round(90 * (ny / (job.finest ?? ny)));
  const levels: { p: GPUTexture; q: GPUTexture; rhs: GPUTexture; cell: GPUBuffer }[] = [];
  for (let by = 1; levels.length < 7 && nx % by === 0 && ny % by === 0 && nz % by === 0 && Math.min(nx, ny, nz) / by >= 4; by *= 2) {
    const cell = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(cell, 0, new Float32Array([by, 0, 0, 0]));
    levels.push({ p: box('r32float', by, `p${by}`), q: box('r32float', by, `q${by}`), rhs: box('r32float', by, `rhs${by}`), cell });
  }
  const views = new Map<GPUTexture, GPUTextureView>();
  const seen = (t: GPUTexture): GPUTextureView => {
    let v = views.get(t);
    if (!v) views.set(t, (v = t.createView()));
    return v;
  };
  type Bound = GPUTexture | GPUBuffer | GPUSampler;
  const kept = new Map<string, GPUBindGroup>();
  const ids = new Map<object, number>();
  const idOf = (o: object): number => {
    if (!ids.has(o)) ids.set(o, ids.size);
    return ids.get(o)!;
  };
  let encoder = device.createCommandEncoder();
  const go = (name: string, size: readonly [number, number, number], bound: Readonly<Record<number, Bound>>, group = GROUP): void => {
    const key = `${name}:${Object.entries(bound).map(([k, o]) => `${k}=${idOf(o)}`).join(',')}`;
    const p = pipes.get(name)!;
    let set = kept.get(key);
    if (!set)
      kept.set(key, (set = device.createBindGroup({
        label: name,
        layout: p.getBindGroupLayout(0),
        entries: Object.entries(bound).map(([k, o]) => ({ binding: Number(k), resource: o instanceof GPUTexture ? seen(o) : o instanceof GPUBuffer ? { buffer: o } : o })),
      })));
    const pass = encoder.beginComputePass();
    pass.setPipeline(p);
    pass.setBindGroup(0, set);
    pass.dispatchWorkgroups(Math.ceil(size[0] / group), Math.ceil(size[1] / group), Math.ceil(size[2] / group));
    pass.end();
  };
  const flush = (): void => {
    device.queue.submit([encoder.finish()]);
    encoder = device.createCommandEncoder();
  };
  const all = [nx, ny, nz] as const;

  const tell = (step: number): void => {
    const v = new Float32Array(28 + 72 + 12);
    v[100] = job.burn ?? 0;
    if (job.shake) v.set([job.shake.much, job.shake.wide * ny, 0.02 * ny], 104);
    if (job.blast) v.set([job.blast.fast, job.blast.from * ny, job.blast.wide * ny, job.blast.high * ny], 108);
    const live = job.sources.filter((s) => step >= (s.from ?? 0) && step < (s.to ?? Infinity)).slice(0, 6);
    v.set([job.lift, job.weight, job.layer, job.swirl, job.drag, job.glow, job.fade, job.thin, job.wind[0], job.wind[1], job.dust.from, job.dust.to, job.dust.much, job.dust.wide, step < job.swell.steps ? job.swell.much * (1 - step / job.swell.steps) : 0, step, job.seed, live.length, 1 / ny, step === 0 ? (job.ball?.rough ?? 0) : (live[0]?.rough ?? 0.6)]);
    if (job.ball) v.set([nx / 2, job.ball.high * ny, nz / 2, job.ball.wide * ny], 20);
    v.set([(job.floor?.wide ?? 0) * ny, (job.floor?.high ?? 0) * ny, job.floor?.much ?? 0, job.ball?.squash ?? 1], 24);
    live.forEach((s, k) => {
      const beat = 1 + (s.flicker ?? 0) * (Math.sin(step * 0.11 + k * 2.1) * 0.5 + Math.sin(step * 0.047 + k) * 0.5);
      v.set([nx / 2 + s.at[0] * ny, s.at[1] * ny, nz / 2 + s.at[2] * ny, s.wide * ny * beat], 28 + k * 4);
      v.set(s.gives, 52 + k * 4);
      v.set([...(s.push ?? [0, 0, 0]), s.flat ? 1 / (1 - Math.min(0.95, s.flat)) : 1], 76 + k * 4);
    });
    device.queue.writeBuffer(numbers, 0, v);
  };

  tell(0);
  go('startStuff', all, { 0: numbers, 4: stuff });
  go('startSpeed', all, { 0: numbers, 4: speed });
  for (const l of levels) go('nothing', [l.p.width, l.p.height, l.p.depthOrArrayLayers], { 3: l.p });
  flush();

  /** One step of the air. */
  const step = (n: number): void => {
    tell(n);
    go('speedOn', all, { 0: numbers, 1: lin, 2: speed, 3: speed, 4: a });
    go('speedBack', all, { 0: numbers, 1: lin, 2: speed, 3: a, 4: b });
    go('mendSpeed', all, { 0: numbers, 1: lin, 2: speed, 3: speed, 4: c, 5: a, 6: b });
    [speed, c] = [c, speed];
    go('turn', all, { 2: speed, 4: a });
    go('force', all, { 0: numbers, 2: speed, 3: stuff, 4: b, 5: a });
    [speed, b] = [b, speed];
    go('pressed', all, { 0: numbers, 2: speed, 3: stuff, 4: levels[0]!.rhs });
    const smooth = (l: (typeof levels)[number], times: number): void => {
      for (let k = 0; k < times; k++) {
        go('smooth', [l.p.width, l.p.height, l.p.depthOrArrayLayers], { 0: l.cell, 1: l.p, 2: l.rhs, 3: l.q });
        [l.p, l.q] = [l.q, l.p];
      }
    };
    for (let cycle = 0; cycle < 2; cycle++) {
      for (let k = 0; k < levels.length - 1; k++) {
        const [fine, coarse] = [levels[k]!, levels[k + 1]!];
        smooth(fine, 2);
        const size = [coarse.p.width, coarse.p.height, coarse.p.depthOrArrayLayers] as const;
        go('coarser', size, { 0: fine.cell, 1: fine.p, 2: fine.rhs, 3: coarse.rhs });
        go('nothing', size, { 3: coarse.p });
      }
      smooth(levels.at(-1)!, 12);
      for (let k = levels.length - 2; k >= 0; k--) {
        const [fine, coarse] = [levels[k]!, levels[k + 1]!];
        go('finer', [fine.p.width, fine.p.height, fine.p.depthOrArrayLayers], { 1: fine.p, 2: coarse.p, 3: fine.q, 4: lin });
        [fine.p, fine.q] = [fine.q, fine.p];
        smooth(fine, 2);
      }
    }
    go('push', all, { 1: levels[0]!.p, 2: speed, 3: c });
    [speed, c] = [c, speed];
    go('stuffOn', all, { 0: numbers, 1: lin, 2: speed, 3: stuff, 4: a });
    go('stuffBack', all, { 0: numbers, 1: lin, 2: speed, 3: a, 4: b });
    go('mendStuff', all, { 0: numbers, 1: lin, 2: speed, 3: stuff, 4: c, 5: a, 6: b });
    [stuff, c] = [c, stuff];
    for (let k = 0; k < trails.length; k++) {
      go('trail', all, { 0: numbers, 1: lin, 2: speed, 3: trails[k]!, 4: c, 5: fresh[(n + (k * ROUND) / 2) % ROUND < 1 && n > 0 ? 1 : 0]! });
      [trails[k], c] = [c, trails[k]!];
    }
    flush();
  };

  // What the eye needs.
  const { picture: v, look } = job;
  const [wide, high] = [v.wide, v.high];
  const most = device.createTexture({ dimension: '3d', size: [Math.ceil(nx / BLOCK), Math.ceil(ny / BLOCK), Math.ceil(nz / BLOCK)], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
  const shade = box('rgba16float', 2, 'shade');
  const sums = device.createBuffer({ size: wide * high * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const read = device.createBuffer({ size: wide * high * 48, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const how = device.createBuffer({ size: 4 * 52, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const unit = (w: readonly [number, number, number]): number[] => w.map((x) => x / Math.hypot(...w) || 1e-5);
  const ask = (rays: number, seed: number, after = 0): void => {
    const f = new Float32Array(52);
    // The first set counts least when it has just been drawn anew, and most half a round later.
    const turn = (after % ROUND) / ROUND;
    if (look.billow) f.set([look.billow.much, look.billow.wide * ny, 1 - Math.abs(2 * turn - 1)], 40);
    if (look.veils) {
      f.set(look.veils.at, 44);
      f.set([look.veils.deep, look.veils.thick, look.veils.lift], 48);
    }
    const [across, tall] = [v.across * ny, (v.across * ny * high) / wide];
    const middle = nx / 2 + (v.middle ?? 0) * ny;
    f.set([middle, v.eye * ny, nz / 2 + v.away * ny, 0, middle - across / 2, v.low * ny, nz / 2, 0, across, 0, 0, 0, 0, tall, 0, 0, ...unit(job.left), 0, ...unit(job.right), 0]);
    f.set([look.smoke, look.dust, look.white, look.dusty, look.fire, look.power, look.forward, look.edge ?? 0, look.mist?.from ?? 9, look.mist?.to ?? 10, look.mist?.more ?? 0, 0], 24);
    new Uint32Array(f.buffer).set([wide, high, rays, seed], 36);
    device.queue.writeBuffer(how, 0, f);
  };
  const look_ = async (n: number): Promise<void> => {
    encoder.clearBuffer(sums);
    ask(1, 1, job.frames[n]!);
    // `a`, `b` and `c` are free between two steps.
    go('medium', all, { 0: how, 1: stuff, 2: a, 3: trails[0] ?? b, 4: trails[1] ?? b });
    go('most', [most.width, most.height, most.depthOrArrayLayers], { 1: a, 2: most }, 2);
    go('shade', [shade.width, shade.height, shade.depthOrArrayLayers], { 0: how, 1: a, 2: shade, 3: lin, 4: most });
    flush();
    await device.queue.onSubmittedWorkDone();
    const turn = 8;
    for (let k = 0; k < job.rays; k += turn) {
      ask(Math.min(turn, job.rays - k), 1 + k + n * 7919);
      go('trace', [wide, high, 1], { 0: how, 1: a, 2: most, 3: lin, 4: shade, 5: speed, 6: sums }, 8);
      flush();
      await device.queue.onSubmittedWorkDone();
      check();
    }
    encoder.copyBufferToBuffer(sums, 0, read, 0, sums.size);
    flush();
    await read.mapAsync(GPUMapMode.READ);
    const got = read.getMappedRange().slice(0);
    read.unmap();
    await send(`${job.name}-${String(n).padStart(3, '0')}`, got);
  };

  said(`${nx} x ${ny} x ${nz} cells, ${levels.length} grids for the pressure, ready after ${clock()}`);
  let done = 0;
  for (let k = 0; k < job.frames.length; k++) {
    for (; done < job.frames[k]!; done++) {
      step(done);
      if (done % 4 === 3) {
        await device.queue.onSubmittedWorkDone();
        check();
      }
    }
    await look_(k);
    if (k % 6 === 5 || k === job.frames.length - 1) said(`picture ${k + 1} of ${job.frames.length}, step ${done} (${clock()})`);
  }
  check();
  device.destroy();
}
