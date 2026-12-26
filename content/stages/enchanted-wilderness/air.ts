import { ClampToEdgeWrapping, HalfFloatType, LinearFilter, RepeatWrapping, Vector2, Vector4, type DataTexture, type Node, type Texture } from 'three/webgpu';
import { Fn, Loop, abs, atan, asin, cos, dot, exp, float, floor, fract, int, length, log2, max, mix, normalize, pow, rtt, sin, smoothstep, sqrt, tan, texture, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { LEAVES, SHADING, leafMap } from './canopy';
import { LOW, MIST, TO, UP, along, handOver, hours, type HourName } from './hours';
import { BOARD, CROWN, EYE, FLOOR, OVER, ROUND, SCALE, groundAt } from './place';
import seats from './fungi.json';

/**
 * What all layers of the wood share: the hour and its light, the leaves the light comes through, the
 * trunks that cut it, the mist one sees it in, the glow of the mushrooms, the wind. Whichever layer
 * updates first in a frame moves it on.
 *
 * The mist is worked out properly: along every line of sight, how much light the air before a place
 * scatters towards the eye. That is far too much for every point of the screen, and mist is soft. So
 * it is worked out for a table of directions and distances, thirty times a second, and everything
 * that is drawn looks up the air in front of itself (`inMist`).
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;
export const v4 = (n: unknown): V4 => n as V4;

const _u1 = (v = 0) => uniform(v);
type U1 = ReturnType<typeof _u1>;

const RAD = Math.PI / 180;
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- what a landing, a clear and a QUAD do

/** Light that runs out through the threads in the ground when a piece lands: how many at once, metres a second, how long a run lasts (seconds). */
export const RUNS = { most: 6, speed: 3.6, life: 3.4 } as const;
/** A gust after a clear: how fast its front goes (metres a second), how long the wood moves behind it, and how long the strongest one takes to rise (seconds). */
export const GUST = { speed: 9, life: 4.5, rise: 0.5 } as const;
/** What a QUAD does (seconds): the light of all mushrooms rises, stays, and sinks. */
export const CALL = { rise: 1.4, stay: 4.5, sink: 4 } as const;

/** Groups of mushrooms that shine on what is round them: their middle (metres: right, up, away) and how much light they give. */
export interface Cluster {
  readonly x: number;
  readonly high: number;
  readonly ahead: number;
  readonly power: number;
}
/** Out of the places where they grow: the stump low and at three heights of its trunk, and the fallen trunk. */
export const CLUSTERS: readonly Cluster[] = (() => {
  const groups: number[][][] = [
    seats.stump.filter((s) => s[1]! < 1.4),
    seats.stump.filter((s) => s[1]! >= 1.4 && s[1]! < 2.3),
    seats.stump.filter((s) => s[1]! >= 2.3 && s[1]! < 2.8),
    seats.stump.filter((s) => s[1]! >= 2.8),
    seats.fallen,
  ];
  return groups.filter((g) => g.length > 0).map((g) => {
    const mean = (i: number): number => g.reduce((s, q) => s + q[i]!, 0) / g.length;
    // They hang out from the bark: their light starts a hand's breadth before it, under them.
    return { x: mean(0) + 0.05, high: mean(1) - 0.1, ahead: mean(2) - 0.16, power: 0.45 + 0.2 * g.length };
  });
})();

/** How bright the light is that has run `age` seconds towards a place `away` metres from where the piece came down: it arrives, flares, and dies away. */
export function runAt(age: number, away: number): number {
  const since = age - away / RUNS.speed;
  if (!(age >= 0) || since < 0) return 0;
  return smooth(0, 0.16, since) * Math.exp(-since / 0.75);
}

/** How far the wood has answered a QUAD some seconds after it, 0..1. */
export function calledAt(age: number): number {
  if (!(age >= 0)) return 0;
  const { rise, stay, sink } = CALL;
  return smooth(0, rise, age) * smooth(rise + stay + sink, rise + stay, age);
}

/** A second QUAD while the wood still shines: how long ago it would have been to be as bright as now on the way up. */
export function calledAgain(age: number): number {
  const { rise, stay, sink } = CALL;
  if (!(age >= 0) || age >= rise + stay + sink) return 0;
  if (age <= rise) return age;
  const now = calledAt(age);
  let [low, high]: [number, number] = [0, rise];
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (calledAt(mid) < now) low = mid;
    else high = mid;
  }
  return high;
}

/** The gusts that go out from the board, one after the other. Nothing in it ever jumps: what moves with it is seen at every moment. */
export class Gust {
  /** Seconds since the last one came, and how strong it was. */
  age = 1e4;
  power = 0;
  /** How far its front has come (metres from the board), and how strong it is behind it just now. */
  front = 1e4;
  value = 0;

  blow(power: number): void {
    const left = this.age < GUST.life ? this.power * Math.exp(-this.age / 1.6) : 0;
    if (left > power) return;
    // It starts at the board when the wood is calm; what still sways goes on swaying.
    if (this.value < 0.04) this.front = 0;
    this.age = 0;
    this.power = power;
  }

  step(dt: number): void {
    this.age += dt;
    this.front += dt * GUST.speed;
    const want = this.age < GUST.life ? this.power * Math.exp(-this.age / 1.6) * smooth(GUST.life, GUST.life * 0.7, this.age) : 0;
    this.value = want > this.value ? Math.min(want, this.value + dt / GUST.rise) : want;
  }
}

// ---------------------------------------------------------------- the air

export interface Wood {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  /** Where the light stands (radians: to the right, up), and how strong it is while the moon hands over to the sun. */
  readonly at: U1;
  readonly up: U1;
  readonly direct: U1;
  /** 0 while the moon shines .. 1 when the sun does. */
  readonly sunny: U1;
  readonly light: HourColors<HourName>;
  /** How thick the mist is, and how much of it lies low; the music makes it swell. */
  readonly mist: U1;
  readonly low: U1;
  mistGain: number;
  /** How far the leaves are open: 0 as they hang, more after a clear and when the music rises. */
  readonly open: U1;
  openGain: number;
  /** How bright the shafts are; the music leads it. */
  readonly shafts: U1;
  /** Metres the air has carried the mist. */
  readonly wind: U1;
  /** A gust: how far its front has come (metres from the board), and how strong it is behind it. */
  readonly gust: U1;
  readonly gusting: U1;
  readonly blast: Gust;
  /** What moves in the leaves and the ferns without one; the music leads it. */
  readonly stir: U1;
  /** Runs of light through the ground: x (metres), seconds since they set out, strength. */
  readonly runs: readonly Vector4[];
  readonly runsNode: Node;
  nextRun: number;
  /** Seconds since a QUAD, and how far the wood has answered it. */
  callAge: number;
  readonly called: U1;
  /** How bright each group of mushrooms is just now; the music leads all of them. */
  readonly powers: readonly Vector4[];
  readonly powersNode: Node;
  readonly fox: U1;
  foxGain: number;
  /** Someone's head goes up: who hears it looks. Seconds since the last loud thing, and how loud it was. */
  alarmAge: number;
  alarm: number;
  /** The animals, for their shadows: x, z (metres), which way they look, how large they are; 0: not there. */
  readonly bodies: readonly Vector4[];
  readonly bodiesNode: Node;
  readonly leaves: DataTexture;
  shade: Shade | null;
  air: Air | null;
  lastTime: number;
  readonly reduced: boolean;
}

const woods = new WeakMap<GroundField, Wood>();

export function woodOf(ctx: EnvironmentContext): Wood {
  const known = woods.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const runs = Array.from({ length: RUNS.most }, () => new Vector4(0, 1e4, 0, 0));
  const bodies = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0));
  const powers = CLUSTERS.map((c) => new Vector4(c.x, c.high, -c.ahead, 0));
  const g: Wood = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    at: _u1(TO[0]![1] * RAD),
    up: _u1(UP[0]![1] * RAD),
    direct: _u1(1),
    sunny: _u1(1),
    light: hours(),
    mist: _u1(MIST[0]![1]),
    low: _u1(1),
    mistGain: 1,
    open: _u1(),
    openGain: 0,
    shafts: _u1(1),
    wind: _u1(),
    gust: _u1(),
    gusting: _u1(),
    blast: new Gust(),
    stir: _u1(1),
    runs,
    runsNode: uniformArray(runs, 'vec4') as unknown as Node,
    nextRun: 0,
    callAge: 1e4,
    called: _u1(),
    powers,
    powersNode: uniformArray(powers, 'vec4') as unknown as Node,
    fox: _u1(1),
    foxGain: 1,
    alarmAge: 1e4,
    alarm: 0,
    bodies,
    bodiesNode: uniformArray(bodies, 'vec4') as unknown as Node,
    leaves: leafMap(),
    shade: null,
    air: null,
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  const { detail } = ctx.quality;
  g.shade = shadeOf(g, detail === 'low' ? 256 : 512);
  g.air = airOf(g, detail);
  woods.set(ctx.ground, g);
  ctx.ground.provide((x, z) => FLOOR + groundAt((x - EYE.x) / SCALE, (EYE.z - z) / SCALE) * SCALE);
  return g;
}

export function releaseWood(ctx: EnvironmentContext): void {
  const g = woods.get(ctx.ground);
  if (!g || --g.users > 0) return;
  g.leaves.dispose();
  g.shade?.dispose();
  g.air?.dispose();
  ctx.ground.provide(null);
  woods.delete(ctx.ground);
}

/** Light sets out through the ground from under a column (world's x). */
export function runOut(g: Wood, x: number, strength: number): void {
  g.runs[g.nextRun]!.set((x - EYE.x) / SCALE, 0, strength, 0);
  g.nextRun = (g.nextRun + 1) % RUNS.most;
}
/** A gust goes out from the board. */
export const blow = (g: Wood, power: number): void => g.blast.blow(power);
/** Something is heard in the wood: whoever grazes may look up. */
export function heard(g: Wood, loud: number): void {
  if (g.alarmAge < 1.5 && g.alarm > loud) return;
  g.alarmAge = 0;
  g.alarm = loud;
}

export function tick(ctx: EnvironmentContext, g: Wood, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  const t = (g.time.value += dt);
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.at.value = along(TO, day) * RAD;
  g.up.value = along(UP, day) * RAD;
  g.direct.value = handOver(day);
  g.sunny.value = day > 0.33 ? 1 : 0;
  g.light.set(day);
  g.mist.value = along(MIST, day) * Math.min(1.7, Math.max(0.4, g.mistGain));
  g.low.value = along(LOW, day);
  g.wind.value += dt * 0.34;
  const events = ctx.uniforms.worldEvents.value;
  g.blast.step(dt);
  g.gust.value = g.blast.front;
  g.gusting.value = g.blast.value * events;
  g.open.value = Math.min(1, Math.max(0, g.openGain) + 0.6 * g.gusting.value);
  g.callAge += dt;
  g.called.value = calledAt(g.callAge) * events;
  g.alarmAge += dt;
  for (const run of g.runs) run.y += dt;
  g.fox.value = Math.max(0, g.foxGain);
  g.powers.forEach((p, i) => {
    const c = CLUSTERS[i]!;
    // They swell and sink slowly, each group for itself, and flare when light reaches them through the ground.
    const breath = g.reduced ? 1 : 0.86 + 0.14 * Math.sin(t * 0.55 + i * 2.1);
    let flare = 0;
    for (const run of g.runs) flare = Math.max(flare, run.z * runAt(run.y, Math.hypot(c.x - run.x, c.ahead - BOARD)));
    p.w = c.power * (breath + 1.7 * flare * events + 1.6 * g.called.value);
  });
  g.shade!.update();
  g.air!.update(dt);
}

// ---------------------------------------------------------------- the shaders' side

/** The way to the light. */
export const lightDir = (g: Wood): V3 => v3(vec3(sin(g.at).mul(cos(g.up)), sin(g.up), cos(g.at).mul(cos(g.up)).negate()));

/** A place of the world in metres: x to the right, y over the ground, z towards the viewer. */
export const metres = (at: V3): V3 => v3(at.sub(vec3(EYE.x, FLOOR, EYE.z)).div(SCALE));

/** A line of sight: where it ends (metres), how far that is, and which way it goes. */
export interface Seen {
  readonly at: V3;
  readonly far: F;
  readonly dir: V3;
}
export function seenAt(at: V3): Seen {
  const m = metres(at);
  const from = v3(m.sub(vec3(0, OVER, 0)));
  const far = f(length(from));
  return { at: m, far, dir: v3(from.div(far)) };
}

/** Where a place (metres: to the right, away) lies in the maps of leaves and shadows. */
const inMap = (x: F, ahead: F): V2 => v2(vec2(x.sub(LEAVES.x).div(LEAVES.span).add(0.5), ahead.sub(LEAVES.ahead).div(LEAVES.span).add(0.5)));

interface Shade {
  at(uv: V2): V4;
  update(): void;
  dispose(): void;
}
/** The trunks' shadows as a map of the wood: how dark a place is, and up to which height the shadow reaches there. */
function shadeOf(g: Wood, size: number): Shade {
  const trunks = uniformArray(SHADING.map((t) => new Vector4(t.x, t.ahead, t.half, 0)), 'vec4') as unknown as { element(i: unknown): V4 };
  const way = uniform(new Vector2());
  const steep = _u1(1);
  const picture = Fn(() => {
    const at = v2(uv().sub(0.5).mul(LEAVES.span).add(vec2(LEAVES.x, LEAVES.ahead)));
    const dark = float(0).toVar();
    const tall = float(0).toVar();
    Loop({ start: int(0), end: int(SHADING.length) }, ({ i }) => {
      const t = v4(trunks.element(i));
      const to = v2(t.xy.sub(at));
      const far = f(dot(to, way));
      const off = f(to.x.mul(way.y).sub(to.y.mul(way.x)).abs());
      const soft = f(far.max(0).mul(0.006).add(0.09));
      const d = f(smoothstep(t.z.add(soft), t.z.sub(soft), off).mul(smoothstep(-0.02, 0.06, far)));
      const reach = f(float(CROWN).sub(far.mul(steep)));
      dark.assign(max(dark, d.mul(smoothstep(-0.5, 0.5, reach))));
      tall.assign(max(tall, d.mul(reach)));
    });
    return vec4(dark, tall, 0, 1);
  })();
  const node = rtt(picture, size, size, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, depthBuffer: false, autoUpdate: false } as object) as unknown as { textureNeedsUpdate: boolean; sample(uv: unknown): { level(l: unknown): unknown }; dispose(): void };
  let [at, up] = [9, 9];
  return {
    at: (p) => v4(node.sample(p).level(float(0))),
    update() {
      // The light goes slowly: a new map when it has gone a quarter of a degree.
      if (Math.abs(g.at.value - at) < 0.25 * RAD && Math.abs(g.up.value - up) < 0.25 * RAD) return;
      [at, up] = [g.at.value, g.up.value];
      way.value.set(Math.sin(at), Math.cos(at));
      steep.value = Math.tan(up);
      node.textureNeedsUpdate = true;
    },
    dispose: () => node.dispose(),
  };
}

/** How much of the direct light falls on a place, 0..1: through the leaves, past the trunks. `off`: metres towards the light from which a trunk may throw its shadow on it, so that nothing shades itself. */
export function lightAt(g: Wood, at: V3, off: F | number = 0, mist = false): F {
  const [sx, sa] = [f(sin(g.at)), f(cos(g.at))];
  const lean = f(float(1).div(tan(g.up)));
  const ahead = f(at.z.negate());
  // The spot on the ground where this ray would end; the leaves over it are never quite still.
  const sway = f(sin(g.time.mul(0.8).add(at.x.mul(0.7))).mul(0.045).mul(g.stir).add(sin(g.time.mul(4.1).add(ahead)).mul(0.12).mul(g.gusting)));
  const spot = inMap(f(at.x.sub(sx.mul(lean).mul(at.y)).add(sway)), f(ahead.sub(sa.mul(lean).mul(at.y)).add(sway.mul(0.6))));
  const holes = v4((texture(g.leaves as unknown as Texture, spot) as unknown as { level(l: unknown): V4 }).level(float(0)));
  // In the mist one sees the large openings only; on whatever stands or lies there, every leaf round them as well.
  let leaf = f(mist ? holes.y : holes.x);
  if (!mist) {
    const q = vec3(spot.mul(LEAVES.span), 1.7);
    leaf = f(leaf.add(bakedNoise(v3(q.mul(vec3(3.1, 3.1, 1)))).mul(0.34)).add(bakedNoise(v3(q.mul(vec3(8.3, 8.3, 1)))).mul(0.3)).sub(0.03));
  }
  const shut = f(mix(0.42, 0.2, g.open));
  const through = f(smoothstep(shut, shut.add(0.3), leaf));
  const s = g.shade!.at(inMap(f(at.x.add(sx.mul(off))), f(ahead.add(sa.mul(off)))));
  const dark = f(s.x.mul(smoothstep(s.y.add(0.7), s.y.sub(0.7), at.y)));
  return f(through.mul(dark.oneMinus()).mul(g.direct));
}

/** How much light the mushrooms throw on a place (metres); with a way it faces, only what comes from that side. */
export function foxAt(g: Wood, at: V3, normal?: V3, soft: F | number = 0.2): F {
  let sum: F = float(0);
  CLUSTERS.forEach((_, i) => {
    const lamp = (g.powersNode as unknown as { element(i: number): V4 }).element(i);
    const way = v3(lamp.xyz.sub(at));
    const far2 = f(dot(way, way).add(0.012));
    let on: F = float(1);
    if (normal) {
      const wrap = f(float(0).add(soft));
      on = f(max(dot(normal, way.div(sqrt(far2))).add(wrap).div(wrap.add(1)), 0));
    }
    sum = f(sum.add(on.mul(lamp.w).div(far2.mul(9).add(1))));
  });
  return f(sum.mul(g.fox));
}

// ---- the mist

/** The table: degrees to each side, down and up; the nearest and the furthest distance (metres). */
const TABLE = { side: 60, down: -32, top: 36, near: 1.4, far: 92 } as const;

interface Air {
  /** The air before a place: shafts of light in it, glow of the mushrooms, light of the mist itself, and how much one still sees through it. */
  at(seen: Pick<Seen, 'dir' | 'far'>): V4;
  update(dt: number): void;
  dispose(): void;
}

function airOf(g: Wood, detail: 'low' | 'medium' | 'high' | 'ultra' | string): Air {
  const low = detail === 'low';
  const [cols, rows, wide, high, fine] = low ? [6, 4, 112, 56, 2] : detail === 'medium' ? [6, 4, 160, 80, 2] : [8, 4, 208, 100, 3];
  const slices = cols * rows;
  const growth = (TABLE.far / TABLE.near) ** (1 / (slices - 1));
  const [hu, hv] = [0.5 / wide, 0.5 / high];

  const picture = Fn(() => {
    const cell = v2(uv().mul(vec2(cols, rows)));
    const tile = v2(floor(cell));
    const inner = v2(fract(cell));
    const k = f(tile.y.mul(cols).add(tile.x));
    const a = f(inner.x.sub(hu).div(1 - 2 * hu).mul(2).sub(1).mul(TABLE.side * RAD));
    const e = f(mix(TABLE.down * RAD, TABLE.top * RAD, inner.y.sub(hv).div(1 - 2 * hv)));
    const dir = v3(vec3(sin(a).mul(cos(e)), sin(e), cos(a).mul(cos(e)).negate()));
    const [shaft, fox, own, thick] = [float(0).toVar(), float(0).toVar(), float(0).toVar(), float(0).toVar()];
    // Neighbours begin their steps a little apart: seen together that is a finer rule.
    const px = v2(floor(uv().mul(vec2(cols * wide, rows * high))));
    const offset = f(fract(px.x.mul(0.5).add(px.y.mul(0.25))).mul(0.75).add(0.125));
    Loop({ start: int(0), end: int(k.add(1.001)).mul(int(fine)) }, ({ i }) => {
      const n = f(float(i as unknown as number).add(offset).div(fine));
      const inside = f(smoothstep(1.0001, 0.9999, n));
      const t0 = f(mix(pow(float(growth), n.sub(1)).mul(TABLE.near), n.mul(TABLE.near), inside));
      const dt = f(mix(t0.mul(Math.log(growth) / fine), float(TABLE.near / fine), inside));
      const p = v3(dir.mul(t0).add(vec3(0, OVER, 0)));
      const y = f(p.y.max(0));
      // Mist fills the wood evenly, thinner towards the crowns; low over the moss it lies in drifts that the air carries.
      const n1 = f(bakedNoise(v3(vec3(p.x.sub(g.wind).div(3.4), p.y.div(2.6).sub(g.time.mul(0.02)), p.z.sub(g.wind.mul(0.4)).div(3.4)))));
      const n2 = f(bakedNoise(v3(vec3(p.x.sub(g.wind.mul(1.6)).div(1.25), p.y.div(0.7), p.z.div(1.25)))));
      const drift = f(n1.mul(1.3).add(n2.mul(0.5)).add(0.45).max(0));
      const dens = f(g.mist.mul(f(n1.mul(0.75).add(0.95).max(0.1)).mul(exp(y.div(-17))).add(drift.mul(g.low).mul(exp(y.div(-0.5))).mul(1.7))));
      const take = f(dens.mul(dt));
      const left = f(exp(thick.negate()).mul(take.negate().exp().oneMinus()));
      // The glade and what lies far behind are open to the sky; between the near trunks it is dim.
      const round = v2(vec2(p.x.sub(ROUND.x), p.z.add(ROUND.ahead)));
      const glade = f(exp(dot(round, round).div(-34)));
      const bright = f(glade.mul(0.5).add(smoothstep(11, 44, t0).mul(0.72)).add(0.3).add(y.mul(0.022)));
      shaft.addAssign(left.mul(lightAt(g, p, 0, true)));
      fox.addAssign(left.mul(foxAt(g, p)));
      own.addAssign(left.mul(bright));
      thick.addAssign(take);
    });
    return vec4(shaft, fox, own, exp(thick.negate()));
  })();
  const node = rtt(picture, cols * wide, rows * high, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false, autoUpdate: false } as object) as unknown as { textureNeedsUpdate: boolean; sample(uv: unknown): { level(l: unknown): unknown }; dispose(): void };
  let since = 1;
  return {
    at({ dir, far }) {
      const a = f(atan(dir.x, dir.z.negate()).div(2 * TABLE.side * RAD).add(0.5).clamp(0, 1));
      const e = f(asin(dir.y.clamp(-1, 1)).sub(TABLE.down * RAD).div((TABLE.top - TABLE.down) * RAD).clamp(0, 1));
      const inner = v2(vec2(a.mul(1 - 2 * hu).add(hu), e.mul(1 - 2 * hv).add(hv)));
      const s = f(log2(far.max(0.01).div(TABLE.near)).div(Math.log2(growth)).clamp(0, slices - 1.001));
      const k = f(floor(s));
      const from = (n: F): V4 => {
        const row = f(floor(n.add(0.5).div(cols)));
        return v4(node.sample(vec2(n.sub(row.mul(cols)), row).add(inner).div(vec2(cols, rows))).level(float(0)));
      };
      const there = v4(mix(from(k), from(f(k.add(1))), s.sub(k)));
      return v4(mix(vec4(0, 0, 0, 1), there, far.div(TABLE.near).clamp(0, 1)));
    },
    update(dt) {
      // Mist is slow: thirty times a second is enough.
      since += dt;
      if (since < 0.03) return;
      since = 0;
      node.textureNeedsUpdate = true;
    },
    dispose: () => node.dispose(),
  };
}

/** How bright the mist is where it closes. */
export const FAR_MIST = 1.05;
/** The colour the mist has in a direction: bright towards the light. */
export function mistColour(g: Wood, dir: V3): V3 {
  const c = g.light.color;
  const into = f(dot(dir, lightDir(g)).max(0));
  const share = f(into.pow(3.2).mul(1.25).clamp(0, 1).mul(2));
  return v3(mix(mix(c.mist, c.between, share.min(1)), c.halo, share.sub(1).max(0)));
}

/** 1 at the sides, `least` straight ahead, where the board stands: behind it nothing may be bright. */
export const calm = (dir: V3, least = 0.5, from = 8, to = 19): F => f(mix(float(least), 1, smoothstep(from * RAD, to * RAD, abs(atan(dir.x, dir.z.negate())))));

/** The air before a place: mist that takes its colour, the shafts of light in it, the glow of the mushrooms. */
export function inMist(g: Wood, color: V3, p: Seen, air: V4 = g.air!.at(p)): V3 {
  const c = g.light.color;
  const into = f(dot(p.dir, lightDir(g)).max(0));
  const phase = f(into.pow(4).mul(2.6).add(0.5));
  const veil = v3(mistColour(g, p.dir).mul(air.z).add(c.beam.mul(air.x.mul(phase).mul(g.shafts))).add(c.fox.mul(air.y.mul(0.36))));
  return v3(color.mul(air.w).add(veil));
}

/** What the animals leave of the light on the ground round them: near them it is dim, and their shadow lies away from the light (0..1 each). */
export function pastBodies(g: Wood, at: V3): { readonly near: F; readonly direct: F } {
  let near: F = float(1);
  let direct: F = float(1);
  const lean = f(float(1).div(tan(g.up)));
  for (let i = 0; i < g.bodies.length; i++) {
    const b = v4((g.bodiesNode as unknown as { element(i: number): V4 }).element(i));
    const size = f(b.w.max(0.001));
    const there = f(smoothstep(0, 0.2, b.w));
    const oval = (x: F, zz: F, wide: number, long: number): F => {
      const along = f(x.mul(sin(b.z)).add(zz.mul(cos(b.z))));
      const across = f(x.mul(cos(b.z)).sub(zz.mul(sin(b.z))));
      return f(exp(along.div(size.mul(long)).pow(2).add(across.div(size.mul(wide)).pow(2)).negate()));
    };
    const [x, zz] = [f(at.x.sub(b.x)), f(at.z.sub(b.y))];
    near = f(near.mul(oval(x, zz, 0.46, 0.95).mul(there).mul(0.6).oneMinus()));
    // Its body stands a metre over the ground: its shadow has gone so far on.
    const gone = f(lean.mul(size).mul(0.95));
    direct = f(direct.mul(oval(f(x.add(sin(g.at).mul(gone))), f(zz.sub(cos(g.at).mul(gone))), 0.42, 0.9).mul(there).mul(0.92).oneMinus()));
  }
  return { near, direct };
}

export interface Surface {
  readonly albedo: V3;
  readonly normal: V3;
  /** Its place in the world. */
  readonly at: V3;
  /** How far light reaches round it, 0..1. */
  readonly soft?: F | number;
  /** Share of the sky that is over it. */
  readonly open?: F | number;
  /** How much of the light that falls on its back comes through, 0..1: leaves. */
  readonly thin?: F | number;
  /** Metres towards the light from which a trunk may shade it. */
  readonly off?: F | number;
  /** What else is left of the direct light, 0..1. */
  readonly direct?: F;
  /** Light of its own, before the mist. */
  readonly glow?: V3;
  /** Times the light of the mushrooms. */
  readonly fox?: F | number;
  /** Metres from which on it passes into the mist, and at which nothing else is left. */
  readonly lost?: readonly [from: number, to: number];
}

/** What falls on a surface in the wood, and the mist before it. */
export function woodLit(g: Wood, s: Surface): V3 {
  const c = g.light.color;
  const seen = seenAt(s.at);
  const to = lightDir(g);
  const wrap = f(float(0).add(s.soft ?? 0));
  const face = f(dot(s.normal, to));
  const direct = f(lightAt(g, seen.at, s.off ?? 0).mul(s.direct ?? 1));
  const on = f(max(face.add(wrap).div(wrap.add(1)), 0));
  const lamp = v3(mix(c.moon, c.sun, g.sunny));
  let light = v3(lamp.mul(direct.mul(on)));
  // From above comes the light of the sky between the leaves, from below that of the moss; from the glade's side it is brighter.
  const side = f(dot(s.normal, normalize(vec3(to.x, 0.25, to.z))).mul(0.5).add(0.5));
  const open = f(float(0).add(s.open ?? 1));
  light = v3(light.add(mix(c.moss, c.sky, s.normal.y.mul(0.5).add(0.5)).mul(side.mul(0.75).add(0.5)).mul(open)));
  let out = v3(s.albedo.mul(light));
  // The mushrooms' light is weak, and in weak light colours fade: moss under it is not greener than by day.
  const pale = v3(mix(s.albedo, vec3(dot(s.albedo, vec3(0.3, 0.6, 0.1))), 0.5));
  out = v3(out.add(pale.mul(c.fox).mul(foxAt(g, seen.at, s.normal, 0.25).mul(float(0).add(s.fox ?? 1)))));
  if (s.thin !== undefined) {
    // Light that comes through a leaf is greener and stronger than what it throws back.
    const back = f(max(face.negate().add(0.15).div(1.15), 0).mul(direct).mul(float(0).add(s.thin)));
    out = v3(out.add(s.albedo.mul(sqrt(s.albedo.max(0.0001))).mul(lamp).mul(back.mul(2.6))));
  }
  if (s.glow) out = v3(out.add(s.glow));
  // Far off nothing is left but mist: the ground ends where one no longer sees it.
  out = v3(mix(out, mistColour(g, seen.dir).mul(FAR_MIST), smoothstep(...(s.lost ?? [46, 86]), seen.far)));
  return inMist(g, out, seen);
}

/** How a plant leans in the wind at a place (metres; to the right, towards the viewer), for a metre of its height. */
export function leaning(g: Wood, at: V3): V2 {
  const slow = f(sin(g.time.mul(0.9).add(at.x.mul(1.1)).add(at.z.mul(0.7))).mul(0.035).add(sin(g.time.mul(2.3).add(at.x.mul(2.9)).sub(at.z.mul(1.7))).mul(0.014)).mul(g.stir));
  // A gust runs out from the board: first it pushes, then the ferns swing after it.
  const from = v2(vec2(at.x, at.z.add(BOARD)));
  const away = f(length(from).max(0.3));
  const behind = f(g.gust.sub(away));
  const push = f(smoothstep(-0.3, 0.8, behind).mul(g.gusting));
  const swing = f(sin(g.time.mul(7.3).add(at.x.mul(3.1)).add(at.z)).mul(0.35).add(0.75));
  return v2(from.div(away).mul(push.mul(swing).mul(0.42)).add(vec2(slow, slow.mul(0.4))));
}
