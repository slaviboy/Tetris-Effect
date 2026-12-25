import { Color, Group, type Node } from 'three/webgpu';
import { cos, exp, float, int, length, max, mix, pow, sin, smoothstep, sqrt, step, vec3 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { DRIP_SLOTS, dripSites, DripClock, type DripShape } from './drips';
import { answering, landingFrom } from './echo';
import { EYE, type Cave, type Hit } from './field';
import { cast, echoLight, hollow, inSlices, other, pixelsAt, release, RIPPLE, seenFrom, slope, type F, type Hollow, type V2, type V3, type V4 } from './shared';
import { lakeSheet } from './surface';

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const schema = z.object({
  /** Points of light on the water at High detail (they show where an echo crosses it). */
  glints: z.number().int().min(0).max(60_000).default(6400),
  /** The part of the picture the water is looked for in: tangents to the side, and down from and to. */
  side: z.number().min(0.2).max(2).default(0.97),
  down: z.tuple([z.number(), z.number()]).default([0.055, 0.435]),
  /** Diameter of a glint in pixels of a 1080-line picture, and how many times as long it lies on the water. */
  dot: z.number().min(0.5).max(12).default(2.3),
  long: z.number().min(0).max(12).default(2.2),
  color: zHex.default('#b18cff'),
  deepColor: zHex.default('#4a6cff'),
  /** Light of the water when nothing sounds (night, day), and what a crest adds as it crosses. */
  rest: z.tuple([z.number(), z.number()]).default([0.26, 0.5]),
  crest: z.number().min(0).max(5).default(0.85),
  front: z.number().min(0).max(5).default(0.5),
  /** Between these tangents from the middle the water comes up to its full light. */
  calm: z.tuple([z.number(), z.number()]).default([0.2, 0.36]),
  calmLight: z.number().min(0).max(1).default(0.2),
  /** Stalactites that drip, seconds between two drops on average. */
  sites: z.number().int().min(0).max(40).default(11),
  every: z.number().min(0.5).max(120).default(4.2),
  /** Seconds a drop swells at the tip, its fall (units per second, each second), how long its rings last. */
  swell: z.number().min(0).max(10).default(1.3),
  gravity: z.number().min(1).max(100).default(22),
  rings: z.number().min(0.5).max(20).default(5.2),
  /** Points in one ring, their diameter in pixels of a 1080-line picture, and light of the rings, the drop and the splash. */
  ringDots: z.number().int().min(8).max(400).default(150),
  ringDot: z.number().min(0.5).max(12).default(2.7),
  ringLight: z.number().min(0).max(6).default(2.4),
  dropLight: z.number().min(0).max(8).default(2.2),
  /** The echo a drop sends out: strength, how far it is heard, seconds of afterglow. */
  echo: z.object({ strength: z.number().min(0).max(4), reach: z.number().min(0).max(400), linger: z.number().min(0.05).max(20) }).default({ strength: 0.6, reach: 44, linger: 2.1 }),
  /** Rings a hard drop leaves on the water at its side of the board (0: none). */
  landing: z.number().min(0).max(2).default(0.55),
  seed: z.number().int().default(23),
});
type Params = z.infer<typeof schema>;

/** Rings one drop leaves, one behind the other, and seconds between them. */
const RINGS = 3;
const RING_GAP = 0.34;
/** Points of a falling drop with its thread, and of the splash. */
const DROP_DOTS = 7;
const SPLASH_DOTS = 22;

/** Where the player's landings reach the water: open lake behind the board's lower corners. */
export const LANDING = { x: 17, z: -32 } as const;

/** What a point of the lake's cloud is. */
const KIND = { glint: 0, ring: 1, drop: 2, splash: 3 } as const;

/** Places on open water, evenly over the picture, where no bank or column stands before them. In slices, for `inSlices`. */
export function* waterPoints(cave: Cave, count: number, p: Pick<Params, 'side' | 'down' | 'calm' | 'calmLight' | 'seed'>): Generator<void, { place: number[]; far: number[]; calm: number[] }> {
  const rand = seeded(p.seed * 131 + 7);
  const hit: Hit = { x: 0, y: 0, z: 0 };
  const place: number[] = [];
  const far: number[] = [];
  const calm: number[] = [];
  for (let i = 0; i < count * 5 && far.length < count; i++) {
    if (i % 600 === 599) yield;
    const across = -p.side + 2 * p.side * rand();
    const mid = Math.abs(across);
    const t = Math.max(0, Math.min(1, (mid - p.calm[0]) / (p.calm[1] - p.calm[0])));
    const share = t * t * (3 - 2 * t);
    if (rand() > 0.35 + 0.65 * share) continue;
    // More of them far away, where the water is seen edge on.
    const rise = -(p.down[0] + (p.down[1] - p.down[0]) * rand() ** 1.35);
    const depth = (cave.lake - EYE.y) / rise;
    const x = EYE.x + across * depth;
    const zz = EYE.z - depth;
    if (cave.air(x, cave.lake + 0.2, zz) < 0.15) continue;
    const away = depth * Math.hypot(across, rise, 1);
    const first = cave.look(across, rise, hit);
    if (first > 0 && first < away - 0.5) continue;
    place.push(x, cave.lake + 0.04, zz);
    far.push(away);
    calm.push(p.calmLight + (1 - p.calmLight) * share);
  }
  return { place, far, calm };
}

const at4 = (h: Hollow, which: 'dripA' | 'dripB', i: F): V4 => cast<V4>((h.u[which] as unknown as { element(n: Node<'int'>): unknown }).element(cast<Node<'int'>>(int(i.add(0.5)))));

/**
 * The surface of the lake, which is otherwise only seen by what it mirrors: glints that show an
 * echo crossing the water, and the drops from the roof with their rings. It keeps the clock of the
 * drips; each drop that lands sends out a small echo of its own.
 */
export const echoLake: ComponentFactory<Params> = {
  type: 'echoLake',
  version: 1,
  description: 'The surface of an underground lake: glints where an echo crosses it, drops from the roof and their rings.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx);
    const cave = h.cave;
    const lake = h.options.lake;
    const rand = seeded(p.seed);
    const shape: DripShape = { swell: p.swell, gravity: p.gravity, spread: RIPPLE.speed, rings: p.rings };
    const clock = new DripClock(dripSites(cave, p.sites, rand), shape, lake, p.every, rand);

    // On solid water the glints and the rings are its own (surface.ts): only the drops themselves are points.
    const water = await inSlices(waterPoints(cave, h.solid ? 0 : scaledCount(p.glints, ctx.quality.detail, ctx.quality.particles), p));
    const ringDots = h.solid ? 0 : Math.max(24, scaledCount(p.ringDots, ctx.quality.detail, Math.min(1.5, Math.max(0.5, ctx.quality.particles))));
    const place = [...water.place];
    const sizes: number[] = water.far.map((far) => pixelsAt(p.dot * (0.65 + 0.7 * rand()), far));
    // Kind, slot, then: angle and lag of a ring's point; lag of a drop's; heading and speed of a splash's.
    const extra: number[] = water.far.flatMap((far, i) => [KIND.glint, 0, far, water.calm[i]!]);
    for (let slot = 0; slot < DRIP_SLOTS; slot++) {
      for (let r = 0; r < RINGS; r++) {
        const n = Math.round(ringDots * (1 - 0.22 * r));
        for (let i = 0; i < n; i++) {
          place.push(0, lake + 0.05, -60);
          sizes.push(1);
          extra.push(KIND.ring, slot, ((i + (rand() - 0.5) * 0.7) / n) * Math.PI * 2, r * RING_GAP + (rand() - 0.5) * 0.07);
        }
      }
      for (let i = 0; i < DROP_DOTS; i++) {
        place.push(0, lake, -60);
        sizes.push(1);
        extra.push(KIND.drop, slot, i / DROP_DOTS, 0);
      }
      for (let i = 0; i < SPLASH_DOTS; i++) {
        place.push(0, lake, -60);
        sizes.push(1);
        extra.push(KIND.splash, slot, rand() * Math.PI * 2, rand());
      }
    }

    const time = cast<F>(ctx.uniforms.time);
    const u = { glint: floatUniform(1), ripple: h.u.ripple, ring: floatUniform(1) };
    const near = new Color(p.color);
    const deep = new Color(p.deepColor);
    const pale = cast<V3>(vec3(near.r, near.g, near.b));
    const blue = cast<V3>(vec3(deep.r, deep.g, deep.b));
    const is = (kind: F, k: number): F => cast<F>(step(k - 0.5, kind).mul(step(kind, k + 0.5)));
    const g = p.gravity;

    const cloud = dotCloud({
      positions: Float32Array.from(place),
      sizes: Float32Array.from(sizes),
      extra: Float32Array.from(extra),
      seed: p.seed,
      bloom: 0.3,
      name: 'echo-lake:particles',
      position: (d) => {
        const kind = d.extra.x;
        const a = at4(h, 'dripA', cast<F>(d.extra.y));
        const b = at4(h, 'dripB', cast<F>(d.extra.y));
        const since = a.z;
        // A ring: how far its crest has run.
        const r = since.sub(d.extra.w).max(0).mul(RIPPLE.speed).add(0.08);
        const ring = vec3(a.x.add(cos(d.extra.z).mul(r)), lake + 0.05, a.y.add(sin(d.extra.z).mul(r)));
        // A drop: hanging at the tip, then falling, its thread a moment behind it.
        const fall = sqrt(max(b.x.sub(lake), 0).mul(2 / g));
        const t = since.add(fall).sub(d.extra.z.mul(0.09)).max(0);
        const drop = vec3(a.x, max(b.x.sub(t.mul(t).mul(0.5 * g)), lake), a.y);
        // The splash: thrown up and out, and down again.
        const up = d.extra.w.mul(4.5).add(3.6);
        const ts = since.max(0);
        const out = other(d.seed, 13.1).mul(1.7).add(0.35).mul(ts);
        const splash = vec3(a.x.add(cos(d.extra.z).mul(out)), up.mul(ts).sub(ts.mul(ts).mul(0.5 * g)).add(lake), a.y.add(sin(d.extra.z).mul(out)));
        const moving = ring.mul(is(cast<F>(kind), KIND.ring)).add(drop.mul(is(cast<F>(kind), KIND.drop))).add(splash.mul(is(cast<F>(kind), KIND.splash)));
        return cast<V3>(mix(moving, d.home, is(cast<F>(kind), KIND.glint)));
      },
      scale: (d, at) => {
        const kind = cast<F>(d.extra.x);
        const a = at4(h, 'dripA', cast<F>(d.extra.y));
        const b = at4(h, 'dripB', cast<F>(d.extra.y));
        const since = a.z;
        const far = length(at.sub(vec3(EYE.x, EYE.y, EYE.z)));
        const px = far.div(1407);
        const live = step(1e-3, a.w);
        const ring = step(d.extra.w, since).mul(step(since, p.rings)).mul(px.mul(p.ringDot)).mul(live);
        const fall = sqrt(max(b.x.sub(lake), 0).mul(2 / g));
        const falling = step(since, 0).mul(step(0.5, b.y)).mul(live);
        // Swelling at the tip only the drop itself is there, growing.
        const hung = since.add(fall);
        const swell = smoothstep(-p.swell, 0, hung).mul(step(d.extra.z, 0.01));
        const drop = falling.mul(mix(swell, d.extra.z.mul(-0.6).add(1), step(0, hung))).mul(px.mul(3));
        const up = d.extra.w.mul(4.5).add(3.6);
        const splash = step(0, since).mul(step(since, up.mul(2 / g))).mul(step(0.5, b.y)).mul(px.mul(2.4)).mul(live);
        // A ring that has run behind a column or into a bank is not seen there.
        const moving = is(kind, KIND.ring).mul(ring).add(is(kind, KIND.drop).mul(drop)).add(is(kind, KIND.splash).mul(splash)).mul(seenFrom(h, at));
        return cast<F>(is(kind, KIND.glint).add(moving));
      },
      light: (d) => {
        const kind = cast<F>(d.extra.x);
        const a = at4(h, 'dripA', cast<F>(d.extra.y));
        const since = a.z;
        const { crest } = echoLight(h, d.home);
        // The water turns its slopes to the light: glints live along the swell, where the slope suits
        // them, and go out as it passes; neighbours nearly together, so that they lie in broken bands.
        const s = slope(h, cast<V2>(d.home.xz), time);
        const turned = sin(s.x.mul(190).add(s.y.mul(330)).add(d.seed.mul(1.9)).add(d.home.x.mul(0.05)).add(d.home.z.mul(0.09)));
        const sparkle = pow(turned.mul(0.5).add(0.5), 7);
        const color = mix(pale, blue, smoothstep(50, 190, d.extra.z));
        const rest = mix(float(p.rest[0]), float(p.rest[1]), h.u.day).mul(sparkle);
        const passing = crest.mul(p.crest).add(clearFront(d.home).mul(p.front)).mul(sparkle.mul(0.75).add(0.25));
        const glint = color.mul(rest.add(passing)).mul(u.glint).mul(d.extra.w);
        const r = since.sub(d.extra.w).max(0).mul(RIPPLE.speed);
        const fade = exp(since.max(0).div(-RIPPLE.life)).mul(float(1).sub(smoothstep(p.rings * 0.7, p.rings, since)));
        // Broken light round the ring, as crests are.
        const broken = sin(d.extra.z.mul(5).add(d.seed.mul(4)).add(since.mul(1.3))).mul(0.3).add(0.7);
        const ring = mix(pale, color, 0.3).mul(fade).mul(p.ringLight).mul(broken).mul(a.w).div(r.mul(0.07).add(1)).mul(u.ring);
        const drop = mix(pale, vec3(1, 1, 1), 0.4).mul(p.dropLight).mul(a.w.min(1));
        return cast<V3>(glint.mul(is(kind, KIND.glint)).add(ring.mul(is(kind, KIND.ring))).add(drop.mul(is(kind, KIND.drop).add(is(kind, KIND.splash).mul(0.6)))));
      },
      stretch: (d) => {
        // A falling drop is a short line, longer the faster it falls.
        const a = at4(h, 'dripA', cast<F>(d.extra.y));
        const b = at4(h, 'dripB', cast<F>(d.extra.y));
        const fall = sqrt(max(b.x.sub(lake), 0).mul(2 / g));
        const speed = a.z.add(fall).max(0).min(3).mul(g);
        // A glint lies flat on the water.
        return cast<V3>(vec3(d.size.mul(p.long).mul(is(cast<F>(d.extra.x), KIND.glint)), speed.mul(0.022).mul(is(cast<F>(d.extra.x), KIND.drop)).mul(step(a.z, 0)), 0));
      },
    });

    const landed = (d: { x: number; z: number; strength: number }): void => {
      h.echo.send('own', { x: d.x, y: lake + 0.5, z: d.z, strength: p.echo.strength * d.strength, reach: p.echo.reach, linger: p.echo.linger });
    };
    let turn = 0;
    const answer = floatUniform(1);
    const sheet = h.solid ? lakeSheet(ctx, h, { glint: cast<F>(u.glint), answer: cast<F>(answer), calm: [p.calm[0], p.calm[1], p.calmLight] }) : null;
    const object = new Group();
    object.name = 'echo-lake';
    if (sheet) object.add(sheet.mesh);
    object.add(cloud.object);
    return {
      object,
      reactive: { ...cloud.reactive, glint: u.glint, ripple: u.ripple, ring: u.ring },
      update(frame) {
        h.tick(frame);
        // Calm world events make it drip half as often, none leaves the lake still.
        clock.update(Math.min(0.1, Math.max(0, frame.dt)), ctx.uniforms.worldEvents.value * frame.levels.events, landed);
        h.showDrips(clock.drips);
        answer.value = answering(ctx.uniforms.effectsIntensity.value, ctx.uniforms.flashLimit.value);
      },
      onGameEvent(e) {
        if (e.kind !== 'hardDrop' || p.landing <= 0) return;
        const { x } = landingFrom(e.column ?? 5, lake, turn++);
        clock.touch(Math.sign(x) * LANDING.x, LANDING.z, p.landing * (0.5 + 0.5 * Math.min(1, e.rows / 16)));
      },
      onCall(call) {
        // A few drops at once, let go by a moment of the music.
        if (call.action !== 'burst') return;
        const n = typeof call.params.count === 'number' ? Math.max(1, Math.min(4, Math.round(call.params.count))) : 2;
        for (let i = 0; i < n; i++) clock.let(0.8);
      },
      setPresence(v) {
        cloud.setPresence(v);
        sheet?.setPresence(v);
      },
      dispose() {
        sheet?.dispose();
        cloud.dispose();
        release(ctx, h);
      },
    };
  },
};
