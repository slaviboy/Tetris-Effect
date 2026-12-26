import { AdditiveBlending, BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending } from 'three/webgpu';
import { attribute, cross, exp, float, floor, fract, length, max, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { FLAME, calm, cityOf, f, releaseCity, seenAt, tick, v3, v4, type F } from './air';
import { FIRES, METRE, UP, inWorld } from './place';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** How thick the smoke is. */
  thick: z.number().min(0).max(3).default(1),
});
type Params = z.infer<typeof schema>;

/** Puffs of a pillar of smoke, and sparks over a basket of fire. */
const [PUFFS, SPARKS] = [18, 44];
/** How high smoke rises before it is gone (metres), and seconds it takes. */
const [RISES, LIVES] = [11, 11];

function sheets(many: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = many;
  return g;
}

/** Thin smoke over the great baskets of fire, and the sparks that fly up when they flare. */
export const smokeLayer: ComponentFactory<Params> = {
  type: 'romeSmoke',
  version: 1,
  description: 'Thin smoke over the altars, lit from below; sparks fly up when their fires flare.',
  schema,
  create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const thick = floatUniform(p.thick);
    const presence = floatUniform(1);
    const altars = FIRES.filter((o) => o.kind === 'altars');
    const share = ctx.quality.detail === 'low' ? 0.5 : 1;
    const c = g.light.color;
    const root = new Group();
    root.name = 'smoke';
    root.position.set(...inWorld(0, 0, 0));
    root.scale.setScalar(METRE);
    /** From the place's own metres, across and up as the eye sees it. */
    const spread = (at: ReturnType<typeof v3>, size: F): ReturnType<typeof v3> => {
      const toEye = v3(normalize(vec3(0, UP, 0).sub(at)));
      const right = v3(normalize(cross(vec3(0, 1, 0), toEye)));
      return v3(at.add(right.mul(positionGeometry.x.mul(size))).add(v3(cross(toEye, right)).mul(positionGeometry.y.mul(size))));
    };
    const seen = seenAt(v3(positionWorld));

    // ---- Smoke
    const puffs = Math.round(PUFFS * share);
    const pillars = sheets(altars.length * puffs);
    pillars.setAttribute('puff', new InstancedBufferAttribute(Float32Array.from(altars.flatMap((o, k) => Array.from({ length: puffs }, (_, i) => [o.at[0], o.at[1] + 0.9, o.at[2], i / puffs + k * 0.37]).flat())), 4));
    const puff = v4(attribute<'vec4'>('puff', 'vec4'));
    const age = f(fract(g.time.div(LIVES).add(puff.w)));
    // Every puff that sets out is another one.
    const seed = f(floor(g.time.div(LIVES).add(puff.w)).mul(7.31).add(puff.w.mul(91.7)));
    const rises = f(age.pow(0.82).mul(RISES));
    const blown = f(age.pow(1.5).mul(g.wind.mul(7).add(1.2)));
    const curl = v3(vec3(bakedNoise(v3(vec3(rises.mul(0.34).sub(g.time.mul(0.21)), puff.x, 1.3))), 0, bakedNoise(v3(vec3(rises.mul(0.34).sub(g.time.mul(0.21)), puff.x.add(9), 6.1)))).mul(age.mul(2.4)));
    const at = v3(puff.xyz.add(vec3(blown, rises, blown.mul(-0.3))).add(curl));
    const smoke = new MeshBasicNodeMaterial();
    smoke.positionNode = spread(at, f(age.mul(1.9).add(0.42)));
    const [q, va, vs, vh] = [varying(vec2(positionGeometry.xy)), f(varying(age)), f(varying(seed)), f(varying(rises))];
    const torn = f(bakedNoise(v3(vec3(q.x.mul(1.3).add(vs), q.y.mul(1.3).sub(g.time.mul(0.16)), vs.mul(1.7)))).add(bakedNoise(v3(vec3(q.x.mul(2.9).add(vs), q.y.mul(2.9), vs.mul(3.1).add(g.time.mul(0.1))))).mul(0.5)));
    const body = f(smoothstep(1, 0.1, f(length(q)).add(torn.mul(0.55))));
    const burns = f(g.altars.mul(0.7).add(0.3).min(1.6));
    const cover = f(body.mul(smoothstep(0, 0.1, va)).mul(va.oneMinus().pow(1.5)).mul(0.17).mul(burns).mul(thick).mul(calm(seen.dir, 0.35)));
    const lit = v3(c.sky.mul(0.62).add(c.moon.mul(0.5)).add(c.sun.mul(smoothstep(-0.5, 2.5, g.sunUp)).mul(0.32)).add(vec3(...FLAME).mul(g.altars.mul(exp(vh.div(-1.9))).mul(0.95))));
    smoke.colorNode = vec4(asShown(v3(lit.mul(0.8).mul(brightness)), 1).mul(presence), cover.mul(presence));
    smoke.transparent = true;
    smoke.depthWrite = false;
    smoke.blending = NormalBlending;
    smoke.fog = false;
    smoke.userData.ownNight = true;
    noBloom(smoke);
    const plumes = new Mesh(pillars, smoke);
    plumes.name = 'smoke:particles';
    plumes.frustumCulled = false;
    plumes.renderOrder = 5;
    root.add(plumes);

    // ---- Sparks: one leaves now and then, a swarm of them when a fire flares
    const swarm = Math.round(SPARKS * share * Math.min(1, ctx.quality.particles));
    const sparks = sheets(altars.length * swarm);
    sparks.setAttribute('spark', new InstancedBufferAttribute(Float32Array.from(altars.flatMap((o, k) => Array.from({ length: swarm }, (_, i) => [o.at[0], o.at[1] + 0.35, o.at[2], (i * 0.618 + k * 0.29) % 1]).flat())), 4));
    const spark = v4(attribute<'vec4'>('spark', 'vec4'));
    const life = f(spark.w.mul(1.3).add(1.5));
    const turn = f(g.time.div(life).add(spark.w.mul(17)));
    const [old, own] = [f(fract(turn)), f(floor(turn).mul(3.77).add(spark.w.mul(43)))];
    const high = f(old.mul(own.mul(1.9).fract().mul(4.6).add(2.2)));
    const wander = (n: number): F => f(bakedNoise(v3(vec3(high.mul(0.55).sub(g.time.mul(0.4)), own.mul(0.71), n))));
    const flies = v3(spark.xyz.add(vec3(wander(1.7).mul(old).mul(2.6).add(own.mul(5.3).fract().sub(0.5).mul(0.9)).add(old.pow(1.4).mul(g.wind.mul(4).add(0.4))), high, wander(8.2).mul(old).mul(2.6))));
    // How many of them there are follows the fire.
    const chosen = f(smoothstep(0, 0.06, g.altars.sub(1).mul(0.62).add(0.09).sub(own.mul(11.1).fract())));
    const glows = f(old.oneMinus().pow(1.3).mul(smoothstep(0, 0.05, old)).mul(sin(g.time.mul(23).add(own.mul(9))).mul(0.25).add(0.8)).mul(chosen).mul(smoothstep(0.02, 0.2, g.altars)));
    const ember = new MeshBasicNodeMaterial();
    ember.positionNode = spread(flies, f(chosen.mul(0.055).mul(old.oneMinus().mul(0.5).add(0.5)).add(0.0001)));
    const near = f(exp(f(length(varying(vec2(positionGeometry.xy)))).pow(2).mul(-3.2)).sub(0.04).max(0));
    const light = v3(mix(vec3(1, 0.34, 0.06), vec3(1, 0.72, 0.3), f(varying(glows)).clamp(0, 1)).mul(near).mul(max(f(varying(glows)), 0)).mul(3.4).mul(calm(seen.dir, 0.4)).mul(brightness).mul(presence));
    ember.colorNode = vec4(light, 1);
    ember.mrtNode = mrt({ emissive: vec4(light.mul(0.6), float(1)) });
    ember.transparent = true;
    ember.depthWrite = false;
    ember.blending = AdditiveBlending;
    ember.fog = false;
    ember.userData.ownNight = true;
    const flying = new Mesh(sparks, ember);
    flying.name = 'sparks:particles';
    flying.frustumCulled = false;
    flying.renderOrder = 7;
    root.add(flying);
    g.notMirrored.push(root);

    return {
      object: root,
      reactive: { brightness, thick },
      update(frame) {
        tick(ctx, g, frame);
        flying.visible = !g.reduced && g.altars.value > 0.02;
      },
      setPresence(v) {
        presence.value = v;
        root.visible = v > 1e-3;
      },
      dispose() {
        g.notMirrored.splice(g.notMirrored.indexOf(root), 1);
        for (const s of [pillars, sparks]) s.dispose();
        for (const m of [smoke, ember]) m.dispose();
        releaseCity(ctx);
      },
    };
  },
};
