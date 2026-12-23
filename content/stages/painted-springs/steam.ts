import { AdditiveBlending, Group, InstancedBufferAttribute, NormalBlending, Sprite, SpriteNodeMaterial, Vector4 } from 'three/webgpu';
import { cameraPosition, clamp, cos, exp, float, floor, fract, instancedBufferAttribute, length, mix, sin, sqrt, step, texture, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, floatUniform, noBloom, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { DEG, lerp } from './basin';
import { inAir } from './ground';
import { zHours } from './hours';
import { asSeen, calmNode, down, element, f, heatNode, rampNode, throwNode, up, v2, v3, v4, type F, type V3 } from './nodes';
import { poolShares } from './pools';
import { joinSprings, leaveSprings, REDUCED } from './shared';
import type { FieldSample } from './thermal';

/**
 * Steam, as soft banks of cloud: a breath that lies on the warm pools and lifts off them, and the
 * billows a geyser throws up round its jet. White where the sun falls on it, blue in its own shade,
 * and near the water it takes the colour of the ring it left. By night the moon shows a little of
 * it, and it glows with the heat it carries, gold where it leaves the water and violet where it is
 * lost; that glow is light, so it is drawn a second time, added to what is there. The dots (heat.ts, geysers.ts) are its drops; this is what they float in. Late in
 * the run, when the cold morning air is lit, the springs of the whole plateau show: a row of far
 * columns stands along its foot.
 */
const schema = z.object({
  /** Banks over the pools, and over the geysers (all together). */
  pools: z.number().int().min(0).max(400).default(118),
  geysers: z.number().int().min(0).max(300).default(96),
  /** Opacity of a bank over the pools and of a billow at its thickest. */
  opacity: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0.155, 0.44]),
  /** Size of a bank over the great spring when it leaves the water and when it is gone, units. */
  size: z.tuple([z.number().positive(), z.number().positive()]).default([9, 27]),
  /** How high it lifts, and the seconds it lasts; and the longest a billow round a jet lasts (then only its spray is left). */
  height: z.number().positive().default(24),
  seconds: z.number().positive().default(17),
  billow: z.number().positive().default(6.4),
  /** Share of the jet's height that the lowest and the highest billow reach (above them there is only spray). */
  rise: z.tuple([z.number().min(0).max(1.5), z.number().min(0).max(1.5)]).default([0.22, 0.74]),
  /** Its sunlit and its shaded side through the hours. */
  lit: zHours('#39456f', '#b79ab6', '#ffffff'),
  shaded: zHours('#171f3d', '#655d8c', '#93adc9'),
  /** How much of the colour below it takes near the water by day. */
  tint: z.number().min(0).max(1).default(0.6),
  /** By night: the light of a bank with the heat of boiling water, and how fast it cools on its way (1 = evenly). */
  warmth: z.number().min(0).default(0.2),
  cooling: z.number().positive().default(1.3),
  /** How ragged the edges are. */
  ragged: z.number().min(0).max(1).default(0.62),
  /** Far columns over springs too distant to see: each [x, z, height]; banks in a column, the share of the run at which they come out, and their opacity. */
  far: z
    .object({
      at: z.array(z.tuple([z.number(), z.number(), z.number().positive()])).max(16).default([[-268, -222, 46], [-196, -262, 34], [-330, -330, 62], [-172, -372, 44], [196, -250, 38], [262, -306, 58], [168, -372, 36]]),
      banks: z.number().int().min(1).max(40).default(16),
      from: z.number().min(0).max(1).default(0.8),
      opacity: z.number().min(0).max(1).default(0.36),
    })
    .prefault({}),
});
type Params = z.infer<typeof schema>;

export const springsSteam: ComponentFactory<Params> = {
  type: 'springsSteam',
  version: 1,
  description: 'Banks of steam lifting off the pools and billowing round the geysers, tinted near the water by the colour below.',
  schema,
  create(ctx, p) {
    const springs = joinSprings(ctx);
    const { basin, thermal, field, u, params } = springs;
    const reduced = ctx.quality.reducedMotion;
    const pace = reduced ? REDUCED.pace : 1;
    const detail = ctx.quality.detail === 'low' ? 0.45 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const time = f(ctx.uniforms.time);
    const presence = floatUniform(1);
    const density = floatUniform(1);
    const run = floatUniform(60);
    const lift = floatUniform(1);
    const rand = seeded(2203);
    const s: FieldSample = { t: 0, grain: 0, wet: 0, cover: 0 };

    // Where each bank starts and what it is: [x, y, z, temperature], [height, seconds, phase, size], [wind x, wind z, geyser or −1, number].
    /** Last number of the third: 0 and up a geyser, −1 a pool, −2 a far column. */
    interface Bank { a: [number, number, number, number]; b: [number, number, number, number]; c: [number, number, number, number]; far: number }
    const banks: Bank[] = [];
    const shares = poolShares(basin.pools);
    const great = basin.pools[0]?.radius ?? 1;
    basin.pools.forEach((q, i) => {
      const n = Math.max(3, Math.round(p.pools * detail * (shares[i] as number)));
      const size = (q.radius / great) ** 0.62;
      const wind = springs.windAt(q.x, q.z);
      for (let k = 0; k < n; k++) {
        const a = rand() * Math.PI * 2;
        const rho = Math.sqrt(rand()) * 0.86;
        field.sample(a - q.turn * DEG, rho, s);
        // Hot water steams more; a cooler place sends up less and lower.
        const heat = s.t * q.heat;
        const x = q.x + Math.cos(a) * rho * q.radius;
        const zz = q.z + Math.sin(a) * rho * q.radius;
        banks.push({ a: [x, q.level + 0.6, zz, heat], b: [p.height * size * lerp(0.4, 1.1, heat), p.seconds * (0.8 + rand() * 0.5), rand(), size * (0.75 + rand() * 0.5)], c: [wind.x, wind.z, -1, rand()], far: zz });
      }
    });
    const billows = [0.38, 0.24, 0.26, 0.12];
    basin.vents.forEach((v, g) => {
      const n = Math.round(p.geysers * detail * (billows[g] ?? 0.1));
      const wind = springs.windAt(v.x, v.z);
      for (let k = 0; k < n; k++) banks.push({ a: [v.x, v.y, v.z, 1], b: [v.height, Math.min(p.billow, params.spray, 3 + v.height * 0.08), (k + rand() * 0.6) / n, 0.7 + rand() * 0.6], c: [wind.x, wind.z, g, rand()], far: v.z });
    });
    for (const [x, zz, high] of p.far.at) {
      const wind = springs.windAt(x, zz);
      const n = Math.max(2, Math.round(p.far.banks * detail));
      const y = basin.height(x, zz);
      const seconds = p.seconds * 2.4;
      for (let k = 0; k < n; k++) banks.push({ a: [x, y, zz, 0.5], b: [high, seconds, (k + rand() * 0.4) / n, (high / 46) * (0.85 + rand() * 0.5)], c: [wind.x * 0.2, wind.z * 0.2, -2, rand()], far: zz });
    }
    // Drawn from the far ones to the near ones.
    banks.sort((x, y) => x.far - y.far);
    const n = Math.max(1, banks.length);
    const pack = (of: (b: Bank) => readonly number[]): Float32Array => {
      const out = new Float32Array(n * 4);
      banks.forEach((b, i) => out.set(of(b), i * 4));
      return out;
    };
    const attr = (data: Float32Array) => v4(instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(data, 4), 'vec4'));
    const a = attr(pack((b) => b.a));
    const b = attr(pack((b_) => b_.b));
    const c = attr(pack((b_) => b_.c));
    const leans = uniformArray(basin.vents.map((v) => new Vector4(v.lean[0], v.lean[1], v.spread, v.height * (reduced ? REDUCED.height : 1))), 'vec4');

    const own = f(c.w);
    const geyser = f(step(-0.5, c.z));
    const distant = f(step(c.z, -1.5));
    const come = up(p.far.from - 0.02, p.far.from + 0.05, f(u.arrival));
    // A bank over a pool goes by the steam's own clock; a billow remembers when it left, as the drops do.
    const every = b.y.div(pace);
    const lapPool = fract(run.div(b.y).add(b.z));
    const lap = floor(time.div(every).add(b.z));
    const born = f(lap.sub(b.z).mul(every));
    const age = f(mix(lapPool, time.sub(born).div(every), geyser));
    const strength = throwNode(u.eruptions, f(c.z.max(0)), born);
    const lean = element(leans, f(c.z.max(0)));
    const seconds = age.mul(b.y);

    const front = clearFrontMotion(v3(a.xyz));
    // Over the water: it lies there a while, then lifts and goes with the wind.
    const lifted = age.mul(age).mul(float(1.6).sub(age.mul(0.6))).mul(b.x).mul(lift);
    const poolSize = mix(p.size[0], p.size[1], up(0, 1, age)).mul(b.w);
    // Round a jet: thrown up with it, each billow to its own height, then it swells and drifts.
    const reach = mix(p.rise[0], p.rise[1], own).mul(sqrt(strength)).mul(lean.w);
    const thrown = exp(seconds.div(-1.25)).oneMinus().mul(reach);
    const side = own.mul(311);
    const jetOff = vec3(
      lean.x.mul(thrown).add(cos(side).mul(lean.z).mul(thrown).mul(0.9)),
      thrown.add(seconds.mul(0.9)),
      lean.y.mul(thrown).add(sin(side).mul(lean.z).mul(thrown).mul(0.9)),
    );
    const billow = lean.w.mul(0.1).add(1.6).add(up(0, 0.9, age).mul(lean.w).mul(0.3)).mul(b.w);
    const blown = seconds.mul(up(0, 0.5, age).mul(0.55).add(0.25));
    const drift = vec3(c.x, 0, c.y).mul(blown);
    const start = v3(a.xyz.add(drift).add(mix(vec3(0, lifted.add(poolSize.mul(0.18)), 0), jetOff, geyser)));
    const eddy = currents(v3(start.div(26)), f(time.mul(0.16 * pace))).mul(up(0, 0.6, age)).mul(reduced ? 1.6 : 4.5);
    const at = v3(start.add(eddy));
    const size = f(mix(poolSize, billow, geyser).mul(front.mul(0.1).add(1)));
    const warm = up(0.15, 0.75, f(a.w));
    const over = mix(warm.mul(0.85).add(0.15).mul(p.opacity[0]).mul(front.mul(0.3).add(1)).mul(density), come.mul(p.far.opacity), distant);
    // A far column fades in slowly, so that it has no foot standing in the air.
    const poolAlpha = mix(up(0, 0.22, age), up(0.08, 0.78, age), distant).mul(down(0.42, 1, age)).mul(over);
    // Low billows are thinner and go first: when the jet has died, its plume dissolves from below.
    const low = up(0, 0.6, own).oneMinus();
    const jetAlpha = up(0, 0.05, age).mul(down(0.3, 1, f(age.mul(low.mul(0.8).add(1))))).mul(up(0.02, 0.35, strength)).mul(low.mul(-0.6).add(1)).mul(p.opacity[1]);
    const alpha = varying(mix(poolAlpha, jetAlpha, geyser).mul(calmNode(at)).mul(presence));

    // ---- The picture of one bank: noise-eaten edges, lit from the side of the sun.
    const q = v2(uv().sub(0.5));
    const spin = own.mul(6.283).add(time.mul(own.sub(0.5).mul(0.05)));
    const turned = v2(vec2(q.x.mul(cos(spin)).sub(q.y.mul(sin(spin))), q.x.mul(sin(spin)).add(q.y.mul(cos(spin)))));
    const cloudAt = (w: unknown): F => {
      const at2 = v2(w);
      const big = texture(springs.noise, at2.mul(0.42).add(vec2(own.mul(7.3), own.mul(3.1).add(time.mul(0.008)))));
      const small = texture(springs.noise, at2.mul(0.95).add(vec2(own.mul(2.7).sub(time.mul(0.011)), own.mul(5.9))));
      return f(big.x.mul(0.68).add(small.y.mul(0.42)));
    };
    const body = cloudAt(turned);
    // The same cloud a little towards the light: thinner there means this side is lit.
    const toward = v2(vec2(0.62, 0.42).mul(0.13));
    const towardTurned = v2(vec2(toward.x.mul(cos(spin)).sub(toward.y.mul(sin(spin))), toward.x.mul(sin(spin)).add(toward.y.mul(cos(spin)))));
    const ahead = cloudAt(turned.add(towardTurned));
    const r = f(length(q).mul(2));
    const edge = f(float(1).sub(r).add(body.sub(0.55).mul(p.ragged).mul(1.5)));
    const cover = up(0.02, 0.62, edge).mul(down(0.72, 0.98, r));
    const sunny = clamp(body.sub(ahead).mul(2.6).add(dotLight(q)).add(0.5), 0, 1);
    const lit = springs.colour(p.lit) as unknown as V3;
    const shaded = springs.colour(p.shaded) as unknown as V3;
    const near = varying(age.oneMinus().pow(1.6).mul(mix(0.85, 0.12, geyser)).mul(distant.oneMinus()));
    const below = f(q.y.negate().add(0.5).clamp(0, 1).mul(near));
    const day = f(u.day);
    let colour = v3(mix(shaded, lit, sunny));
    const ringColour = varying(rampNode(thermal.rings, f(a.w)));
    colour = v3(mix(colour, ringColour.mul(1.25).add(0.05), below.mul(p.tint).mul(up(0.4, 0.9, day))));
    colour = v3(colour.mul(varying(clearFront(at)).mul(0.15).add(1)));

    const material = new SpriteNodeMaterial();
    material.positionNode = at;
    material.scaleNode = size;
    material.colorNode = vec4(asSeen(inAir(springs, colour, v3(varying(at)))), cover.mul(alpha).clamp(0, 1));
    material.transparent = true;
    material.depthWrite = false;
    material.blending = NormalBlending;
    material.fog = false;
    noBloom(material);

    // ---- Its heat by night.
    const glow = floatUniform(p.warmth);
    const spent = f(a.w.mul(age.oneMinus().pow(p.cooling)));
    const seen = up(0, 0.14, age).mul(down(0.45, 1, age)).mul(mix(density, up(0.02, 0.35, strength), geyser)).mul(distant.oneMinus());
    const away = length(at.sub(cameraPosition)).mul(params.hazeDensity);
    const ember = varying(
      heatNode(thermal.heat, spent)
        .mul(seen)
        .mul(glow)
        .mul(mix(0.1, 1, calmNode(at)))
        .mul(exp(away.mul(away).negate()))
        .mul(clearFront(at).mul(0.8).add(1))
        .mul(presence)
        .mul(down(0.3, 0.8, day)),
    );
    const light = new SpriteNodeMaterial();
    light.positionNode = at;
    light.scaleNode = size;
    // Light has no edge: thickest in the middle, torn by the same cloud.
    const thick = r.oneMinus().max(0);
    light.colorNode = vec4(ember.mul(thick.mul(thick).mul(float(3).sub(thick.mul(2)))).mul(up(0.3, 0.75, body).mul(1.5).add(0.12)), 1);
    light.transparent = true;
    light.depthWrite = false;
    light.blending = AdditiveBlending;
    light.fog = false;
    noBloom(light);

    const sprite = new Sprite(material);
    sprite.renderOrder = -6;
    sprite.name = 'springs-steam:particles';
    const glowing = new Sprite(light);
    glowing.renderOrder = -5.5;
    glowing.name = 'springs-steam-heat:particles';
    const group = new Group();
    group.name = 'springs-steam';
    for (const o of [sprite, glowing]) {
      o.count = n;
      o.frustumCulled = false;
      group.add(o);
    }
    const some = (v: number): boolean => v > 1e-3 && banks.length > 0;
    return {
      object: group,
      reactive: { density, lift, glow },
      update(frame) {
        springs.tick(frame);
        run.value += Math.min(0.1, Math.max(0, frame.dt)) * pace;
        glowing.visible = some(presence.value) && u.day.value < 0.8;
      },
      setPresence(v) {
        presence.value = v;
        sprite.visible = some(v);
      },
      dispose() {
        material.dispose();
        light.dispose();
        sprite.geometry.dispose();
        glowing.geometry.dispose();
        leaveSprings(ctx);
      },
    };
  },
};

/** The rounded shape of a bank: its upper right side, towards the sun, is brighter. */
const dotLight = (q: ReturnType<typeof v2>): F => f(q.x.mul(0.5).add(q.y.mul(0.55)));
