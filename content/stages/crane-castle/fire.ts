import { AddEquation, AdditiveBlending, BufferAttribute, CustomBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector4 } from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, exp, float, floor, fract, length, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, sqrt, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, placeOf, releaseAir, v2, v3, v4, type F, type V3 } from './air';
import { FLAME, calmNode, fromEye, shows, toWorld } from './nodes';
import { CORNER, FIRE, NEAR, seen } from './place';

const schema = z.object({
  /** The light of the flames and of the sparks. */
  light: z.number().min(0).default(1),
  /** Metres the fire is tall when nothing disturbs it. */
  tall: z.number().positive().default(0.72),
});
type Params = z.infer<typeof schema>;

/** Landings whose sparks are in the air at once, sparks of one of them, and those that rise all the time. */
const [BURSTS, SPARKS, IDLE] = [5, 30, 14];
/** The tongues it is made of: to the right and away from the middle (metres), how tall, a number of its own. */
const TONGUES = [
  [0, 0.05, 1, 3.1],
  [-0.12, 0, 0.74, 11.7],
  [0.13, -0.02, 0.68, 23.9],
] as const;

/** Where the wood burns: metres from the eye, a hand below the rim of the basket. */
export const HEARTH = seen(FIRE.east, FIRE.north, CORNER.high + FIRE.tall - 0.24);

/** One sheet, drawn as often as wanted: corners from -1 to 1. */
function sheets(many: number, rows = 1): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  const [corner, index]: [number[], number[]] = [[], []];
  for (let r = 0; r <= rows; r++) for (const x of [-1, 1]) corner.push(x, (r / rows) * 2 - 1, 0);
  for (let r = 0; r < rows; r++) index.push(r * 2, r * 2 + 1, r * 2 + 2, r * 2 + 2, r * 2 + 1, r * 2 + 3);
  g.setAttribute('position', new BufferAttribute(Float32Array.from(corner), 3));
  g.setIndex(index);
  g.instanceCount = many;
  return g;
}

/** The fire in the guard's basket: it leaps up at every landing, and lights him. */
export const fireLayer: ComponentFactory<Params> = {
  type: 'craneFire',
  version: 1,
  description: 'The guard\'s fire in its iron basket: at every landing it leaps up, throws sparks and lights the samurai who stands beside it.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const map = await placeOf(ctx, air, 'near');
    const own = { light: floatUniform(p.light), presence: floatUniform(1) };
    const t = f(u.time);
    const fragment = fromEye(v3(positionWorld));
    const look = v3(normalize(positionWorld.sub(cameraPosition)));
    const root = new Group();
    root.name = 'fire';
    const day = f(smoothstep(0.55, 0.95, u.hour));
    // The bars of the basket on this side stand before it.
    const barred = f(shows(map, NEAR, fragment, 0.13));

    // ---- Flames
    const burning = sheets(TONGUES.length, 6);
    burning.setAttribute('tongue', new InstancedBufferAttribute(Float32Array.from(TONGUES.flat()), 4));
    const tongue = v4(attribute<'vec4'>('tongue', 'vec4'));
    const seed = f(tongue.w);
    const burns = f(f(u.blaze).mul(f(u.amount.watch).mul(0.4).add(0.6)).mul(bakedNoise(v3(vec3(t.mul(1.7), seed, 2.2))).mul(0.3).add(1)));
    // The sheet reaches further than the flame, for the light in the air round it: across -2.6..2.6, up -1.4..2.6 of its height.
    const [x, y] = [f(positionGeometry.x.mul(2.6)), f(positionGeometry.y.mul(2).add(0.6))];
    const foot = toWorld(v3(vec3(...HEARTH).add(vec3(tongue.x, 0, tongue.y.negate()))));
    const toEye = v3(normalize(v3(cameraPosition).sub(foot).mul(vec3(1, 0, 1))));
    const right = v3(normalize(cross(vec3(0, 1, 0), toEye)));
    const tall = f(tongue.z.mul(p.tall * 2).mul(burns.max(0).pow(0.62)));
    const wide = f(tall.mul(0.4).mul(mix(float(1), 0.86, u.leap.clamp(0, 1))));
    // It leans with the wind, to the left, away from him.
    const upTo = f(y.clamp(0, 1.15));
    const lean = f(f(u.wind).mul(-0.5).add(bakedNoise(v3(vec3(t.mul(0.8), seed, y.mul(0.7)))).mul(0.24)).mul(upTo.mul(upTo)).mul(0.5));
    const fire = new MeshBasicNodeMaterial();
    fire.name = 'fire of the guard';
    fire.positionNode = foot.add(right.mul(x.mul(wide).add(lean.mul(tall)))).add(vec3(0, 1, 0).mul(y.mul(tall)));
    const [a, b, vs] = [varying(x), varying(y), varying(seed)] as [F, F, F];
    // Tongues that rise, tear and go out: tall and narrow, three sizes of them, the smaller the faster.
    const slow = f(bakedNoise(v3(vec3(a.mul(0.8).add(vs), b.mul(0.9).sub(t.mul(1.35)), vs.mul(2.3).add(t.mul(0.2))))));
    const off = f(a.add(slow.mul(b.max(0).mul(0.95).add(0.12))));
    const quick = f(bakedNoise(v3(vec3(off.mul(2.5).add(vs.mul(3)), b.mul(1.05).sub(t.mul(2)), vs.add(t.mul(0.5))))));
    const fine = f(bakedNoise(v3(vec3(off.mul(6.2).add(vs.mul(5)).add(quick.mul(0.8)), b.mul(2.6).sub(t.mul(4)), vs.add(3).add(t.mul(0.9))))));
    // Round at its foot, pointed at its top.
    const belly = f(b.sub(0.24).div(0.33));
    const width = f(mix(sqrt(belly.mul(belly).oneMinus().max(0)), b.oneMinus().max(0).div(0.76).pow(0.55), smoothstep(0.22, 0.26, b)).add(0.001));
    const d = f(abs(off).div(width));
    const inner = f(d.mul(d).oneMinus().sub(quick.mul(1.5).add(fine.mul(0.8)).add(0.36).mul(b.max(0).add(0.08)).mul(1.35)).sub(b.max(0).pow(4).mul(0.55)));
    const heat = f(smoothstep(0, 1, inner.sub(quick.mul(0.5)).sub(fine.mul(0.55)).sub(b.max(0).mul(0.16))));
    // Under its foot there is nothing.
    const stands = f(smoothstep(-0.09, -0.04, b));
    const body = f(smoothstep(0, 0.34, inner).mul(stands));
    // Deep orange where it is thin and at its tips, yellow only in its heart; before a bright sky its edges are not as red.
    const torn = v3(mix(mix(vec3(0.82, 0.1, 0.01), vec3(1, 0.4, 0.05), day), vec3(1, 0.36, 0.04), smoothstep(0.05, 0.45, heat)));
    const color = v3(mix(torn, vec3(1.05, 0.7, 0.22), smoothstep(0.42, 1, heat).mul(smoothstep(0.3, 0.95, b).oneMinus().mul(0.85).add(0.15))));
    // By day one sees through it where it is thin.
    const thin = f(mix(float(1), heat.mul(0.62).add(0.34), day));
    // The air round it glows at night.
    const glow = f(exp(length(vec3(a.mul(0.72), b.sub(0.42).mul(0.95), 0)).mul(-2.1)).sub(0.018).max(0).mul(0.24).mul(day.mul(-0.8).add(1)));
    const kept = f(barred.mul(own.presence));
    const shine = v3(color.mul(body).mul(thin).add(vec3(...FLAME).mul(glow)).mul(kept).mul(calmNode(air, look)).mul(own.light));
    // Each of the tongues hides some of the one behind it, so that together they grow no paler.
    const solid = f(mix(smoothstep(0.1, 0.6, inner).mul(stands).mul(0.72), body.mul(thin).mul(0.9), day).mul(kept));
    fire.colorNode = vec4(shine, solid);
    fire.mrtNode = mrt({ emissive: vec4(shine.mul(0.4), solid) });
    fire.blending = CustomBlending;
    fire.blendEquation = AddEquation;
    fire.blendSrc = OneFactor;
    fire.blendDst = OneMinusSrcAlphaFactor;
    const flames = new Mesh(burning, fire);
    flames.name = 'flames:particles';
    flames.renderOrder = -7;

    // ---- Sparks: a few all the time, a swarm of them at every landing
    const share = (ctx.quality.detail === 'low' ? 0.5 : 1) * Math.min(1, ctx.quality.particles);
    const [idle, each] = [Math.round(IDLE * share), Math.round(SPARKS * share)];
    const bursts = Array.from({ length: BURSTS }, () => new Vector4(-1e3, 0, 0, 0));
    const told = uniformArray(bursts, 'vec4');
    const now = uniform(0);
    const many = idle + BURSTS * each;
    const swarm = sheets(many);
    const rand = seeded(17);
    const lots = new Float32Array(many * 4);
    const more = new Float32Array(many * 2);
    for (let i = 0; i < many; i++) {
      const [turn, out] = [rand() * Math.PI * 2, Math.sqrt(rand()) * 0.2];
      lots.set([Math.cos(turn) * out, Math.sin(turn) * out, rand(), rand()], i * 4);
      // Which landing it belongs to (-1: none), and how soon after it a spark goes: the first ones for every landing, the last ones only for a drop from the top.
      more.set(i < idle ? [-1, rand()] : [Math.floor((i - idle) / each), (((i - idle) % each) + 0.5) / each], i * 2);
    }
    swarm.setAttribute('spark', new InstancedBufferAttribute(lots, 4));
    swarm.setAttribute('sparkOf', new InstancedBufferAttribute(more, 2));
    const spark = v4(attribute<'vec4'>('spark', 'vec4'));
    const of = v2(attribute<'vec2'>('sparkOf', 'vec2'));
    const alone = f(of.x.lessThan(-0.5).select(1, 0));
    const life = f(spark.z.mul(1.3).add(1.1));
    // One that rises by itself begins again and again, each time another way.
    const turns = f(now.div(life.mul(1.7)).add(spark.w.mul(17)));
    const lot = f(mix(spark.w, fract(floor(turns).mul(0.377).add(spark.w)), alone));
    const burst = v4(told.element(of.x.max(0).toInt()));
    const age = f(mix(now.sub(burst.x).sub(of.y.mul(0.28)), fract(turns).mul(life.mul(1.7)), alone));
    const gone = f(age.div(life).clamp(0, 1));
    const chosen = f(mix(smoothstep(0, 0.12, burst.y.sub(of.y.mul(0.95))), float(0.55), alone).mul(smoothstep(0, 0.02, age)).mul(gone.lessThan(0.999).select(1, 0)));
    const high = f(gone.pow(0.8).mul(lot.mul(1.7).add(0.7)).mul(life).mul(mix(float(1), 0.72, alone)));
    const stray = (n: number): F => f(bakedNoise(v3(vec3(high.mul(0.8).sub(now.mul(0.3)), lot.mul(9.1).add(spark.z), n))));
    const flies = v3(vec3(...HEARTH).add(vec3(spark.x.add(stray(1.7).mul(gone).mul(0.9)).sub(high.mul(f(u.wind).mul(0.42).add(0.05))), high.add(0.18), spark.y.add(stray(8.2).mul(gone).mul(0.7)))));
    const glows = f(gone.oneMinus().pow(1.1).mul(sin(now.mul(23).add(lot.mul(39))).mul(0.25).add(0.8)).mul(chosen));
    const ember = new MeshBasicNodeMaterial();
    ember.name = 'sparks of the fire';
    const size = f(chosen.mul(0.0155).mul(gone.oneMinus().mul(0.5).add(0.55)).add(0.00002));
    const middle = toWorld(flies);
    const back = v3(normalize(v3(cameraPosition).sub(middle)));
    const side = v3(normalize(cross(vec3(0, 1, 0), back)));
    ember.positionNode = middle.add(side.mul(positionGeometry.x.mul(size).mul(2))).add(v3(cross(back, side)).mul(positionGeometry.y.mul(size).mul(2)));
    const round = f(exp(f(length(varying(vec2(positionGeometry.xy)))).pow(2).mul(-3.2)).sub(0.04).max(0));
    const spends = f(varying(glows));
    const light: V3 = v3(mix(vec3(1, 0.24, 0.03), vec3(1, 0.52, 0.14), spends.clamp(0, 1)).mul(round).mul(spends.max(0)).mul(day.mul(-1.2).add(1.7)).mul(barred).mul(calmNode(air, look)).mul(own.light).mul(own.presence));
    ember.colorNode = vec4(light, 1);
    ember.mrtNode = mrt({ emissive: vec4(light.mul(0.5), float(1)) });
    ember.blending = AdditiveBlending;
    const sparks = new Mesh(swarm, ember);
    sparks.name = 'sparks:particles';
    sparks.renderOrder = -6;
    for (const m of [fire, ember]) {
      m.transparent = true;
      m.depthWrite = false;
      m.fog = false;
      m.userData.ownNight = true;
    }
    for (const mesh of [flames, sparks]) {
      mesh.frustumCulled = false;
      root.add(mesh);
    }
    let next = 0;
    const throwUp = (strength: number): void => {
      bursts[next]!.set(now.value + 0.05, strength, 0, 0);
      next = (next + 1) % BURSTS;
    };

    return {
      object: root,
      reactive: { light: own.light },
      update(frame) {
        now.value += Math.min(0.1, Math.max(0, frame.dt));
        sparks.visible = !ctx.quality.reducedMotion;
      },
      onGameEvent(event) {
        if (event.kind === 'lock') throwUp(0.3);
        else if (event.kind === 'hardDrop') throwUp(0.35 + 0.65 * Math.min(1, event.rows / 14));
      },
      setPresence(v) {
        own.presence.value = v;
        root.visible = v > 1e-3;
      },
      dispose() {
        burning.dispose();
        swarm.dispose();
        fire.dispose();
        ember.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
