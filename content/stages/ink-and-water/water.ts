import { clamp, exp, float, max, mix, sin, smoothstep, step, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { as, closeSheet, EYE, fieldAt, GLOW, grainAt, mistNode, openSheet, PIXEL, ringNodes, tickSheet, turnNodes, valleyNode, viewOf, WATER, wetNode, type F, type V3 } from './sheet';

/**
 * Ink and Water: the skin of the lake, in short level strokes.
 *
 * A painter hardly paints water: a few fine lines where it moves, and the rest is paper. So the
 * strokes lie everywhere on the lake but nearly all of them are blank at any moment. Slow swells
 * travel through and bring some up in long level patches, a drop's rings raise theirs as they run
 * outwards, and at night the moon lights the ones on its road.
 */

const schema = z.object({
  /** Strokes at High detail. */
  count: z.number().int().min(1).max(80_000).default(18_000),
  /** Azimuths they cover (either side), and distances. */
  az: z.number().min(10).max(90).default(50),
  distance: z.tuple([z.number().positive(), z.number().positive()]).default([34, 330]),
  /** Height and length of a stroke (pixels of a 1080-line picture). */
  stroke: z.tuple([z.number().positive(), z.number().positive()]).default([1.5, 11]),
  /** Share of the strokes the swells bring up, 0..1, and how fast the swells travel. */
  shown: z.number().min(0).max(1).default(0.24),
  speed: z.number().min(0).default(1),
  /** Ink by day, light by night, the moon's glitter, the rings. */
  ink: z.number().min(0).max(2).default(0.34),
  glow: z.number().min(0).default(0.16),
  moon: z.number().min(0).default(0.85),
  rings: z.number().min(0).default(1),
  seed: z.number().int().default(9),
});
type Params = z.infer<typeof schema>;

export const inkWater: ComponentFactory<Params> = {
  type: 'inkWater',
  version: 1,
  description: 'The skin of the lake in short level strokes: slow swells, rings running out from the drops, and the moon broken on the water.',
  schema,
  create(ctx, p) {
    const s = openSheet(ctx);
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const rand = seeded(p.seed * 53);
    const n = Math.max(1, count);
    const positions = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const [d0, d1] = p.distance;
    for (let i = 0; i < n; i++) {
      // Even on the picture: elevation is spread evenly between the shores, so distances crowd near.
      const t = rand();
      const tan = (EYE.y - WATER) / d1 + ((EYE.y - WATER) / d0 - (EYE.y - WATER) / d1) * t;
      const d = (EYE.y - WATER) / tan;
      const az = (rand() * 2 - 1) * p.az * (Math.PI / 180);
      positions.set([EYE.x + Math.sin(az) * d, WATER + 0.02, EYE.z - Math.cos(az) * d], i * 3);
      sizes[i] = d * PIXEL * p.stroke[0] * (0.7 + rand() * 0.7);
      extra.set([d * PIXEL * p.stroke[1] * (0.35 + Math.pow(rand(), 1.6) * 1.3), rand(), d, rand()], i * 4);
    }
    const glow = floatUniform(1);
    const ripple = floatUniform(1);
    const swell = floatUniform(1);
    const glint = floatUniform(1);
    const time = frameUniforms.time;
    const calm = ctx.quality.reducedMotion ? 0.35 : 1;
    const clock = s.u.waterClock.mul(p.speed);

    const nodes = (d: DotNodes) => {
      const view = viewOf(d.home);
      const field = fieldAt(s, view.az, view.el);
      const dark = valleyNode(s, view.az, view.el, as<F>(float(EYE.z).sub(d.home.z)));
      const turn = turnNodes(s, as<F>(field.x), 0.05);
      const mist = mistNode(s, view.az, view.el, as<F>(d.extra.z.negate().div(190).add(1.9)), 0.3);
      const rings = ringNodes(s, as<F>(d.home.x), as<F>(d.home.z));
      // Two swells crossing at a slant: patches of strokes come up where they meet.
      const a = grainAt(s, as<F>(d.home.x.div(150).add(clock.mul(0.011))), as<F>(d.home.z.div(58).add(clock.mul(0.017)))).x;
      const b = grainAt(s, as<F>(d.home.x.div(61).sub(clock.mul(0.019))), as<F>(d.home.z.div(23).add(clock.mul(0.029)))).y;
      const height = a.mul(0.55).add(b.mul(0.45));
      const level = float(0.5 + (0.5 - p.shown) * 0.36);
      const up = smoothstep(level, level.add(0.11), height.add(swell.sub(1).mul(0.12))).mul(float(1).sub(mist.mul(0.8)));
      const ring = max(rings.slope, 0).pow(1.35).mul(p.rings).mul(ripple);
      return { view, dark, turn, mist, rings, up: as<F>(up), ring: as<F>(ring), height: as<F>(height) };
    };
    let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
    const of = (d: DotNodes) => {
      if (last?.d !== d) last = { d, n: nodes(d) };
      return last.n;
    };
    const layers = (d: DotNodes) => {
      const m = of(d);
      const valley = smoothstep(0.35, 0.8, m.dark);
      const wet = wetNode(s, as<F>(d.extra.z));
      const own = d.extra.w.mul(0.6).add(0.4);
      const ink = m.up.mul(p.ink).mul(own).add(m.ring.mul(0.75)).mul(m.turn.ink).mul(float(1).sub(valley)).mul(wet.mul(0.4).add(1));
      // The moon's road: strokes under it light up as the water tilts, each for a moment.
      const near = smoothstep(80, 36, d.extra.z);
      const road = exp(m.view.az.sub(s.look.moonAz).div(near.mul(2.2).add(1.5)).pow(2).negate());
      const tilt = sin(time.mul(d.extra.y.mul(1.4).add(0.9)).add(d.extra.w.mul(50))).mul(0.5).add(0.5);
      const flash = smoothstep(0.55, 1, tilt.mul(0.62).add(m.height.mul(0.62))).mul(road).mul(p.moon).mul(glint);
      const light = m.up
        .mul(own)
        .mul(p.glow)
        .add(m.ring.mul(0.6))
        .add(flash)
        .mul(glow)
        .mul(m.turn.night.max(valley.mul(0.3)))
        .mul(float(1).sub(m.dark.mul(0.66)))
        .mul(clearFront(d.home).mul(float(1).sub(m.dark)).mul(0.5).add(1));
      // By day the road is where the strokes are missing.
      const blank = float(1).sub(road.mul(0.75).mul(m.turn.ink));
      return { cover: as<F>(ink.mul(blank).clamp(0, 1)), shine: as<F>(light.div(GLOW).clamp(0, 1)) };
    };
    let laid: { d: DotNodes; n: ReturnType<typeof layers> } | null = null;
    const layersOf = (d: DotNodes) => {
      if (laid?.d !== d) laid = { d, n: layers(d) };
      return laid.n;
    };

    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      seed: 31,
      blend: 'normal',
      minPixels: 1,
      haze: { color: '#000000', density: 1e-6 },
      name: 'ink:lake',
      renderOrder: -16,
      position: (d) => {
        const m = of(d);
        const pixel = d.extra.z.mul(PIXEL);
        const slide = sin(clock.mul(0.35).add(d.extra.y.mul(6.3))).mul(pixel).mul(5 * calm);
        const lift = m.rings.slope.mul(0.16).mul(ripple).add(m.height.sub(0.5).mul(0.25)).mul(clearFrontMotion(d.home).add(1));
        return as<V3>(d.home.add(vec3(slide, lift, 0)));
      },
      scale: (d) => {
        const { cover, shine } = layersOf(d);
        return as<F>(step(8e-4, cover.add(shine)).mul(of(d).ring.mul(0.5).add(1)));
      },
      stretch: (d) => as<V3>(vec3(d.extra.x.mul(of(d).up.mul(0.6).add(0.55)), 0, 0)),
      light: (d) => {
        const { cover, shine } = layersOf(d);
        const ink = mix(s.tones.near, s.tones.far, smoothstep(50, 200, d.extra.z).mul(0.8).add(0.2));
        const pale = mix(s.tones.moonlit, s.tones.distant, smoothstep(4, 0, of(d).view.az.sub(s.look.moonAz).abs()).mul(-0.6).add(0.8));
        return as<V3>(ink.mul(cover).add(pale.mul(shine).mul(GLOW)).div(max(cover.add(shine), 1e-4)));
      },
      opacity: (d) => {
        const { cover, shine } = layersOf(d);
        return as<F>(clamp(cover.add(shine), 0, 1));
      },
    });
    return {
      object: cloud.object,
      reactive: { glow, ripple, swell, glint, density: cloud.reactive.density },
      update(frame) {
        tickSheet(s, ctx, frame);
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        closeSheet(ctx, s);
      },
    };
  },
};
