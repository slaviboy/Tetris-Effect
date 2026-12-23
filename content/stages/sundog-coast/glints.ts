import { cameraPosition, clamp, cos, cross, dot, float, floor, fract, int, length, max, min, mix, normalize, sin, step, vec2, vec3 } from 'three/tsl';
import { clearFront, currents, dotCloud, environmentUniforms, floatUniform, scaledCount, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { SHARES, growCrystals } from './crystals';
import { turningOf } from './motion';
import { ARCS, DEG, ICE_RED, ICE_VIOLET, type Arc } from './optics';
import { arcAtNode, bell, bendNode, cast, opennessNode, traceNode, type F, type V2, type V3, type V4 } from './opticsNodes';
import { iceOf, release, sundog, tick, unfold, veilNode } from './shared';

/** A number for each arc. */
const zArcs = (d: Readonly<Record<Arc, number>>) => {
  const share = z.number().min(0);
  return z
    .object({
      halo22: share.default(d.halo22),
      dogs: share.default(d.dogs),
      circle: share.default(d.circle),
      tangent: share.default(d.tangent),
      halo46: share.default(d.halo46),
      lateral: share.default(d.lateral),
      cza: share.default(d.cza),
      pillar: share.default(d.pillar),
    })
    .prefault({});
};

/** Brightness of the glints of each arc: the sundogs lead, mirrored light is plain. */
const GAINS: Readonly<Record<Arc, number>> = { halo22: 1, dogs: 1.7, circle: 0.9, tangent: 1, halo46: 1.2, lateral: 1.3, cza: 1.4, pillar: 0.6 };

const schema = z.object({
  /** Crystals at High detail. */
  count: z.number().int().min(0).max(200_000).default(63_000),
  seed: z.number().int().default(7),
  /** How the crystals are shared out among the arcs. */
  shares: zArcs(SHARES),
  /** Brightness of each arc's glints. */
  gains: zArcs(GAINS),
  /** Brightness of a glint at its peak. */
  brightness: z.number().min(0).default(2.3),
  /** Wobble of the falling plates and columns (degrees): softer, taller sundogs. */
  wobble: z.number().min(0.05).max(6).default(1),
  /** Share of crystals outside the picture (a headset, a turned camera). */
  beyond: z.number().min(0).max(1).default(0.12),
  /** Share kept of the light that strays far outside a ring. */
  stray: z.number().min(0).max(1).default(0.1),
  /** Nearest and furthest crystal (world units). */
  distance: z.tuple([z.number().positive(), z.number().positive()]).default([34, 250]),
  /** Apparent diameter of the smallest and largest glint, in pixels of a 1080-line picture. */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.7, 4.8]),
  /** Seconds between two flashes at one place, shortest and longest, and the share of that time a flash lasts. */
  period: z.tuple([z.number().positive(), z.number().positive()]).default([2.8, 7.5]),
  flash: z.number().min(0.01).max(0.3).default(0.1),
  /** How fast the crystals sink, drift with the wind and follow the air's eddies (world units a second at 90 units). */
  sink: z.number().default(0.34),
  drift: z.number().default(0.3),
  eddies: z.number().min(0).default(0.55),
  /** Every new crystal of a ring flashes up to this far round it from the last (degrees). */
  wander: z.number().min(0).default(2.2),
  /** Light a clear's front adds as it passes. */
  front: z.number().min(0).default(0.9),
});
type Params = z.infer<typeof schema>;

/** The arcs that look the same all the way round the light, by number. */
const RINGS = [ARCS.indexOf('halo22'), ARCS.indexOf('halo46')] as const;

/** Two random numbers for a dot's present turn. */
export const hashNode = (a: F, b: F): V2 => cast<V2>(fract(sin(vec2(a.mul(127.1).add(b.mul(3.117)), a.mul(269.5).add(b.mul(1.833)))).mul(43758.5453)));

/**
 * The halo display itself. Every dot is one ice crystal: it carries two of its faces and one colour,
 * and the vertex shader sends the light through them (`traceNode`), so it stands exactly where that
 * crystal would flash for this viewer. It flashes when its tumbling brings the faces round (`glint` in
 * motion.ts), sinks and drifts a little meanwhile, and between two turns it becomes another crystal
 * of the same kind. What reads as a ring, two suns and a line across the sky is only their sum.
 */
export const display: ComponentFactory<Params> = {
  type: 'sundogDisplay',
  version: 1,
  description: 'Sundog Coast: the halo display drawn by ray-traced ice crystals, each a glint: 22 and 46 degree rings, sundogs, parhelic circle, tangent, lateral and circumzenithal arcs. A QUAD unfolds all of it.',
  schema,
  async create(ctx, p) {
    const s = sundog(ctx);
    const { u } = s;
    const grower = growCrystals({
      count: scaledCount(p.count, ctx.quality.detail, ctx.quality.particles),
      seed: p.seed,
      altitudes: [Math.min(s.o.light.moon, s.o.light.sun), Math.max(s.o.light.moon, s.o.light.sun)],
      lens: s.lens,
      calm: s.o.calm,
      shares: p.shares,
      wobble: p.wobble,
      beyond: p.beyond,
      stray: p.stray,
      distance: p.distance,
      pixels: p.pixels,
      period: p.period,
      aspect: 2560 / 1080,
    });
    let slice = grower.next();
    while (!slice.done) {
      // Growing them takes a while: let a frame through between two slices.
      await new Promise<void>((r) => setTimeout(r, 0));
      slice = grower.next();
    }
    const grown = slice.value;
    const n = grown.count;
    for (let i = 0; i < n; i++) {
      const gain = p.gains[ARCS[Math.floor(grown.extra[i * 4 + 3]!)]!];
      for (let c = 0; c < 3; c++) grown.colors[i * 3 + c]! *= gain;
    }

    const clock = floatUniform(0);
    const glitter = floatUniform(1);
    const pace = floatUniform(1);
    const base = iceOf(s).o.base;
    const time = cast<F>(ctx.uniforms.time);
    const light = s.nodes.dir;

    const cache = new WeakMap<DotNodes, { x: F; h: V2; seen: V3; level: F }>();
    const crystal = (d: DotNodes) => {
      let c = cache.get(d);
      if (!c) {
        const turn = clock.div(d.home.z).add(d.home.y);
        const x = cast<F>(fract(turn).sub(0.5));
        const h = hashNode(d.seed, cast<F>(floor(turn).mod(211)));
        const seen = traceNode(light, cast<V3>(d.extra.xyz), cast<V3>(d.extraB.xyz), cast<F>(mix(float(ICE_RED), float(ICE_VIOLET), d.extraB.w)));
        const arc = floor(d.extra.w);
        const level = arcAtNode(cast<V4>(s.nodes.arcs.element(int(arc))), cast<F>(fract(d.extra.w).div(0.98)));
        c = { x, h, seen, level };
        cache.set(d, c);
      }
      return c;
    };

    const cloud = dotCloud({
      positions: grown.positions.subarray(0, n * 3),
      sizes: grown.sizes.subarray(0, n),
      colors: grown.colors.subarray(0, n * 3),
      extra: grown.extra.subarray(0, n * 4),
      extraB: grown.extraB.subarray(0, n * 4),
      seed: 3,
      bloom: 0.3,
      maxPixels: 14,
      renderOrder: 3,
      name: 'sundog:display:particles',
      position: (d) => {
        const { x, h, seen } = crystal(d);
        const shown = bendNode(seen, light, s.lens);
        // The next crystal of a ring flashes further round it, one of the other arcs close to the last.
        const arc = floor(d.extra.w);
        const ring = max(step(arc, RINGS[0] + 0.5), step(RINGS[1] - 0.5, arc).mul(step(arc, RINGS[1] + 0.5)));
        const a = h.x.sub(0.5).mul(2 * DEG).mul(mix(float(0.3), float(p.wander), ring));
        const w = cast<V3>(normalize(shown.mul(cos(a)).add(cross(light, shown).mul(sin(a))).add(light.mul(dot(light, shown).mul(float(1).sub(cos(a)))))));
        // In the air, never under the ice.
        const reach = min(d.home.x, cameraPosition.y.sub(base).div(max(w.y.negate(), 1e-3)).mul(0.93));
        const at = cameraPosition.add(w.mul(reach));
        // The air carries all of them: a slow sinking, the wind, and eddies that neighbours share.
        const stream = vec3(-p.drift, -p.sink, p.drift * 0.2).add(currents(cast<V3>(at.div(46)), cast<F>(time.mul(0.5))).mul(p.eddies));
        return at.add(stream.mul(x.mul(d.home.z).mul(reach.div(90)))) as never;
      },
      light: (d, at) => {
        const { x, h, seen, level } = crystal(d);
        const w = cast<V3>(normalize(at.sub(cameraPosition)));
        const peak = bell(cast<F>(x.div(p.flash)));
        const own = h.y.mul(h.y).mul(1.1).add(0.45);
        const grey = dot(d.color, vec3(1 / 3, 1 / 3, 1 / 3));
        const ink = mix(vec3(grey, grey, grey), d.color, s.nodes.sun.z);
        const lit = level.mul(peak).mul(own).mul(veilNode(w, s)).mul(opennessNode(w, s.o.calm)).mul(step(0.5, dot(seen, seen)));
        // The treble catches in the crystals.
        const treble = environmentUniforms.music.detail.mul(0.35).add(1);
        return ink.mul(cast<V3>(u.light)).mul(lit).mul(clearFront(at).mul(p.front).add(1)).mul(treble).mul(glitter).mul(p.brightness) as never;
      },
      // Sizes are apparent: the same on screen at any distance. A crystal turned away is not drawn at all.
      scale: (d, at) => {
        const { x, seen, level } = crystal(d);
        const awake = step(0.012, bell(cast<F>(x.div(p.flash))).mul(level)).mul(step(0.5, dot(seen, seen)));
        return clamp(length(at.sub(cameraPosition)), 1, 600).mul(awake) as never;
      },
    });

    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, glitter, pace },
      update(frame) {
        tick(s, ctx, frame);
        clock.value += Math.min(0.1, frame.dt) * Math.max(0, pace.value) * turningOf(ctx.quality.reducedMotion);
      },
      onGameEvent(e) {
        if (e.kind === 'clear') unfold(s, ctx, e.perfectClear ? 4 : e.lines);
      },
      onCall(call) {
        // A gust of crystals: the first steps of the display flare up by themselves.
        if (call.action !== 'burst') return;
        const lines = typeof call.params.steps === 'number' ? call.params.steps : 1;
        const strength = typeof call.params.strength === 'number' ? call.params.strength : 0.7;
        s.director.clear(lines, strength * Math.min(1, ctx.uniforms.worldEvents.value + 0.3));
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, s);
      },
    };
  },
};
