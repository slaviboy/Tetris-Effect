import { Group, InstancedBufferAttribute, NormalBlending, Sprite, SpriteNodeMaterial } from 'three/webgpu';
import { cameraPosition, dot, float, fract, instancedBufferAttribute, length, max, mix, normalize, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { f, releaseVolcano, shouldered, sideOf, sunDir, tick, v2, v3, v4, volcanoOf, type F, type V3, type V4 } from './air';
import { VENTS, inWorld, turned } from './place';

const schema = z.object({
  /** Clouds of gas over each vent, and thin ones over the lava field (at the high setting). */
  each: z.number().int().min(0).max(60).default(15),
  field: z.number().int().min(0).max(80).default(18),
  opacity: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

/** Where the wind blew that morning: over the far side of the fissure. In the world: metres a second. */
const [LEE_X, LEE_Z] = turned(0.62, -0.3);

/** Gas and steam: it rises from the vents, glows over the fountains and drifts away with the wind; a thin haze stands over the streams. */
export const smokeLayer: ComponentFactory<Params> = {
  type: 'eruptionSmoke',
  version: 1,
  description: 'The gas over the vents, lit from below by the fountains, and the haze over fresh lava.',
  schema,
  create(ctx, p) {
    const g = volcanoOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'smoke';
    const density = floatUniform(1);
    const presence = floatUniform(1);
    const rnd = seeded(57);
    const feet = VENTS.map((v) => inWorld(v.x, v.y, v.z));

    /** The light in the gas at a place: the glow of the fountain under it, the lava field's, the sky's and the sun's. */
    const lightAt = (at: V3): V3 => {
      let sum: V3 = v3(mix(c.shade, c.cloud, smoothstep(0, 70, at.y)).mul(0.62));
      feet.forEach(([x, y, z1], i) => {
        const way = v3(vec3(x, y + 5, z1).sub(at));
        const e = f(float([90, 80, 190][i]!).div(dot(way, way).add(120)));
        sum = v3(sum.add(v3(g.above).mul(e)));
      });
      const dir = v3(normalize(at.sub(cameraPosition)));
      const into = f(dot(dir, sunDir(g)).mul(0.5).add(0.5));
      return shouldered(v3(sum.add(c.sun.mul(into.mul(0.1).add(0.05)))), 1.5);
    };

    interface CloudOptions {
      readonly own: Float32Array;
      readonly at: (own: V4) => V3;
      readonly size: (own: V4) => F;
      readonly thick: (own: V4) => F;
      readonly name: string;
      readonly order: number;
    }
    const clouds = (o: CloudOptions): { readonly object: Sprite; dispose(): void } => {
      const count = o.own.length / 4;
      const own = v4(instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(count > 0 ? o.own : new Float32Array(4), 4), 'vec4'));
      const here = o.at(own);
      const m = new SpriteNodeMaterial();
      m.positionNode = here;
      m.scaleNode = o.size(own);
      m.rotationNode = f(own.w.mul(40).add(g.time.mul(own.z.sub(0.5).mul(0.09))));
      const q = v2(uv().sub(0.5).mul(2));
      const boil = v3(vec3(q.mul(1.2).add(vec2(own.w.mul(9), own.z.mul(7))), g.time.mul(0.07).add(own.x.mul(3))));
      const torn = f(bakedNoise(boil).mul(0.8).add(bakedNoise(v3(boil.mul(2.4).add(3.1))).mul(0.44)).add(bakedNoise(v3(boil.mul(5.3).add(1.7))).mul(0.2)));
      const body = f(smoothstep(0.95, 0.02, length(q).add(torn.mul(0.6)).add(0.08)).mul(smoothstep(1, 0.7, length(q))));
      const dir = v3(normalize(here.sub(cameraPosition)));
      const alpha = f(varying(f(o.thick(own).mul(density).mul(presence).mul(mix(float(0.5), 1, sideOf(dir, 5, 14))))).mul(body));
      m.colorNode = vec4(asShown(v3(varying(lightAt(here))).mul(torn.mul(-0.32).add(1).max(0.3)), 1.05), 1);
      m.opacityNode = alpha;
      m.transparent = true;
      m.depthWrite = false;
      m.blending = NormalBlending;
      m.fog = false;
      m.userData.ownNight = true;
      noBloom(m);
      const sprite = new Sprite(m);
      sprite.count = Math.max(1, count);
      sprite.visible = count > 0;
      sprite.frustumCulled = false;
      sprite.renderOrder = o.order;
      sprite.name = `${o.name}:particles`;
      return { object: sprite, dispose: () => m.dispose() };
    };

    // ---- Over the vents: which vent, where in its rise it is, and two chances
    const each = scaledCount(p.each, ctx.quality.detail, ctx.quality.particles);
    const own = new Float32Array(each * VENTS.length * 4);
    for (let i = 0; i < each * VENTS.length; i++) own.set([i % VENTS.length, (Math.floor(i / VENTS.length) + rnd() * 0.7) / Math.max(1, each), rnd(), rnd()], i * 4);
    const LIFE = 34;
    const rise = (o: V4): F => f(fract(o.y.add(g.time.div(LIFE))));
    const plume = clouds({
      own,
      name: 'plume',
      order: 6,
      at: (o) => {
        const t = rise(o);
        const foot = v3(mix(mix(vec3(...feet[0]!), vec3(...feet[1]!), o.x.clamp(0, 1)), vec3(...feet[2]!), o.x.sub(1).clamp(0, 1)));
        // Hot gas shoots up and slows down as it cools; then the wind has it.
        const up = f(t.oneMinus().pow(1.7).oneMinus().mul(118).add(5));
        const gone = f(t.mul(t).mul(0.55).add(t.mul(0.45)).mul(LIFE * 5.2));
        const sway = v3(vec3(bakedNoise(v3(vec3(o.w.mul(7), t.mul(3), g.time.mul(0.03)))), 0, bakedNoise(v3(vec3(o.z.mul(9), t.mul(3), g.time.mul(0.03).add(4))))));
        return v3(foot.add(vec3(gone.mul(LEE_X), up, gone.mul(LEE_Z))).add(sway.mul(t.mul(26).add(2))));
      },
      size: (o) => f(rise(o).pow(0.8).mul(92).add(15).mul(o.w.mul(0.45).add(0.78))),
      thick: (o) => {
        const t = rise(o);
        return f(smoothstep(0, 0.05, t).mul(max(t.oneMinus(), 0).pow(1.25)).mul(p.opacity));
      },
    });
    group.add(plume.object);

    // ---- Over the streams: thin, wide, slow
    const field = scaledCount(p.field, ctx.quality.detail, ctx.quality.particles);
    const places = new Float32Array(field * 4);
    for (let i = 0; i < field; i++) places.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    const haze = clouds({
      own: places,
      name: 'haze',
      order: 5,
      at: (o) => {
        const t = f(fract(o.x.add(g.time.div(46))));
        // Along the field from the foot of the cone to its last lobes, on the side away from the viewer.
        const [a, b] = [inWorld(70, 9, 20), inWorld(-120, 8, 40)];
        const foot = v3(mix(vec3(...a), vec3(...b), o.y));
        return v3(foot.add(vec3(t.sub(0.5).mul(60 * LEE_X), t.mul(16).add(1), t.sub(0.5).mul(60 * LEE_Z).add(o.z.sub(0.5).mul(50)))));
      },
      size: (o) => f(o.w.mul(40).add(46)),
      thick: (o) => {
        const t = f(fract(o.x.add(g.time.div(46))));
        return f(smoothstep(0, 0.2, t).mul(smoothstep(1, 0.5, t)).mul(0.13));
      },
    });
    group.add(haze.object);

    return {
      object: group,
      reactive: { density },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        for (const s of [plume, haze]) s.object.visible = v > 1e-3;
      },
      dispose() {
        plume.dispose();
        haze.dispose();
        releaseVolcano(ctx);
      },
    };
  },
};
