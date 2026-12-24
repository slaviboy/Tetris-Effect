/**
 * How a monarch of the grove moves (pure TypeScript, unit-tested).
 *
 * Each insect has a home on a trunk, a bough or the ground that never changes. Everything it does
 * is a displacement from there that grows from nothing and shrinks back to nothing: its own rounds
 * by day, the lift when the sun first touches it, the circle it flies when a clear passes, the
 * river after a QUAD. The sum of such displacements is one continuous path, so there is no take-off
 * to pop and no landing to snap, whatever happens at once.
 *
 * The same lines run twice: on plain numbers in the tests (`Num`) and on shader nodes in the swarm
 * (three's nodes have these very methods). What the tests check is what the shader draws.
 */

/** A number of this file's arithmetic: `Num` in the tests, a float node in the shader. */
export interface Val {
  add(v: Val | number): Val;
  sub(v: Val | number): Val;
  mul(v: Val | number): Val;
  div(v: Val | number): Val;
  negate(): Val;
  oneMinus(): Val;
  sin(): Val;
  cos(): Val;
  abs(): Val;
  floor(): Val;
  fract(): Val;
  sqrt(): Val;
  log(): Val;
  min(v: Val | number): Val;
  max(v: Val | number): Val;
  clamp(lo: number, hi: number): Val;
  /** 1 from `edge` on, 0 below it. */
  step(edge: Val | number): Val;
  smoothstep(lo: Val | number, hi: Val | number): Val;
  /** `this` is the share: 0 gives `a`, 1 gives `b`. */
  mix(a: Val | number, b: Val | number): Val;
}

const raw = (v: Val | number): number => (typeof v === 'number' ? v : (v as Num).v);

/** A plain number with the shader's methods. */
export class Num implements Val {
  readonly v: number;
  constructor(v: number) {
    this.v = v;
  }
  add(o: Val | number): Num {
    return new Num(this.v + raw(o));
  }
  sub(o: Val | number): Num {
    return new Num(this.v - raw(o));
  }
  mul(o: Val | number): Num {
    return new Num(this.v * raw(o));
  }
  div(o: Val | number): Num {
    return new Num(this.v / raw(o));
  }
  negate(): Num {
    return new Num(-this.v);
  }
  oneMinus(): Num {
    return new Num(1 - this.v);
  }
  sin(): Num {
    return new Num(Math.sin(this.v));
  }
  cos(): Num {
    return new Num(Math.cos(this.v));
  }
  abs(): Num {
    return new Num(Math.abs(this.v));
  }
  floor(): Num {
    return new Num(Math.floor(this.v));
  }
  fract(): Num {
    return new Num(this.v - Math.floor(this.v));
  }
  sqrt(): Num {
    return new Num(Math.sqrt(this.v));
  }
  log(): Num {
    return new Num(Math.log(this.v));
  }
  min(o: Val | number): Num {
    return new Num(Math.min(this.v, raw(o)));
  }
  max(o: Val | number): Num {
    return new Num(Math.max(this.v, raw(o)));
  }
  clamp(lo: number, hi: number): Num {
    return new Num(Math.min(hi, Math.max(lo, this.v)));
  }
  step(edge: Val | number): Num {
    return new Num(this.v >= raw(edge) ? 1 : 0);
  }
  smoothstep(lo: Val | number, hi: Val | number): Num {
    const a = raw(lo);
    const t = Math.min(1, Math.max(0, (this.v - a) / (raw(hi) - a)));
    return new Num(t * t * (3 - 2 * t));
  }
  mix(a: Val | number, b: Val | number): Num {
    return new Num(raw(a) * (1 - this.v) + raw(b) * this.v);
  }
}

export interface Vec {
  readonly x: Val;
  readonly y: Val;
  readonly z: Val;
}

export const TAU = Math.PI * 2;

const plus = (a: Vec, b: Vec): Vec => ({ x: a.x.add(b.x), y: a.y.add(b.y), z: a.z.add(b.z) });
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x.sub(b.x), y: a.y.sub(b.y), z: a.z.sub(b.z) });
const times = (a: Vec, k: Val | number): Vec => ({ x: a.x.mul(k), y: a.y.mul(k), z: a.z.mul(k) });
const between = (a: Vec, b: Vec, t: Val): Vec => ({ x: t.mix(a.x, b.x), y: t.mix(a.y, b.y), z: t.mix(a.z, b.z) });
const inner = (a: Vec, b: Vec): Val => a.x.mul(b.x).add(a.y.mul(b.y)).add(a.z.mul(b.z));
const across = (a: Vec, b: Vec): Vec => ({ x: a.y.mul(b.z).sub(a.z.mul(b.y)), y: a.z.mul(b.x).sub(a.x.mul(b.z)), z: a.x.mul(b.y).sub(a.y.mul(b.x)) });
/** Unit length, and the zero vector to zero rather than to nonsense. */
const unit = (a: Vec): Vec => {
  const k = inner(a, a).add(1e-9).sqrt();
  return { x: a.x.div(k), y: a.y.div(k), z: a.z.div(k) };
};

/** The habits of the swarm: what the manifest sets (constants of the shader, seconds and world units). */
export interface Habits {
  /** Seconds between two opening waves (four bars of the grove's own music), and the distance between their crests along trunk and bough. */
  readonly breathPeriod: number;
  readonly breathLength: number;
  /** Wingbeats a second. */
  readonly flap: number;
  /** Seconds from one round of an insect to its next (each its own, up to a quarter more or less). */
  readonly outing: number;
  /** Seconds the sun takes to come down a tree, the share it lifts off as it goes, and for how long. */
  readonly wakeSeconds: number;
  readonly wakeShare: number;
  readonly wakeFlight: number;
  /** Rounds flown by those a clear lifts. */
  readonly clearRounds: number;
  /** How far around a landing the cluster shivers, and the share that lets go. */
  readonly lockReach: number;
  readonly lockShare: number;
  /** Seconds of one lap of the QUAD's river, seconds from its first insect to its last at any place, its half-width. */
  readonly riverLap: number;
  readonly riverSpread: number;
  readonly riverWidth: number;
  /** Seconds of one lap of the day's slow streams, the share of the flying in them, their half-width. */
  readonly streamLap: number;
  readonly streamShare: number;
  readonly streamWidth: number;
  /** How far the shared air carries a flying insect, and the size of its eddies. */
  readonly airReach: number;
  readonly airScale: number;
  /** How far a bough's tip rides up and down in the night wind. */
  readonly sway: number;
}

export const HABITS: Habits = {
  breathPeriod: 7.83,
  breathLength: 24,
  flap: 7,
  outing: 20,
  wakeSeconds: 12,
  wakeShare: 0.42,
  wakeFlight: 8,
  clearRounds: 1,
  lockReach: 7,
  lockShare: 0.16,
  riverLap: 8,
  riverSpread: 3.4,
  riverWidth: 3.6,
  streamLap: 46,
  streamShare: 0.2,
  streamWidth: 4,
  airReach: 1.7,
  airScale: 15,
  sway: 0.1,
};

/** One insect: what is stored of it, and what its tree is doing. */
export interface Insect {
  readonly home: Vec;
  /** Wingspan. */
  readonly size: Val;
  /** The way its back faces (radians about the vertical, 0 = +x); on the ground, its head. */
  readonly out: Val;
  /** How far the folded wings lean over, shingled on their neighbours (radians). */
  readonly lean: Val;
  /** 0 hangs on a tree with the head up, 1 sits on the ground. */
  readonly lie: Val;
  /** How much its rounds rise (times their radius). */
  readonly climb: Val;
  /** Two random numbers, its own. */
  readonly a: Val;
  readonly b: Val;
  /** 0 where the sun first touches its tree .. 1 at the foot. */
  readonly wake: Val;
  /** Radius of its rounds. */
  readonly radius: Val;
  /** Distance from the tree's foot up the trunk and out along the bough: the road of the waves. */
  readonly reach: Val;
  /** 0 on the trunk .. 1 at a bough's tip. */
  readonly tip: Val;
  /** Its tree: how far the sun has come down it, the share in flight, seconds since it began to wake. */
  readonly front: Val;
  readonly active: Val;
  readonly lift: Val;
  /** Where it joins the river and the stream (0..1 along them), and whether it does (0 for the far trees). */
  readonly join: Val;
  readonly joinStream: Val;
  readonly roams: Val;
  /** How much further from the eye than the path itself it follows them: those that live far off stay further off. */
  readonly deep: Val;
  /** How open its place is to the light. */
  readonly shade: Val;
  /** Seconds a clear's front takes to reach it. */
  readonly arrive: Val;
}

/** A clear passing through: when it left the board, the share it lifts, how far it opens the wings, how long they stay up. */
export interface Passing {
  readonly start: Val;
  readonly share: Val;
  readonly open: Val;
  readonly long: Val;
}

/** A landing: where the cluster that felt it is, and when. */
export interface Shiver {
  readonly at: Vec;
  readonly start: Val;
}

/** A river: when it began and the share of the near and middle trees' insects in it (half of them at most). */
export interface Flood {
  readonly start: Val;
  readonly share: Val;
}

/** What is true of the whole grove at this moment. */
export interface Grove {
  /** Seconds. */
  readonly time: Val;
  /** Breaths drawn so far, whole ones and the part of this one: it keeps to the music (see `Director`). */
  readonly turn: Val;
  /** Strength of the opening waves, how far the sunlit ones bask, strength of the shared air (1 = as set). */
  readonly breath: Val;
  readonly bask: Val;
  readonly wind: Val;
  /** 1, or less under reduced motion: how far and how fast anything goes. */
  readonly calm: Val;
  readonly clears: readonly Passing[];
  readonly locks: readonly Shiver[];
  readonly rivers: readonly [Flood, Flood];
  /** The shared air at a place and time (`currents`). */
  readonly air: (at: Vec, time: Val) => Vec;
}

/** Up over `up` seconds, there, and gone at `long`, over the last `down` of it. */
export const outing = (t: Val, up: number, long: Val | number, down: number): Val =>
  t.smoothstep(0, up).mul(typeof long === 'number' ? t.smoothstep(long - down, long).oneMinus() : t.smoothstep(long.sub(down), long).oneMinus());

/** Either or both, never more than 1. */
const union = (a: Val, b: Val): Val => a.oneMinus().mul(b.oneMinus()).oneMinus();

/** 1 for the `share` of the insects whose lot, drawn with these multipliers, falls below it. */
const chosen = (i: Insect, p: number, q: number, salt: number, share: Val | number): Val => i.a.mul(p).add(i.b.mul(q)).add(salt).fract().step(share).oneMinus();

/** How brightly the sun is on it: the light comes down the tree with a soft edge. */
export const sunOn = (i: Insect): Val => i.front.sub(i.wake.mul(1.02)).smoothstep(0, 0.2);

/** Seconds since the sun touched this insect (negative before; each notices a little later than the next). */
export const sinceTouched = (i: Insect, h: Habits): Val => i.lift.sub(i.wake.mul(h.wakeSeconds)).sub(i.b.mul(1.4)).sub(1.1);

/** Seconds since a clear's front reached it. */
export const sincePassed = (i: Insect, c: Passing, t: Val): Val => t.sub(c.start).sub(i.arrive).sub(i.b.mul(0.35));

/** How much of a landing reaches it: 1 at its cluster, 0 at `reach`. */
export function felt(i: Insect, s: Shiver, reach: number): Val {
  const d = minus(i.home, s.at);
  return inner(d, d).div(reach * reach).smoothstep(0.04, 1).oneMinus();
}

// --- Closed paths ----------------------------------------------------------------------------

/** A closed path through the air as a few sines: smooth everywhere, and cheap to follow in a shader. */
export interface Loop {
  /** Mean, then the cosine and sine of each turn. */
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly z: readonly number[];
}

type Point = readonly [number, number, number];

/** The path through `points` and back to the first, at an even speed, or at the relative speed `pace` gives. */
export function closedLoop(points: readonly Point[], turns = 5, pace: (p: Point) => number = () => 1): Loop {
  const n = points.length;
  const fine: [number, number, number][] = [];
  const per = 32;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [points[(i + n - 1) % n]!, points[i]!, points[(i + 1) % n]!, points[(i + 2) % n]!];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const at = (c: 0 | 1 | 2): number => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t);
      fine.push([at(0), at(1), at(2)]);
    }
  }
  const m = fine.length;
  const far = [0];
  for (let i = 1; i <= m; i++) {
    const a = fine[i - 1]!;
    const b = fine[i % m]!;
    far.push(far[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / pace(a));
  }
  const whole = far[m]!;
  const samples = 256;
  const even: [number, number, number][] = [];
  for (let s = 0, i = 0; s < samples; s++) {
    const want = (whole * s) / samples;
    while (far[i + 1]! < want) i++;
    const t = (want - far[i]!) / Math.max(1e-9, far[i + 1]! - far[i]!);
    const a = fine[i]!;
    const b = fine[(i + 1) % m]!;
    even.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  const sines = (c: 0 | 1 | 2): number[] => {
    const out = [even.reduce((sum, p) => sum + p[c], 0) / samples];
    for (let k = 1; k <= turns; k++) {
      let cs = 0;
      let sn = 0;
      for (let s = 0; s < samples; s++) {
        cs += even[s]![c] * Math.cos((TAU * k * s) / samples);
        sn += even[s]![c] * Math.sin((TAU * k * s) / samples);
      }
      out.push((2 * cs) / samples, (2 * sn) / samples);
    }
    return out;
  };
  return { x: sines(0), y: sines(1), z: sines(2) };
}

/** The place `s` of the way along (any number: whole turns are the same place). */
export function along(loop: Loop, s: Val): Vec {
  const sum = [s.mul(0).add(loop.x[0]!), s.mul(0).add(loop.y[0]!), s.mul(0).add(loop.z[0]!)] as [Val, Val, Val];
  for (let k = 1; k * 2 < loop.x.length; k++) {
    const turn = s.mul(TAU * k);
    const cs = turn.cos();
    const sn = turn.sin();
    [loop.x, loop.y, loop.z].forEach((c, axis) => {
      sum[axis] = sum[axis]!.add(cs.mul(c[k * 2 - 1]!)).add(sn.mul(c[k * 2]!));
    });
  }
  return { x: sum[0], y: sum[1], z: sum[2] };
}

/** The eye of the game: the calm cone is measured from here. */
export const EYE = { x: 0, y: 1.3, z: 31 } as const;

/** The forest floor. */
export const GROUND = -12.5;

/** A place `azimuth` degrees to the right of the board's axis, `distance` from the eye over the ground, at height `y`. */
const seen = (azimuth: number, distance: number, y: number): Point => [distance * Math.sin((azimuth * Math.PI) / 180), y, EYE.z - distance * Math.cos((azimuth * Math.PI) / 180)];

/**
 * The QUAD's river on the right of the board (mirrored on the left): out of the depth low over the
 * ground, past the board outside the calm cone, around the camera, and high over the crowns back
 * into the depth. It is quick where it is far and slow where it is close, as the eye wants it.
 */
export const RIVER = closedLoop(
  [
    seen(17, 150, -7),
    seen(18, 115, -8),
    seen(19.5, 85, -8.5),
    seen(22, 60, -8.5),
    seen(25.5, 42, -8),
    seen(30.5, 30, -6.8),
    seen(39, 21.5, -4),
    seen(55, 16.5, 1.5),
    seen(74, 17, 10),
    seen(66, 26, 19),
    seen(48, 45, 24),
    seen(36, 75, 22),
    seen(26, 108, 15),
    seen(19.5, 138, 4),
  ],
  6,
  ([x, y, z]) => Math.min(2.4, Math.max(0.4, Math.pow(Math.hypot(x - EYE.x, y - EYE.y, z - EYE.z) / 50, 0.7))),
);

/** The part of the river that comes towards the eye: insects join it there, and nowhere else. */
export const RIVER_COMES = 0.55;

/** The day's slow stream on the right (mirrored on the left): low between the trunks, up the near boughs and back. */
export const STREAM = closedLoop([
  [31, -6, -32],
  [24, -5, -10],
  [20.5, -2, 3],
  [24, 5, 7],
  [34, 10, -6],
  [45, 10, -28],
  [57, 5, -52],
  [60, -2, -76],
  [48, -7, -84],
  [38, -8, -60],
]);

/** Where along a path (on the right-hand side, its first `until`) the point nearest to `(x, y, z)` lies. */
export function nearestOn(loop: Loop, x: number, y: number, z: number, until = 1): number {
  let best = 0;
  let least = Infinity;
  for (let k = 0; k < 256 * until; k++) {
    const p = along(loop, new Num(k / 256));
    const d = (raw(p.x) - x) ** 2 + (raw(p.y) - y) ** 2 * 0.4 + (raw(p.z) - z) ** 2;
    if (d < least) {
      least = d;
      best = k / 256;
    }
  }
  return best;
}

// --- The path --------------------------------------------------------------------------------

/** Tangents of the half-angles kept clear of everything that flies: near the board, and further off. */
export const CLEAR_NEAR = 0.335;
export const CLEAR_FAR = 0.275;

/**
 * Half-width of the space around the view axis that no flying insect enters, at depth `z`: wide
 * where it would cross the blocks' surroundings, narrower with distance, and gone where the
 * butterflies are specks in the haze (those may pass behind the board).
 */
export function clearOf(z: Val): Val {
  const ahead = z.negate().add(EYE.z).max(0);
  const slope = ahead.smoothstep(60, 125).mix(CLEAR_NEAR, CLEAR_FAR);
  return ahead.mul(slope).mul(ahead.smoothstep(165, 215).oneMinus());
}

/** Where an insect is, and how much it flies (0 at rest .. 1). */
export interface Placed {
  readonly at: Vec;
  readonly aloft: Val;
}

/** +1 or -1: which way round it flies. */
const spin = (i: Insect): Val => i.a.mul(53.1).fract().step(0.5).mul(2).sub(1);

/**
 * A round: out from home along the bark's own tangent, about a centre in front of it, and back
 * through home after every whole turn. It never enters the trunk, and at a whole turn it is nothing.
 */
export function round(i: Insect, turn: Val): Vec {
  const away = turn.cos().oneMinus();
  const beside = turn.sin().mul(spin(i));
  // The centre lies a little to one side, so that neighbours do not fly in step.
  const face = i.out.add(i.b.sub(0.5).mul(0.7));
  const c = face.cos();
  const s = face.sin();
  const wide = i.radius.mul(turn.mul(0.5).add(i.a.mul(TAU)).sin().mul(0.22).add(1));
  return {
    x: away.mul(c).sub(beside.mul(s)).mul(wide),
    y: away.mul(i.climb).add(turn.mul(2).sin().mul(0.1)).mul(wide),
    z: away.mul(s).add(beside.mul(c)).mul(wide),
  };
}

/** The river or the stream at `s`, on the insect's own side and at its own place across the flow. */
function inFlow(i: Insect, loop: Loop, s: Val, wide: number): Vec {
  const p = along(loop, s);
  // Its place across the flow turns slowly as it goes: the river is braided, not a pipe.
  const turn = i.a.mul(TAU).add(s.mul(TAU * 0.8));
  const r = i.b.mul(7.77).fract().sqrt().mul(wide);
  const side = i.home.x.step(0).mul(2).sub(1);
  const from: Vec = { x: p.x.add(turn.cos().mul(r)).mul(side).sub(EYE.x), y: p.y.add(turn.sin().mul(r).mul(0.62)).sub(EYE.y), z: p.z.add(i.b.mul(3.3).fract().sub(0.5).mul(wide * 1.6)).sub(EYE.z) };
  // Further out along its own line of sight: in the picture the path is the same.
  const far = i.deep.div(inner(from, from).add(1).sqrt()).add(1);
  return { x: from.x.mul(far).add(EYE.x), y: from.y.mul(far).add(EYE.y), z: from.z.mul(far).add(EYE.z) };
}

/** Beats and glides: 1 while it beats its wings, 0 while it glides, a second or so of each. */
export const beating = (i: Insect, t: Val): Val => t.mul(TAU).div(i.b.mul(1.3).add(1.7)).add(i.a.mul(19)).sin().smoothstep(-0.45, 0.2);

/** The wingbeat's phase (radians) at time `t`. */
export const beat = (i: Insect, h: Habits, t: Val): Val => t.mul(i.a.mul(0.45).add(0.8)).mul(h.flap * TAU).add(i.b.mul(TAU));

/** One flight in progress: how far it has the insect (0..1), how far round it is, how wide it goes. */
interface Flight {
  readonly weight: Val;
  readonly turn: Val;
  readonly wide: number;
}

/**
 * Its way `ahead` seconds from now, before the air has its say: home, and what its flights add to it.
 */
function route(i: Insect, g: Grove, h: Habits, ahead: number): Placed {
  const t = g.time.add(ahead);

  // Its own rounds: every cycle it draws again whether it goes; two turns out, one at rest.
  const cycle = t.div(i.b.mul(5.3).fract().mul(0.45).add(0.8).mul(h.outing)).add(i.b);
  const part = cycle.fract();
  const lot = i.a.mul(17.31).add(cycle.floor().mul(0.618034)).fract();
  const own = i.active.mul(1.12).sub(lot).smoothstep(0, 0.12).mul(outing(part, 0.09, 2 / 3, 0.17));
  const free = times(round(i, part.mul(3 * TAU)), own);

  // What happens to it. The sun has touched it: a share of the tree lifts, circles twice and settles.
  const woke = sinceTouched(i, h).add(ahead);
  const flights: Flight[] = [{ weight: outing(woke, 1, h.wakeFlight, 3).mul(chosen(i, 23.7, 61.1, 0.2, h.wakeShare)), turn: woke.div(h.wakeFlight).clamp(0, 1).mul(2 * TAU), wide: 1.1 }];
  // A clear passed: a share lifts off, flies its round and comes back to the same place.
  g.clears.forEach((c, k) => {
    const since = sincePassed(i, c, t);
    flights.push({ weight: outing(since, 0.7, c.long, 2).mul(chosen(i, 71.7, 39.3, k * 0.27, c.share)), turn: since.div(c.long).clamp(0, 1).mul(h.clearRounds * TAU), wide: 0.75 });
  });
  // A landing close by: a few let go and settle again.
  g.locks.forEach((s, k) => {
    const since = t.sub(s.start).sub(i.b.mul(0.5));
    flights.push({ weight: outing(since, 0.4, 2.8, 1.5).mul(felt(i, s, h.lockReach)).mul(chosen(i, 37.9, 83.3, k * 0.31, h.lockShare)), turn: since.div(2.8).clamp(0, 1).mul(TAU), wide: 0.34 });
  });
  // Two at once are rare; then it flies between the two, and neither beginning nor end can jump.
  const none = i.a.mul(0);
  let sum = none.add(1e-5);
  let turn = none;
  let wide = none;
  let still = none.add(1);
  for (const f of flights) {
    sum = sum.add(f.weight);
    turn = turn.add(f.weight.mul(f.turn));
    wide = wide.add(f.weight.mul(f.wide));
    still = still.mul(f.weight.oneMinus());
  }
  const called = times(round(i, turn.div(sum)), still.oneMinus().mul(wide.div(sum)));
  still = still.mul(own.oneMinus());

  // The bough it hangs on rides in the wind.
  const swing = t.mul(0.61).add(i.reach.mul(0.13)).add(i.home.x.mul(0.21)).sin().add(t.mul(0.37).add(i.home.z.mul(0.17)).sin().mul(0.7));
  const move = plus(free, called);
  let at: Vec = plus(i.home, { x: move.x, y: move.y.add(swing.mul(i.tip.mul(i.tip)).mul(h.sway)), z: move.z });

  // The slow streams of the day.
  const lap = t.div(h.streamLap).add(i.a.mul(3.1));
  const inStream = lap.fract();
  const drawn = i.b.mul(13.7).add(lap.floor().mul(0.618034)).fract();
  const drift = i.active.mul(h.streamShare).mul(i.roams).mul(1.12).sub(drawn).smoothstep(0, 0.03).mul(outing(inStream, 0.05, 1, 0.07));
  at = between(at, inFlow(i, STREAM, inStream.add(i.joinStream), h.streamWidth), drift);
  still = still.mul(drift.oneMinus());

  // The QUAD's river. It comes out of the depth and takes them along as its head goes by, so they
  // all travel together: thin at the head and the tail, thick between. Two rivers may run at once:
  // each insect belongs to one of them.
  const second = i.b.mul(91.3).fract().step(0.5);
  const late = i.b.mul(29.1).fract().add(i.a.mul(13.3).fract()).mul(0.5 * h.riverSpread);
  const since = t.sub(second.mix(g.rivers[0].start, g.rivers[1].start)).sub(i.join.mul(h.riverLap)).sub(late);
  const boards = chosen(i, 47.1, 11.9, 0.5, second.mix(g.rivers[0].share, g.rivers[1].share).mul(i.roams).mul(2));
  const carried = outing(since, 1.6, h.riverLap, 2.4).mul(boards);
  at = between(at, inFlow(i, RIVER, since.div(h.riverLap).clamp(0, 1).add(i.join), h.riverWidth), carried);
  still = still.mul(carried.oneMinus());
  return { at, aloft: still.oneMinus() };
}

/** The air about it: the shared currents, its own flutter, and the height it wins beating and loses gliding. */
function carriedBy(i: Insect, g: Grove, h: Habits, p: Placed): Vec {
  const t = g.time;
  const air = times(g.air(times(p.at, 1 / h.airScale), t.mul(0.3)), g.wind.mul(h.airReach));
  const shake = t.mul(i.a.mul(3).add(5.2)).add(i.b.mul(TAU));
  const bob = t.mul(TAU).div(i.b.mul(1.3).add(1.7)).add(i.a.mul(19)).sub(1.1).sin();
  const own: Vec = { x: shake.sin().mul(0.13), y: bob.mul(0.34).add(shake.mul(1.37).sin().mul(0.1)), z: shake.mul(0.83).cos().mul(0.13) };
  return times(plus({ x: air.x, y: air.y.mul(0.8), z: air.z }, times(own, i.size)), p.aloft.mul(g.calm));
}

/** `v` where it is well above `least`, and never below it: a soft corner about `round` wide. */
const atLeast = (v: Val, least: Val | number, round: number): Val => {
  const over = v.sub(least);
  return over.add(over.mul(over).add(round * round).sqrt()).mul(0.5).add(least);
};

/** Nothing that flies comes before the board or into the ground: the way out is sideways or up, and always soft. */
function keptClear(i: Insect, p: Placed): Placed {
  const side = i.home.x.step(0).mul(2).sub(1);
  const x = atLeast(p.at.x.mul(side), clearOf(p.at.z), 1.6).mul(side);
  const y = atLeast(p.at.y, GROUND + 0.4, 1);
  return { at: { x: p.aloft.mix(p.at.x, x), y: p.aloft.mix(p.at.y, y), z: p.at.z }, aloft: p.aloft };
}

/** Where the insect is now. */
export function place(i: Insect, g: Grove, h: Habits): Placed {
  const p = route(i, g, h, 0);
  return keptClear(i, { at: plus(p.at, carriedBy(i, g, h, p)), aloft: p.aloft });
}

// --- The body and the wings -------------------------------------------------------------------

/** How the insect is turned: three axes of its own, and where it is. */
export interface Pose extends Placed {
  readonly head: Vec;
  readonly back: Vec;
  readonly right: Vec;
}

/** Seconds between the two moments the heading is read from. */
const AHEAD = 0.07;

/** Its place and attitude now, with its wings `open` (0 folded .. 1 spread) if it is at rest. */
export function pose(i: Insect, g: Grove, h: Habits, open: Val): Pose {
  const way0 = route(i, g, h, 0);
  const speed = times(minus(route(i, g, h, AHEAD).at, way0.at), 1 / AHEAD);
  const now = keptClear(i, { at: plus(way0.at, carriedBy(i, g, h, way0)), aloft: way0.aloft });

  // A resting insect clings with its head up and its belly to the bark: that is a flight straight at
  // the trunk, pitched up by a right angle. On the ground it simply stands. So between rest and
  // flight there are only the way it faces and its pitch to blend, and those never fall together.
  const none = i.a.mul(0);
  const o: Vec = { x: i.out.cos(), y: none, z: i.out.sin() };
  const beside: Vec = { x: o.z.negate(), y: none, z: o.x };
  const up: Vec = { x: none, y: none.add(1), z: none };
  const pace2 = inner(speed, speed);
  const swift = pace2.add(2).sqrt();
  const way: Vec = { x: speed.x.div(swift), y: none, z: speed.z.div(swift) };
  const swiftly = inner(way, way);
  const free = now.aloft.smoothstep(0.02, 0.7);

  // Taking off it turns from the bark by the shorter way, or by the side its rounds go to when both
  // are as long, and that is where it looks when it all but stops in the air. Whatever moves faster
  // simply looks where it goes, also in the steep turns of the river.
  const by = inner(way, beside).mul(1.5).add(spin(i).mul(0.35)).clamp(-1, 1);
  const round = free.mul(free.oneMinus()).mul(2.6).add(free.mul(0.6).div(pace2.mul(0.03).add(1)));
  const ahead = unit(plus(plus(times(o, i.lie.mul(2).sub(1).mul(free.oneMinus())), times(way, free)), times(beside, round.mul(by))));
  // In flight its nose is a little up, more so when it climbs or hangs in the air.
  const pitch = free.mix(i.lie.oneMinus().mul(Math.PI / 2), speed.y.div(swift).mul(0.5).add(swiftly.oneMinus().mul(0.5)).add(0.24));
  const c = pitch.cos();
  const s = pitch.sin();
  const head0 = plus(times(ahead, c), times(up, s));
  const back0 = minus(times(up, c), times(ahead, s));
  const right0 = across(head0, back0);
  // At rest it leans over its neighbour, and turns its back to the light as it opens: the upper side
  // is what the wave shows. In flight it banks into the turn.
  const lean = free.mix(i.lean.mul(open.mul(-0.85).add(1)), spin(i).mul(swiftly).mul(-0.34));
  const head = unit(plus(head0, times(right0, i.a.sub(0.5).mul(0.5).mul(free.oneMinus()))));
  const tilted = plus(times(back0, lean.cos()), times(right0, lean.sin()));
  const back = unit(minus(tilted, times(head, inner(tilted, head))));
  return { ...now, head, back, right: across(head, back) };
}

/** How far a resting insect has its wings open: 0 folded over the back .. 1 spread. */
export function openness(i: Insect, g: Grove, h: Habits): Val {
  const t = g.time;
  // The grove breathes: two trains of waves run up the trunks and out along the boughs.
  // A wave leaves the foot of the trees a third into the breath and is among the crowns in the next.
  const late = g.turn.add(i.a.sub(0.5).mul(1.1 / h.breathPeriod)).sub(0.6);
  const road = i.reach.div(h.breathLength);
  const long = road.sub(late).mul(TAU).sin().smoothstep(0.35, 1);
  const short = road.mul(1.7).add(i.home.x.mul(0.03)).sub(late.div(1.62)).mul(TAU).sin().smoothstep(0.62, 1);
  const wave = union(long.mul(0.85), short.mul(0.5)).mul(i.b.mul(0.55).add(0.45)).mul(g.breath).clamp(0, 1);
  // Now and then one stretches by itself.
  const alone = t.mul(TAU).div(i.b.mul(9).add(7)).add(i.a.mul(TAU)).sin().smoothstep(0.8, 1).mul(0.6);
  // In the sun they sit half open and fan themselves.
  const fan = t.mul(TAU).div(i.a.mul(2.6).add(2.3)).add(i.b.mul(TAU)).sin().mul(0.5).add(0.5);
  // (those in the shade of the others open less).
  const bask = sunOn(i).mul(g.bask).mul(fan.mul(0.5).add(0.12)).mul(i.shade.mul(0.75).add(0.25)).clamp(0, 1);
  const touched = outing(sinceTouched(i, h), 0.4, 4, 2.4).mul(0.95);
  let sum = union(union(wave, alone), union(bask, touched));
  // A clear opens them all at once, wherever its front is.
  for (const c of g.clears) sum = union(sum, outing(sincePassed(i, c, t), 0.16, 2.6, 2.2).mul(c.open));
  for (const s of g.locks) sum = union(sum, outing(t.sub(s.start), 0.12, 1.9, 1.5).mul(felt(i, s, h.lockReach)).mul(0.75));
  for (const r of g.rivers) sum = union(sum, outing(t.sub(r.start).sub(i.arrive).sub(i.b.mul(0.6)), 0.2, 3.2, 2.4).mul(r.share.smoothstep(0, 0.05)));
  return sum;
}

/** How hard it trembles (radians of the wings): when the sun or a landing has just reached it. */
export function trembling(i: Insect, g: Grove, h: Habits): Val {
  let sum = outing(sinceTouched(i, h), 0.15, 2.8, 1.8).mul(0.16);
  for (const s of g.locks) sum = sum.add(outing(g.time.sub(s.start), 0.05, 1.3, 1.1).mul(felt(i, s, h.lockReach)).mul(0.2));
  return sum.mul(g.calm);
}

/** Elevation of the wings above the insect's own plane (radians): folded, spread, and in flight. */
export const FOLDED = 1.5;
export const SPREAD = 0.12;

/**
 * The angle a wing stands at, `outer` of the way out along it (0 hinge .. 1 tip): the tip of a
 * beating wing trails its root.
 */
export function wingAngle(i: Insect, g: Grove, h: Habits, open: Val, tremble: Val, aloft: Val, outer: Val): Val {
  const t = g.time;
  const rest = open.mix(FOLDED, SPREAD).add(t.mul(11 * TAU).add(i.a.mul(TAU)).sin().mul(tremble));
  // It always beats on its way up and on its way in, and glides only when it is well away.
  const busy = beating(i, t).max(aloft.smoothstep(0.55, 0.98).oneMinus());
  const flight = beat(i, h, t).sub(outer.mul(0.85)).sin().mul(busy.mul(0.92)).add(busy.mix(0.36, 0.3));
  return aloft.smoothstep(0, 0.22).mix(rest, flight);
}

/**
 * A point of the wing in the insect's own axes (right, back, head) in wingspans, its wing raised by
 * `angle`: `u` out from the hinge, `v` along the body. On the other side of the hinge (`u` below 0)
 * is half of the body, which so hangs below the wings when they are folded.
 */
export function wingPoint(side: Val, u: Val, v: Val, hinge: number, angle: Val): Vec {
  return { x: side.mul(u.mul(angle.cos()).add(hinge)), y: u.mul(angle.sin()), z: v };
}

/** The way that wing's upper face looks, in the same axes. */
export function wingFace(side: Val, angle: Val): Vec {
  return { x: side.mul(angle.sin()).negate(), y: angle.cos(), z: side.mul(0) };
}

/** From the insect's axes to the world. */
export const toWorld = (p: Pose, size: Val, v: Vec): Vec => plus(p.at, times(turned(p, v), size));

/** A direction in the insect's axes, in the world's. */
export const turned = (p: Pose, v: Vec): Vec => plus(plus(times(p.right, v.x), times(p.back, v.y)), times(p.head, v.z));
