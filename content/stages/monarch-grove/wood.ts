/**
 * The photographed wood as a place: its firs stand in the world's depth, and light travels over it.
 *
 * The sky layer paints the wood, and a picture has no depth and cannot be lit. Two meshes give it
 * both, and neither paints anything of its own:
 *
 * - the **trunks**, a strip for each near trunk of the photograph, written into the depth buffer
 *   only: a butterfly that flies behind a fir is hidden by it;
 * - the **skin**, laid over the ground, those trunks and the wood behind them, which multiplies what
 *   is painted there: the photograph itself brightens behind the front of a clear, which runs out
 *   over the moss and up into the crowns, and around each tree the sun has come to while the night
 *   still lies on the rest.
 */
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DstColorFactor, Group, Mesh, MeshBasicNodeMaterial, OneFactor, ZeroFactor, type Node, type Vector4 } from 'three/webgpu';
import { attribute, dot, exp, float, log, max, mix, mrt, pow, smoothstep, sqrt, step, uniform, uniformArray, varying, vec3, vec4 } from 'three/tsl';
import { DAYLIGHT, environmentUniforms, frameUniforms } from '@prismfall/sdk';
import { FLOOR, PHOTO, stand, TREES, type Seen } from './grove';
import { EYE } from './motion';

type F = Node<'float'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const cast = <T>(n: unknown): T => n as T;

const RAD = Math.PI / 180;

/** The skin: how far to the sides it reaches, how low and how high, how far off the wood closes the view, and how much later the light is up in the crowns (units of way for each unit of height). */
export const SKIN = { side: 62, low: -34, high: 40, edge: 108, climb: 1.2 } as const;

/** A place seen `azimuth` degrees right of the board's axis and `elevation` above the horizon: on the ground, or on the wood that ends it. */
export function placeAt(azimuth: number, elevation: number): [number, number, number] {
  const down = EYE.y - FLOOR;
  const ground = elevation < 0 ? down / Math.tan(-elevation * RAD) : Infinity;
  const away = Math.min(SKIN.edge, ground);
  return [away * Math.sin(azimuth * RAD), ground <= SKIN.edge ? FLOOR : EYE.y + away * Math.tan(elevation * RAD), EYE.z - away * Math.cos(azimuth * RAD)];
}

/** How far a clear's light has gone when it gets to a place: out over the ground from under the board, then up. */
export const wayTo = (x: number, y: number, z: number): number => Math.hypot(x, z) + SKIN.climb * Math.max(0, y - FLOOR);

export interface Sheet {
  readonly position: Float32Array;
  /** Of each corner: how far the light goes to it, its azimuth and elevation (degrees), and how much of the light it takes. */
  readonly seen: Float32Array;
  readonly index: Uint16Array;
}

/** The two ends of a trunk of the photograph, `nearer` units before its middle, `wide` times as wide. */
function strip(s: Seen, nearer: number, wide: number): [number, number, number][][] {
  const t = stand(s);
  const [dx, dz] = [t.x - EYE.x, t.z - EYE.z];
  const far = Math.hypot(dx, dz);
  const k = (far - nearer) / far;
  // Across the line of sight, to the right.
  const [rx, rz] = [-dz / far, dx / far];
  const top = EYE.y + far * Math.tan(SKIN.high * RAD);
  const at = (y: number, side: number): [number, number, number] => {
    const x = t.x + t.lean * (y - t.foot);
    const r = t.radius * wide * side;
    return [EYE.x + (x - EYE.x) * k + rx * r, y, EYE.z + dz * k + rz * r];
  };
  return [t.foot - 0.4, top].map((y) => [-1, 1].map((side) => at(y, side)));
}

/** The near trunks as strips across the line of sight: what the depth buffer is given of them. */
export function trunkStrips(trunks: readonly Seen[] = Object.values(PHOTO)): { position: Float32Array; index: Uint16Array } {
  const position: number[] = [];
  const index: number[] = [];
  for (const s of trunks) {
    const from = position.length / 3;
    for (const row of strip(s, 0, 1)) for (const p of row) position.push(...p);
    index.push(from, from + 1, from + 2, from + 1, from + 3, from + 2);
  }
  return { position: new Float32Array(position), index: new Uint16Array(index) };
}

const seenFrom = (x: number, y: number, z: number): [number, number] => [Math.atan2(x - EYE.x, EYE.z - z) / RAD, Math.atan2(y - EYE.y, Math.hypot(x - EYE.x, EYE.z - z)) / RAD];

/** The skin over the picture: ground, wood, and the near trunks where they stand. */
export function skinSheet(trunks: readonly Seen[] = Object.values(PHOTO)): Sheet {
  const position: number[] = [];
  const seen: number[] = [];
  const index: number[] = [];
  const put = ([x, y, z]: readonly [number, number, number], share: number): void => {
    position.push(x, y, z);
    seen.push(wayTo(x, y, z), ...seenFrom(x, y, z), share);
  };
  const edge = -Math.atan((EYE.y - FLOOR) / SKIN.edge) / RAD;
  const rows: number[] = [SKIN.low, -29, -25, -21.5, -18.5, -16, -13.8, -12, -10.4, -9, -8, edge, -4.5, -1, 3, 7, 11, 15, 19, 24, 31, SKIN.high];
  const columns = 32;
  for (const e of rows) {
    for (let c = 0; c <= columns; c++) {
      const a = -SKIN.side + (2 * SKIN.side * c) / columns;
      // It thins out at the sides and at the top, which nobody sees unless in a headset.
      put(placeAt(a, e), Math.min(1, (SKIN.side - Math.abs(a)) / 10, (SKIN.high - e) / 8));
    }
  }
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c < columns; c++) {
      const i = r * (columns + 1) + c;
      index.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
    }
  }
  for (const s of trunks) {
    const from = position.length / 3;
    for (const row of strip(s, 0.15, 1)) for (const p of row) put(p, 1);
    index.push(from, from + 1, from + 2, from + 1, from + 3, from + 2);
  }
  return { position: new Float32Array(position), seen: new Float32Array(seen), index: new Uint16Array(index) };
}

// --- The light --------------------------------------------------------------------------------

/** What the manifest sets of the light on the photograph. */
export interface Shine {
  /** Its colour (linear), and how many times brighter it makes what is painted: by night, by day, and around a tree in its first sun. */
  readonly color: readonly [number, number, number];
  readonly night: number;
  readonly day: number;
  readonly dawn: number;
}

/** The light behind a clear's front: how long before it (s) it is felt, how soon it is gone again, and the power that keeps the small clears from going unseen. */
export const BEHIND = { lead: 0.2, after: 0.95, lift: 0.45 } as const;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** That light `way` of the way out (0 the board .. 1 the horizon), `age` seconds after a clear of `strength` that gets as far as `reach`. */
export function lightBehind(way: number, age: number, strength: number, reach: number, travel: number): number {
  if (strength <= 0) return 0;
  const since = age - way * travel;
  const swell = since < 0 ? Math.exp(-((since / BEHIND.lead) ** 2)) : Math.exp(-since / BEHIND.after);
  return swell * strength ** BEHIND.lift * (1 - smooth(reach * 0.7, reach * 1.1, way));
}

/** `lightBehind` in the shader, summed over the clears on their way; as much of it as the player's settings leave. */
export function behindNode(far: F): F {
  const u = frameUniforms;
  const way = cast<F>(log(max(far, u.waveShape.x).div(u.waveShape.x)).mul(u.waveShape.y));
  let sum = cast<F>(float(0));
  for (const slot of [u.wave0, u.wave1, u.wave2, u.wave3]) {
    const since = u.time.sub(slot.x).sub(way.div(u.waveShape.z));
    const before = since.min(0).div(BEHIND.lead);
    const swell = mix(exp(since.max(0).div(-BEHIND.after)), exp(before.mul(before).negate()), step(since, 0));
    const reaches = smoothstep(slot.z.mul(0.7), slot.z.mul(1.1).add(1e-4), way).oneMinus();
    sum = cast<F>(sum.add(swell.mul(pow(max(slot.y, 1e-6), BEHIND.lift)).mul(reaches).mul(step(1e-3, slot.y))));
  }
  return cast<F>(sum.min(1.4).mul(u.waveLight));
}

/** Seconds after a clear until nothing of its light is left on the photograph. */
export const spent = (travel: number): number => travel * 1.15 + BEHIND.after * 5;

/** The picture between a tree's crown and its foot (degrees of elevation): the sun comes down it as it comes down the insects. */
const CROWN = 19;
const FOOT = -17;
/** Half-width of the wood that is lit along with a tree, degrees. */
const AROUND = 6.5;

/** How far the first sun of a tree lies on the photograph at a place seen from the eye. */
export function firstSun(azimuth: number, elevation: number, tree: number, front: number): number {
  const wake = Math.min(1, Math.max(0, (CROWN - elevation) / (CROWN - FOOT)));
  return Math.exp(-(((azimuth - tree) / AROUND) ** 2)) * smooth(0, 0.3, front - wake * 0.95);
}

/**
 * The host's night takes light from every material of a world (`DAYLIGHT`): the brighter it is the
 * larger the share, up to lamps, which keep all of it. The skin's numbers are not a surface's light
 * but how much brighter it makes the picture, so they are turned round: `against(wanted)` is what
 * must be put down for `wanted` to arrive. Its curve is solved on the brightest channel's scale by
 * one guess and one step of Newton's method, as in the other worlds that paint by the hour.
 */
export const GUESS = { dark: 0.0185, bend: 1.8 } as const;

export function against(wanted: readonly [number, number, number], day: number): [number, number, number] {
  const blend = (a: number, b: number, t: number): number => a + (b - a) * t;
  const { floor, darkShare, darkScale, lamp } = DAYLIGHT;
  const least = blend(floor, 1, day);
  const extra = (darkShare - floor) * (1 - day);
  const tint = DAYLIGHT.tint.map((v) => blend(v, 1, day)) as [number, number, number];
  const luminance = (0.2126 * wanted[0]) / tint[0] + (0.7152 * wanted[1]) / tint[1] + (0.0722 * wanted[2]) / tint[2];
  const left = Math.max(1e-5, luminance);
  const guess = left / (least + extra * Math.exp(-left / blend(GUESS.dark, darkScale, Math.sqrt(day))));
  const e = extra * Math.exp(-guess / darkScale);
  const need = Math.max(left, guess - (guess * (least + e) - left) / (least + e * (1 - guess / darkScale)));
  const rest = 1 - least;
  const bend = GUESS.bend * rest + 1e-4;
  const most = Math.max(...wanted.map((v, i) => v / tint[i]!));
  let top = lamp[0] + (Math.sqrt(least * least + 4 * bend * Math.max(0, most - lamp[0] * least)) - least) / (2 * bend);
  let shining = smooth(lamp[0], lamp[1], top);
  const asked = Math.max(...wanted.map((v, i) => v / blend(tint[i]!, 1, shining)));
  const t = Math.min(1, Math.max(0, (top - lamp[0]) / (lamp[1] - lamp[0])));
  top -= (top * (least + rest * shining) - asked) / (least + rest * (shining + (top * 6 * t * (1 - t)) / (lamp[1] - lamp[0])));
  shining = smooth(lamp[0], lamp[1], top);
  const keeps = blend(left / need, 1, shining);
  return wanted.map((v, i) => v / (keeps * blend(tint[i]!, 1, shining))) as [number, number, number];
}

/** `against` in the shader. */
export function againstNode(wanted: V3): V3 {
  const day = environmentUniforms.daylight;
  const { floor, darkShare, darkScale, lamp } = DAYLIGHT;
  const brightest = (c: V3): F => cast<F>(max(c.x, max(c.y, c.z)));
  const white = vec3(1, 1, 1);
  const least = mix(float(floor), 1, day);
  const extra = day.oneMinus().mul(darkShare - floor);
  const tint = mix(vec3(...DAYLIGHT.tint), white, day);
  const bare = cast<V3>(wanted.div(tint));
  const left = max(dot(bare, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  const guess = left.div(exp(left.negate().div(mix(float(GUESS.dark), darkScale, sqrt(day)))).mul(extra).add(least));
  const e = exp(guess.div(-darkScale)).mul(extra);
  const need = max(left, guess.sub(guess.mul(least.add(e)).sub(left).div(guess.div(-darkScale).add(1).mul(e).add(least))));
  const rest = least.oneMinus();
  const bend = rest.mul(GUESS.bend).add(1e-4);
  const over = brightest(bare).sub(least.mul(lamp[0])).max(0);
  const top0 = sqrt(least.mul(least).add(bend.mul(4).mul(over))).sub(least).div(bend.mul(2)).add(lamp[0]);
  const shining0 = smoothstep(lamp[0], lamp[1], top0);
  const asked = brightest(cast<V3>(wanted.div(mix(tint, white, shining0))));
  const t = top0.sub(lamp[0]).div(lamp[1] - lamp[0]).clamp(0, 1);
  const slope = shining0.add(top0.mul(6).mul(t).mul(t.oneMinus()).div(lamp[1] - lamp[0])).mul(rest).add(least);
  const top = top0.sub(top0.mul(rest.mul(shining0).add(least)).sub(asked).div(slope));
  const shining = smoothstep(lamp[0], lamp[1], top);
  return cast<V3>(wanted.div(mix(left.div(need), 1, shining).mul(mix(tint, white, shining))));
}

export interface Wood {
  readonly object: Group;
  /** Shown only while there is light on it: `states` are the trees' (x: how far the sun is down each). */
  update(daylight: number): void;
  setPresence(presence: number): void;
  dispose(): void;
}

/** `states`: of each tree, x = how far the sun has come down it (the swarm's own numbers, written every frame). */
export function buildWood(shine: Shine, states: readonly Vector4[]): Wood {
  const object = new Group();
  object.name = 'wood';

  const strips = trunkStrips();
  const trunks = new BufferGeometry();
  trunks.setAttribute('position', new BufferAttribute(strips.position, 3));
  trunks.setIndex(new BufferAttribute(strips.index, 1));
  const solid = new MeshBasicNodeMaterial();
  solid.name = 'wood-depth';
  solid.colorWrite = false;
  solid.depthWrite = true;
  solid.side = DoubleSide;
  const depth = new Mesh(trunks, solid);
  depth.name = 'wood-depth';
  // After the sky, before everything that may be behind a trunk.
  depth.renderOrder = -19;
  depth.frustumCulled = false;

  const sheet = skinSheet();
  const skin = new BufferGeometry();
  skin.setAttribute('position', new BufferAttribute(sheet.position, 3));
  skin.setAttribute('seen', new BufferAttribute(sheet.seen, 4));
  skin.setIndex(new BufferAttribute(sheet.index, 1));
  const at = cast<V4>(attribute('seen', 'vec4'));
  const fronts = uniformArray(states as Vector4[], 'vec4');
  let sun = cast<F>(float(0));
  TREES.forEach((t, i) => {
    if (t.spray) return;
    const [azimuth] = seenFrom(t.x, t.foot, t.z);
    const across = at.y.sub(azimuth).div(AROUND);
    const wake = float(CROWN).sub(at.z).div(CROWN - FOOT).clamp(0, 1);
    const come = smoothstep(0, 0.3, cast<V4>(fronts.element(i)).x.sub(wake.mul(0.95)));
    sun = cast<F>(sun.add(exp(across.mul(across).negate()).mul(come)));
  });
  const passed = cast<V3>(varying(vec3(at.x, sun.min(1).mul(at.w), at.w)));
  const day = environmentUniforms.daylight;
  const color = vec3(...shine.color);
  const wave = behindNode(cast<F>(passed.x)).mul(passed.z).mul(mix(float(shine.night), shine.day, day));
  const first = passed.y.mul(day.oneMinus()).mul(shine.dawn);
  const presence = uniform(1);
  const light = new MeshBasicNodeMaterial();
  light.name = 'wood-light';
  // What is painted there, times one and this much more.
  light.colorNode = vec4(againstNode(cast<V3>(color.mul(wave.add(first)).mul(presence).add(1e-4))), 1);
  light.mrtNode = mrt({ emissive: vec4(0, 0, 0, 0) });
  light.transparent = true;
  light.blending = CustomBlending;
  light.blendSrc = DstColorFactor;
  light.blendDst = OneFactor;
  light.blendSrcAlpha = ZeroFactor;
  light.blendDstAlpha = OneFactor;
  light.depthWrite = false;
  light.side = DoubleSide;
  light.fog = false;
  const over = new Mesh(skin, light);
  over.name = 'wood-light';
  // On the picture and the butterflies before it, before anything that adds light in the air.
  over.renderOrder = -18;
  over.frustumCulled = false;
  object.add(depth, over);

  return {
    object,
    update(daylight) {
      const { time, waveShape } = frameUniforms;
      const lasts = spent(1 / Math.max(1e-6, waveShape.value.z));
      const passing = [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3].some((w) => w.value.y > 0 && time.value - w.value.x < lasts && time.value >= w.value.x);
      over.visible = passing || (daylight < 0.995 && states.some((s) => s.x > 0));
    },
    setPresence(v) {
      // Only while this world is (mostly) on screen, so that it never cuts into one fading in.
      depth.visible = v > 0.5;
      presence.value = v;
    },
    dispose() {
      trunks.dispose();
      skin.dispose();
      solid.dispose();
      light.dispose();
    },
  };
}

/** A manifest colour, linear. */
export const linear = (hex: string): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
