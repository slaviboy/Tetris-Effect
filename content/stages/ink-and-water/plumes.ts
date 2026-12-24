import { Vector4 } from 'three/webgpu';
import { clamp, cos, exp, float, int, max, min, mix, sin, smoothstep, sqrt, step, uniformArray, vec3 } from 'three/tsl';
import { clearFrontMotion, currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { DropPool, fallSeconds, placeDrop, sideOf } from './drops';
import { as, closeSheet, fieldAt, GLOW, openSheet, tickSheet, turnNodes, viewOf, WATER, type F, type V3, type V4 } from './sheet';
import { headNode, veilNode, zVortex } from './vortex';

/**
 * Ink and Water: drops of ink that fall into the lake and unfold there.
 *
 * Each bloom is one drop: a bead that falls, a small crown where it goes in, rings on the surface,
 * and below it the ink itself, which rolls up into a ring, sinks, bulges into lobes and breaks into
 * smaller rings that trail threads; a second, smaller ring follows the first (vortex.ts has the
 * arithmetic). The whole cloud then drifts on currents that take it over as it ages, and thins
 * until it is gone. By day it is ink in milky water; by night the same smoke is pale and gives its
 * own light.
 *
 * Every landing sends one, on its side of the board; the world lets one fall every few seconds by
 * itself (the living profile's `burst`), and more when the run is warm.
 */

const schema = z.object({
  /** Blooms the lake can hold at once, and how many of those are kept for landings. */
  blooms: z.number().int().min(2).max(16).default(12),
  kept: z.number().int().min(0).max(15).default(7),
  /** Dots of one bloom at High detail. */
  count: z.number().int().min(50).max(6000).default(2900),
  /** Azimuths (on both sides) and distances the drops fall between. */
  az: z.tuple([z.number(), z.number()]).default([27.5, 35.5]),
  distance: z.tuple([z.number(), z.number()]).default([57, 74]),
  /** Height a drop falls from (units over the lake). */
  height: z.number().positive().default(9.5),
  /** Seconds a bloom lives: the world's own, and a landing's. */
  life: z.tuple([z.number().positive(), z.number().positive()]).default([19, 11.5]),
  /** The life at which a bloom unfolds at its natural pace: shorter-lived ones unfold faster. */
  pace: z.number().positive().default(17),
  /** Size: the world's own drops, and a landing's (a ring about five units across at 1). */
  scale: z.tuple([z.number().positive(), z.number().positive()]).default([2, 1.75]),
  /** Size of a middling dot (units) in a young bloom and in an old one, and of the falling bead. */
  dot: z.tuple([z.number().positive(), z.number().positive()]).default([0.13, 0.27]),
  bead: z.number().positive().default(0.42),
  /** Ink by day, light by night. */
  ink: z.number().min(0).max(5).default(1.9),
  glow: z.number().min(0).max(3).default(0.75),
  /** The form of a bloom, and of the second ring that follows it: its size against the first, how many seconds later it comes. */
  shape: zVortex,
  second: z.number().min(0).max(1).default(0.48),
  after: z.number().min(0).default(1.35),
  /** How far a bloom may lean as it sinks (units to a unit of depth). */
  lean: z.number().min(0).max(1).default(0.26),
  /** How far the currents carry an old bloom (units), and the size of their eddies. */
  drift: z.number().min(0).default(2.2),
  eddies: z.number().positive().default(10),
  /** Seconds between the drops the heat of a run adds, at full heat (0: none). */
  warm: z.number().min(0).default(3.2),
  seed: z.number().int().default(3),
});
type Params = z.infer<typeof schema>;

/** Kinds of dot in a bloom. */
const KIND = { ring: 0, veil: 1, skin: 2, bead: 3, crown: 4 } as const;

/** Threads of ink wound round the ring, and hanging in the veil. */
const STRANDS = { ring: 8, veil: 20 } as const;

/**
 * The dots of `slots` blooms: which bloom, which kind, their place in it, and how each is drawn.
 * Half are fine and dark and most of those lie along threads; some are soft; the rest are wide and
 * nearly clear. Laid over each other they are silk; dots all alike would be a heap of grains.
 * `extraB`: side or winding, size, ink, and 1 for the ring or 0 for the smaller one after it.
 */
export function bloomDots(slots: number, each: number, seed: number): { positions: Float32Array; extra: Float32Array; extraB: Float32Array } {
  const n = slots * each;
  const positions = new Float32Array(n * 3);
  const extra = new Float32Array(n * 4);
  const extraB = new Float32Array(n * 4);
  const rand = seeded(seed + 900);
  const TAU = Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const slot = Math.floor(i / each);
    const pick = (i % each) / each;
    const make = rand();
    const fine = make < 0.58;
    const wide = make > 0.76;
    const thread = fine && rand() < 0.85;
    let size = fine ? 0.5 + rand() * 0.45 : wide ? 3 + rand() * 2.4 : 1.1 + rand() * 0.9;
    let ink = fine ? 0.34 + rand() * 0.34 : wide ? 0.045 + rand() * 0.045 : 0.12 + rand() * 0.12;
    const theta = rand() * TAU;
    let kind: number = KIND.ring;
    let u = theta;
    let v: number;
    let side = 0;
    let first = 1;
    if (pick < 0.008) {
      // The bead: a round drop with a thin tail above it.
      kind = KIND.bead;
      u = rand();
      v = rand() * 2 - 1;
      size = 1;
      ink = 0.5;
    } else if (pick < 0.032) {
      kind = KIND.crown;
      v = rand();
      size = 1;
      ink = 0.45;
    } else if (pick < 0.07) {
      kind = KIND.skin;
      v = Math.sqrt(rand());
    } else if (pick < 0.49) {
      // The veil: more of it near the ring it feeds, its threads running down to it.
      const strand = Math.floor(rand() * STRANDS.veil);
      kind = KIND.veil;
      if (thread) u = ((strand + 0.5 + (rand() - 0.5) * 0.08) / STRANDS.veil) * TAU;
      v = Math.pow(rand(), 0.75);
      side = thread ? ((strand * 0.618) % 1) * 1.2 - 0.6 : (rand() + rand() - 1) * 1.1;
    } else {
      // The ring: threads that run round it, and between them the sheet of ink wound in two arms.
      const strand = Math.floor(rand() * STRANDS.ring);
      v = thread ? 0.25 + (0.75 * (strand + 0.5)) / STRANDS.ring : Math.pow(rand(), 0.6);
      side = thread ? strand * 2.4 + (rand() - 0.5) * 0.1 : (rand() < 0.5 ? 0 : Math.PI) + (rand() + rand() - 1) * 0.5;
      first = rand() < 0.2 ? 0 : 1;
    }
    extra.set([slot, kind, u, v], i * 4);
    extraB.set([side, size, ink, first], i * 4);
  }
  return { positions, extra, extraB };
}

export const inkPlumes: ComponentFactory<Params> = {
  type: 'inkPlumes',
  version: 1,
  description: 'Drops of ink that fall into the lake and unfold as vortex rings, veils and smoke: one for every landing, one now and then by itself.',
  schema,
  create(ctx, p) {
    const s = openSheet(ctx);
    const reduced = ctx.quality.reducedMotion;
    const each = Math.max(24, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const dots = bloomDots(p.blooms, each, p.seed);
    // x, z, when it touches the water, size; life, turn, strength, height it falls from.
    const where = Array.from({ length: p.blooms }, () => new Vector4(0, 0, -1000, 1));
    const what = Array.from({ length: p.blooms }, () => new Vector4(1, 0, 0, p.height));
    const uWhere = uniformArray(where, 'vec4');
    const uWhat = uniformArray(what, 'vec4');
    const glow = floatUniform(1);
    const flow = floatUniform(1);
    const time = frameUniforms.time;

    const nodes = (d: DotNodes) => {
      const slot = int(d.extra.x.add(0.5));
      const a = as<V4>(uWhere.element(slot));
      const b = as<V4>(uWhat.element(slot));
      const age = as<F>(time.sub(a.z));
      const kind = d.extra.y;
      const is = (k: number): F => as<F>(step(k - 0.5, kind).mul(step(kind, k + 0.5)));
      const life = b.x;
      const since = as<F>(max(age, 0));
      // Its own pace: a bloom that has less time to live unfolds sooner.
      const wet = as<F>(since.mul(float(p.pace).div(life)));
      const u = d.extra.z;
      const v = d.extra.w;
      const scale = a.w;
      const first = d.extraB.w;
      const small = mix(float(p.second), float(1), first);
      const ring = headNode(p.shape, as<F>(max(wet.sub(float(1).sub(first).mul(p.after)), 0)), as<F>(u), as<F>(v), as<F>(d.extraB.x), as<F>(b.y)).mul(small);
      const veil = veilNode(p.shape, wet, as<F>(u), as<F>(v), as<F>(d.extraB.x), as<F>(b.y));
      // Ink that stays on the skin of the water, sliding outwards.
      const skinR = sqrt(wet).mul(0.5).add(0.12).mul(v);
      const skin = vec3(skinR.mul(sin(u.add(1.5708))), 0.03, skinR.mul(sin(u)));
      const straight = mix(ring, mix(veil, skin, is(KIND.skin)), step(0.5, kind));
      // No two blooms are turned the same way, or sink quite straight.
      const c = cos(b.y);
      const q = sin(b.y);
      const ink = vec3(straight.x.mul(c).sub(straight.z.mul(q)).add(straight.y.mul(c).mul(p.lean)), straight.y, straight.x.mul(q).add(straight.z.mul(c)).add(straight.y.mul(q).mul(p.lean)));
      // The currents take it over as it ages, the oldest part of it first.
      const loose = smoothstep(0.6, 13, wet).mul(p.drift * (reduced ? 0.4 : 1)).mul(flow).mul(mix(float(1), float(1.25).sub(v.mul(0.4)), is(KIND.veil))).mul(is(KIND.skin).mul(-0.6).add(1));
      const drift = currents(as<V3>(ink.mul(scale).add(vec3(a.x, 0, a.y)).div(p.eddies)), as<F>(s.u.flowClock.mul(0.9))).mul(loose);
      // The bead before it touches, and the crown just after.
      const before = as<F>(max(age.negate(), 0));
      const all = sqrt(b.w.mul(2 / 26));
      const f = clamp(all.sub(before).div(all), 0, 1);
      const beadY = b.w.mul(float(1).sub(f.mul(f))).add(u.mul(u).mul(1.5).mul(f.add(0.2)));
      const bead = vec3(v.mul(float(1).sub(u)).mul(p.bead * 0.3), beadY, 0);
      const up = v.mul(4.6).add(3.4);
      const out = float(3.4).sub(v.mul(1.7));
      const crownY = since.mul(up).sub(since.mul(since).mul(13));
      const crown = vec3(sin(u.add(1.5708)).mul(since.mul(out).add(0.3)), crownY, sin(u).mul(since.mul(out).add(0.3)));
      const splash = step(2.5, kind);
      const local = mix(ink.mul(scale).add(drift), mix(bead, crown, step(3.5, kind)), splash);
      const at = vec3(a.x.add(local.x), float(WATER).add(local.y), a.y.add(local.z));
      // Alive: falling, thrown up, or in the water.
      const come = smoothstep(0, 0.18, age);
      const thin = exp(since.div(life.mul(-0.75))).mul(float(1).sub(smoothstep(0.62, 1, since.div(life))));
      const inWater = come.mul(thin);
      const beadOn = step(age, 0).mul(step(before, all));
      const crownOn = step(0, age).mul(step(0, crownY));
      const alive = mix(inWater, mix(beadOn, crownOn, step(3.5, kind)), splash);
      return { at: as<V3>(at), age: as<F>(clamp(since.div(life), 0, 1)), alive: as<F>(alive), splash: as<F>(splash), strength: as<F>(b.z), kind: as<F>(kind), v: as<F>(v), is };
    };
    let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
    const of = (d: DotNodes) => {
      if (last?.d !== d) last = { d, n: nodes(d) };
      return last.n;
    };
    const layers = (d: DotNodes) => {
      const n = of(d);
      const view = viewOf(n.at);
      const field = fieldAt(s, view.az, view.el);
      const turn = turnNodes(s, as<F>(field.x), 0.04);
      const valley = smoothstep(0.4, 0.85, field.y);
      // The veil is thinner than the ring; the skin thinner still.
      const body = mix(float(1), mix(n.v.mul(0.45).add(0.4), n.v.mul(-0.6).add(0.75), n.is(KIND.skin)), step(0.5, n.kind).mul(float(1).sub(n.splash)));
      const all = n.alive.mul(body).mul(d.extraB.z).mul(n.strength);
      // Ink on silk is a stain, light in the dark is sparks: by day the broad dots carry the bloom, by night the fine ones.
      const broad = smoothstep(0.9, 2.6, d.extraB.y);
      const cover = all.mul(p.ink).mul(mix(float(0.66), float(1.35), broad)).mul(smoothstep(0, 0.16, n.age).mul(0.5).add(0.5)).mul(turn.ink).mul(float(1).sub(valley)).mul(n.splash.mul(1.6).add(1));
      const shine = all.mul(p.glow).mul(glow).mul(turn.night.max(valley.mul(0.45))).mul(float(1).sub(field.y.mul(0.6)));
      return { cover: as<F>(cover.clamp(0, 1)), shine: as<F>(shine.div(GLOW).clamp(0, 1)), old: n.age, day: turn.ink };
    };
    let laid: { d: DotNodes; n: ReturnType<typeof layers> } | null = null;
    const layersOf = (d: DotNodes) => {
      if (laid?.d !== d) laid = { d, n: layers(d) };
      return laid.n;
    };

    const cloud = dotCloud({
      positions: dots.positions,
      sizes: 1,
      extra: dots.extra,
      extraB: dots.extraB,
      seed: 21,
      blend: 'normal',
      minPixels: 1.05,
      haze: { color: '#000000', density: 1e-6 },
      name: 'ink:plumes',
      renderOrder: -12,
      position: (d) => of(d).at,
      scale: (d) => {
        const n = of(d);
        const grown = mix(float(p.dot[0]), float(p.dot[1]), smoothstep(0, 0.8, n.age));
        const own = mix(grown.mul(d.extraB.y), mix(float(p.bead), float(p.bead * 0.45), step(3.5, n.kind)), n.splash);
        return as<F>(own.mul(step(1e-4, n.alive)).mul(layersOf(d).day.mul(0.3).add(1)).mul(clearFrontMotion(d.home).mul(0.25).add(1)));
      },
      stretch: (d) => {
        // The bead is drawn out by its own speed.
        const n = of(d);
        return as<V3>(vec3(0, n.splash.mul(step(n.kind, 3.5)).mul(p.bead * 1.4).mul(n.alive), 0));
      },
      light: (d) => {
        const { cover, shine, old } = layersOf(d);
        // Fresh ink is black and warm; thinned, it goes blue.
        const ink = mix(s.tones.near.mul(0.8), s.tones.far.mul(0.75), old.mul(0.8));
        const milk = mix(s.tones.moonlit, s.tones.distant, min(old.mul(1.3), 1));
        // As bright as a lamp, whatever its hue: anything less the night would tint and dim.
        const pale = milk.div(max(milk.x, max(milk.y, milk.z)));
        return as<V3>(ink.mul(cover).add(pale.mul(shine).mul(GLOW)).div(max(cover.add(shine), 1e-4)));
      },
      opacity: (d) => {
        const { cover, shine } = layersOf(d);
        return as<F>(clamp(cover.add(shine), 0, 1));
      },
    });

    const pool = new DropPool(p.blooms, Math.min(p.kept, p.blooms - 1));
    const rand = seeded(p.seed * 31 + 7);
    const fall = fallSeconds(p.height);
    let now = 0;
    let started = false;
    let even = false;
    let warmth = 0;
    /** Rings follow a drop when it touches: kept until then. */
    const due: { at: number; x: number; z: number; strength: number }[] = Array.from({ length: p.blooms }, () => ({ at: Infinity, x: 0, z: 0, strength: 0 }));
    let nextDue = 0;
    const others: { x: number; z: number }[] = [];

    const drop = (side: number, out: number, ambient: boolean, strength: number): void => {
      if (!started) return;
      const quick = ambient ? 1 : 0.82;
      const height = p.height * quick * quick;
      const touch = now + fall * quick;
      const life = p.life[ambient ? 0 : 1] * (0.88 + rand() * 0.24);
      others.length = 0;
      for (let i = 0; i < p.blooms; i++) if (where[i]!.z + what[i]!.x > now) others.push({ x: where[i]!.x, z: where[i]!.y });
      const { x, z: zz } = placeDrop({ az: p.az, distance: p.distance }, side, out, rand, others);
      const slot = pool.take(now, touch + life, ambient);
      if (slot >= 0) {
        where[slot]!.set(x, zz, touch, p.scale[ambient ? 0 : 1] * (0.85 + rand() * 0.3));
        what[slot]!.set(life, rand() * Math.PI * 2, strength, height);
      }
      const q = due[nextDue]!;
      nextDue = (nextDue + 1) % due.length;
      q.at = touch;
      q.x = x;
      q.z = zz;
      q.strength = slot >= 0 ? strength : strength * 0.7;
    };

    return {
      object: cloud.object,
      reactive: { glow, flow, density: cloud.reactive.density, dotSize: cloud.reactive.size },
      update(frame) {
        tickSheet(s, ctx, frame);
        if (!started) {
          started = true;
          now = frame.time;
          // The lake is never empty: two blooms are already under way when the world appears.
          for (const [side, ago] of [
            [1, 3.2],
            [-1, 6.4],
          ] as const) {
            drop(side, rand(), true, 1);
            const slot = pool.busy(now) - 1;
            if (slot >= 0) where[slot]!.z = now - ago;
          }
          for (const q of due) q.at = Infinity;
        }
        now = frame.time;
        for (const q of due) {
          if (now < q.at) continue;
          s.ring(q.x, q.z, q.strength, q.at);
          q.at = Infinity;
        }
        // A warm run keeps the lake busy.
        const heat = frame.game.heat * frameUniforms.worldEvents.value;
        if (p.warm > 0 && heat > 0.15 && frame.presence > 0.5) {
          warmth += (frame.dt * heat) / p.warm;
          if (warmth >= 1) {
            warmth = 0;
            drop(even ? 1 : -1, rand(), true, 0.8 + heat * 0.2);
            even = !even;
          }
        }
      },
      onGameEvent(e) {
        if (e.kind === 'lock') {
          // (A hard drop is always followed by its lock, which is what lets the drop fall.)
          const { side, out } = sideOf(e.column ?? 5, even);
          even = !even;
          drop(side, out, false, 1);
        } else if (e.kind === 'clear') {
          // Lines cleared: a drop on the other side too, from two lines on.
          for (let i = 1; i < Math.min(4, e.lines); i++) drop(i % 2 === 0 ? 1 : -1, rand(), true, 0.8);
        }
      },
      onCall(call) {
        if (call.action !== 'burst' || frameUniforms.worldEvents.value <= 0) return;
        const n = typeof call.params.count === 'number' ? Math.min(4, Math.max(1, Math.round(call.params.count))) : 1;
        for (let i = 0; i < n; i++) {
          drop(even ? 1 : -1, rand(), true, 1);
          even = !even;
        }
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        closeSheet(ctx, s);
      },
    };
  },
};
