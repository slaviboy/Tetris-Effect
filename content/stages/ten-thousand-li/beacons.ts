import { AddEquation, AdditiveBlending, BufferAttribute, CustomBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, exp, float, floor, fract, length, max, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, sqrt, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, pixelSize, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, placeOf, releaseAir, v2, v3, v4, type F, type V3 } from './air';
import { burnAt, calmNode, distant, fromEye, gustAt, shows } from './nodes';
import { EYE } from './place';
import { FIRES, NEAR, SMOKE, guns, type Gun } from './signals';
import { FLAME } from './wall';
import seen from './fires.json';

const schema = z.object({
  /** The light of the flames, and how thick the smoke of the signals is. */
  light: z.number().min(0).default(1),
  smoke: z.number().min(0).default(1),
  /** Metres a torch and a signal fire are tall. */
  torch: z.number().positive().default(0.75),
  fire: z.number().positive().default(4.4),
  /** How loud the signal guns are. */
  guns: z.number().min(0).max(1).default(0.8),
});
type Params = z.infer<typeof schema>;

/** Metres between two fires on a tower. */
const APART = 2.05;
/** Seconds a cloud of smoke rises, and how fast (metres a second). */
const RISES = 3.4;
/** Puffs over one fire of the near tower, and sparks over all of them. */
const [PUFFS, SPARKS] = [9, 90];

export interface Flame {
  /** Metres from the eye, and how tall. */
  readonly at: readonly [number, number, number];
  readonly tall: number;
  /** 0 a torch, 1 a fire of a signal; which of its tower's fires. */
  readonly kind: 0 | 1;
  readonly index: number;
  /** Metres along the ground. */
  readonly far: number;
}

/** Every flame of the night: the torches one can see, and the places of five fires on each tower, side by side as one sees it. */
export function flames(torch: number, fire: number): Flame[] {
  const out: Flame[] = seen.torches.map(([x, y, w]) => ({ at: [x!, y!, w!], tall: torch, kind: 0, index: 0, far: Math.hypot(x!, w!) }));
  for (const [x, y, w] of seen.fires) {
    const far = Math.hypot(x!, w!);
    // Across the line of sight, so that they can be counted from here. On the far towers one light stands for all.
    const [ax, aw] = [-w! / far, x! / far];
    for (let k = 0; k < FIRES; k++) {
      const off = (k - (FIRES - 1) / 2) * APART;
      out.push({ at: [x! + ax * off, y! - 2.4, w! + aw * off], tall: fire * (1 + 0.12 * Math.sin(k * 2.4)), kind: 1, index: k, far });
    }
  }
  return out;
}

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

/** The torches of the watch, the fires on the towers with their sparks and their smoke, and the guns. */
export const beaconLayer: ComponentFactory<Params> = {
  type: 'wallBeacons',
  version: 1,
  description: 'Torches along the Wall; signal fires on its towers, one for every line cleared, answered from tower to tower to the horizon, with smoke that shows them by day, and signal guns.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const map = await placeOf(ctx, air);
    const own = { light: floatUniform(p.light), smoke: floatUniform(p.smoke), presence: floatUniform(1) };
    const t = f(u.time);
    const world = (at: V3): V3 => v3(at.add(vec3(...EYE)));
    const fragment = fromEye(v3(positionWorld));
    const look = v3(normalize(positionWorld.sub(cameraPosition)));
    const root = new Group();
    root.name = 'beacons';
    const flame = vec3(...FLAME);

    // ---- Flames
    const all = flames(p.torch, p.fire);
    const burning = sheets(all.length, 5);
    burning.setAttribute('fireAt', new InstancedBufferAttribute(Float32Array.from(all.flatMap((o) => [...o.at, o.tall])), 4));
    burning.setAttribute('fireIs', new InstancedBufferAttribute(Float32Array.from(all.flatMap((o, i) => [o.kind, o.index, o.far, (i * 1.618) % 40])), 4));
    const at = v4(attribute<'vec4'>('fireAt', 'vec4'));
    const is = v4(attribute<'vec4'>('fireIs', 'vec4'));
    const [signal, seed, far] = [f(is.x), f(is.w), f(is.z)];
    const gust = gustAt(air, far);
    const flicker = f(bakedNoise(v3(vec3(t.mul(1.9), seed, 2.2))).mul(0.4).add(bakedNoise(v3(vec3(t.mul(5.1), seed, 7.9))).mul(0.2)).add(1));
    const burns = f(mix(f(u.amount.lamps).mul(gust.mul(1.4).add(1)), burnAt(air, far, f(is.y)), signal).mul(flicker));
    // The sheet reaches further than the flame, for the light in the air round it: across -2.6..2.6, up -1.4..2.6 of its height.
    const [x, y] = [f(positionGeometry.x.mul(2.6)), f(positionGeometry.y.mul(2).add(0.6))];
    const foot = world(at.xyz);
    const toEye = v3(normalize(v3(cameraPosition).sub(foot).mul(vec3(1, 0, 1))));
    const right = v3(normalize(cross(vec3(0, 1, 0), toEye)));
    // However far away, a flame is a point of light that one can see.
    const least = f(pixelSize(f(length(cameraPosition.sub(foot)))).mul(mix(float(2.4), 3.6, signal)));
    const tall = f(at.w.mul(burns.max(0).pow(0.55)).max(least.mul(smoothstep(0.02, 0.2, burns))));
    const wide = f(max(tall.mul(0.46), least.mul(0.5)));
    // A flame leans with the wind; the light in the air round it does not.
    const upTo = f(y.clamp(0, 1.1));
    const lean = f(u.wind.mul(0.5).add(gust.min(1.2).mul(mix(float(0.5), 0.2, signal))).add(bakedNoise(v3(vec3(t.mul(0.9), seed, y.mul(0.7)))).mul(0.2)).mul(upTo.mul(upTo)).mul(0.5));
    const fire = new MeshBasicNodeMaterial();
    fire.positionNode = foot.add(right.mul(x.mul(wide).add(lean.mul(tall)))).add(vec3(0, 1, 0).mul(y.mul(tall)));
    const [a, b, vb, vs, big] = [varying(x), varying(y), varying(burns), varying(seed), varying(smoothstep(least.mul(4), least.mul(16), tall))] as [F, F, F, F, F];
    // Tongues that rise, tear and go out: tall and narrow, three sizes of them, the smaller the faster.
    const slow = f(bakedNoise(v3(vec3(a.mul(0.8).add(vs), b.mul(0.9).sub(t.mul(1.4)), vs.mul(2.3).add(t.mul(0.2))))));
    const off = f(a.add(slow.mul(b.max(0).mul(0.95).add(0.12))));
    const quick = f(bakedNoise(v3(vec3(off.mul(2.5).add(vs.mul(3)), b.mul(1.05).sub(t.mul(2.1)), vs.add(t.mul(0.5))))));
    const fine = f(bakedNoise(v3(vec3(off.mul(6.2).add(vs.mul(5)).add(quick.mul(0.8)), b.mul(2.6).sub(t.mul(4.2)), vs.add(3).add(t.mul(0.9))))));
    // Round at its foot, pointed at its top.
    const belly = f(b.sub(0.24).div(0.33));
    const width = f(mix(sqrt(belly.mul(belly).oneMinus().max(0)), b.oneMinus().max(0).div(0.76).pow(0.55), smoothstep(0.22, 0.26, b)).add(0.001));
    const d = f(abs(off).div(width));
    const inner = f(d.mul(d).oneMinus().sub(quick.mul(1.5).add(fine.mul(0.8)).add(0.36).mul(b.max(0).add(0.08)).mul(1.35)).sub(b.max(0).pow(4).mul(0.55)));
    const heat = f(smoothstep(0, 1, inner.sub(quick.mul(0.5)).sub(fine.mul(0.55)).sub(b.max(0).mul(0.16))));
    // Under its foot there is nothing.
    const stands = f(smoothstep(-0.09, -0.04, b));
    const body = f(smoothstep(0, 0.34, inner).mul(stands));
    const day = f(smoothstep(0.55, 1, u.hour));
    // Deep orange where it is thin and at its tips, yellow only in its heart; before a bright sky its edges are not as red.
    const torn = v3(mix(mix(vec3(0.82, 0.1, 0.01), vec3(1, 0.4, 0.05), day), vec3(1, 0.36, 0.04), smoothstep(0.05, 0.45, heat)));
    const color = v3(mix(torn, vec3(1.05, 0.7, 0.22), smoothstep(0.42, 1, heat).mul(smoothstep(0.3, 0.95, b).oneMinus().mul(0.85).add(0.15))));
    // Far away it is a round point.
    const point = f(exp(v2(vec2(a.mul(0.8), b.sub(0.4).mul(1.2))).dot(v2(vec2(a.mul(0.8), b.sub(0.4).mul(1.2)))).mul(-3.4)));
    // By day one sees through it where it is thin.
    const thin = f(mix(float(1), heat.mul(0.62).add(0.34), day));
    const shape = v3(mix(v3(vec3(1, 0.55, 0.17).mul(point).mul(1.4)), v3(color.mul(body).mul(thin)), big));
    // The air round it glows at night.
    const glow = f(exp(length(vec3(a.mul(0.72), b.sub(0.42).mul(0.95), 0)).mul(-2.1)).sub(0.018).max(0).mul(0.3).mul(day.mul(-0.7).add(1)));
    const there = f(smoothstep(0.02, 0.25, vb).mul(shows(map, fragment, varying(far.mul(0.012).add(0.7)) as F)).mul(own.presence));
    const shine = v3(shape.add(flame.mul(glow)).mul(there).mul(calmNode(air, look)).mul(own.light));
    const solid = f(mix(smoothstep(0.1, 0.6, inner).mul(stands).mul(0.4), body.mul(thin).mul(0.9), day).mul(big).mul(there));
    fire.colorNode = vec4(shine, solid);
    fire.mrtNode = mrt({ emissive: vec4(shine.mul(0.45), solid) });
    fire.blending = CustomBlending;
    fire.blendEquation = AddEquation;
    fire.blendSrc = OneFactor;
    fire.blendDst = OneMinusSrcAlphaFactor;
    fire.transparent = true;
    fire.depthWrite = false;
    fire.fog = false;
    fire.userData.ownNight = true;
    const flamesMesh = new Mesh(burning, fire);
    flamesMesh.name = 'flames:particles';
    flamesMesh.frustumCulled = false;
    flamesMesh.renderOrder = 6;
    root.add(flamesMesh);

    // ---- Smoke: puffs over every fire of the near tower, one tall sheet over each of the others
    const share = ctx.quality.detail === 'low' ? 0.6 : 1;
    const near = all.filter((o) => o.kind === 1 && o.far < 100);
    const distantTowers = seen.fires.filter(([fx, , fw]) => Math.hypot(fx!, fw!) >= 100);
    const puffs = Math.round(PUFFS * share);
    const cloud = sheets(near.length * puffs);
    cloud.setAttribute('puff', new InstancedBufferAttribute(Float32Array.from(near.flatMap((o) => Array.from({ length: puffs }, (_, i) => [o.at[0], o.at[1] + o.tall * 0.55, o.at[2], (i + (o.index * 0.37) % 1) / puffs]).flat())), 4));
    cloud.setAttribute('puffIs', new InstancedBufferAttribute(Float32Array.from(near.flatMap((o) => Array.from({ length: puffs }, () => [o.index, o.far]).flat())), 2));
    const puff = v4(attribute<'vec4'>('puff', 'vec4'));
    const puffIs = v2(attribute<'vec2'>('puffIs', 'vec2'));
    const LIVES = 6.5;
    const age = f(fract(t.div(LIVES).add(puff.w)));
    const old = f(age.mul(LIVES));
    // Every puff that sets out is another one, and there is only one where a fire burnt when it did.
    const pick = f(floor(t.div(LIVES).add(puff.w)).mul(7.31).add(puff.w.mul(91.7)));
    const born = f(smoothstep(0.1, 0.9, burnAt(air, f(puffIs.y), f(puffIs.x), old)));
    const up = f(old.mul(RISES).mul(age.mul(-0.25).add(1)));
    const drift = f(up.mul(u.wind.mul(0.75).add(0.1)).add(bakedNoise(v3(vec3(up.mul(0.16).sub(t.mul(0.1)), pick.mul(0.13), 1.3))).mul(age.mul(4))));
    const size = f(age.pow(0.7).mul(4.4).add(1));
    const here = v3(puff.xyz.add(vec3(drift, up, 0)));
    const smoke = new MeshBasicNodeMaterial();
    const spread = (middle: V3, wideBy: F, highBy: F): V3 => {
      const mid = world(middle);
      const back = v3(normalize(v3(cameraPosition).sub(mid)));
      const side = v3(normalize(cross(vec3(0, 1, 0), back)));
      return v3(mid.add(side.mul(positionGeometry.x.mul(wideBy))).add(v3(cross(back, side)).mul(positionGeometry.y.mul(highBy))));
    };
    smoke.positionNode = spread(here, size, size);
    const [q, va, vp, vn, vh] = [v2(varying(vec2(positionGeometry.xy))), f(varying(age)), f(varying(pick)), f(varying(born)), f(varying(up))];
    const wisps = f(bakedNoise(v3(vec3(q.x.mul(1.1).add(vp), q.y.mul(1.1).sub(t.mul(0.2)), vp.mul(1.7)))).add(bakedNoise(v3(vec3(q.x.mul(2.6).add(vp), q.y.mul(2.6).sub(t.mul(0.3)), vp.mul(3.1)))).mul(0.55)).add(bakedNoise(v3(vec3(q.x.mul(5.9).add(vp), q.y.mul(5.9), vp.mul(2.1)))).mul(0.25)));
    const thickness = f(smoothstep(0.05, 1, f(length(q)).add(wisps.mul(0.6))).oneMinus().mul(smoothstep(0.55, 0.98, length(q)).oneMinus()));
    // Lit by the sky and the sun, from below by the fire.
    const shadeOf = (fireLight: F, sideways: F): V3 => v3(vec3(0.4, 0.38, 0.365).mul(v3(c.fill).mul(0.9).add(v3(c.moon).mul(0.5)).add(v3(c.dawn).mul(0.35)).add(v3(c.key).mul(sideways).mul(smoothstep(-0.5, 2.5, u.amount.sun)))).add(flame.mul(fireLight)));
    const lit = shadeOf(f(exp(vh.div(-3.4)).mul(0.9).mul(vn)), f(q.x.mul(0.22).add(0.3).add(wisps.mul(0.15))));
    const cover = f(thickness.mul(vn).mul(smoothstep(0, 0.08, va)).mul(va.oneMinus().pow(1.1)).mul(day.mul(0.3).add(0.52)).mul(own.smoke).mul(shows(map, fragment, 6)));
    smoke.colorNode = vec4(asShown(v3(lit.mul(calmNode(air, look))), 1.05).mul(own.presence), cover.mul(own.presence).min(0.96));
    const puffMesh = new Mesh(cloud, smoke);
    puffMesh.name = 'smoke:particles';
    puffMesh.renderOrder = 5;

    const TALL = 120;
    const pillars = sheets(distantTowers.length, 8);
    pillars.setAttribute('pillar', new InstancedBufferAttribute(Float32Array.from(distantTowers.flatMap(([px, py, pw]) => [px!, py! - 1, pw!, Math.hypot(px!, pw!)])), 4));
    const pillar = v4(attribute<'vec4'>('pillar', 'vec4'));
    const rise = f(positionGeometry.y.mul(0.5).add(0.5));
    const half = f(rise.mul(17).add(6));
    const bend = f(rise.pow(1.35).mul(u.wind.mul(60).add(8)));
    const columns = new MeshBasicNodeMaterial();
    const mid = world(v3(pillar.xyz.add(vec3(bend, rise.mul(TALL), 0))));
    const away = v3(normalize(v3(cameraPosition).sub(mid).mul(vec3(1, 0, 1))));
    columns.positionNode = mid.add(v3(normalize(cross(vec3(0, 1, 0), away))).mul(positionGeometry.x.mul(half)));
    const [k, m, vf] = [f(varying(positionGeometry.x)), f(varying(rise)), f(varying(f(pillar.w)))];
    const speed = 11;
    const then = f(m.mul(TALL / speed));
    // At every height the smoke is as thick as the fire was when it left it.
    const thick = f(burnAt(air, vf, f(float(0)), then).min(1.2));
    const roll = f(bakedNoise(v3(vec3(k.mul(1.3), m.mul(7).sub(t.mul(0.62)), vf.div(77)))).mul(0.8).add(bakedNoise(v3(vec3(k.mul(3), m.mul(19).sub(t.mul(1.5)), vf.div(31)))).mul(0.42)));
    const pressed = f(smoothstep(0.1, 0.95, abs(k.add(roll.mul(0.42))).add(m.mul(0.1))).oneMinus());
    const column = f(pressed.mul(thick).mul(m.oneMinus().pow(1.25)).mul(0.86).mul(own.smoke).mul(shows(map, fragment, 12)));
    const paint = shadeOf(f(exp(m.mul(-15)).mul(0.8)), f(k.mul(0.25).add(0.32).add(roll.mul(0.2))));
    columns.colorNode = vec4(asShown(v3(distant(air, paint, look, vf).mul(calmNode(air, look))), 1.05).mul(own.presence), column.mul(own.presence).min(0.96));
    const pillarMesh = new Mesh(pillars, columns);
    pillarMesh.name = 'pillars:particles';
    pillarMesh.renderOrder = 4;
    for (const w of [smoke, columns]) {
      w.transparent = true;
      w.depthWrite = false;
      w.blending = NormalBlending;
      w.fog = false;
      w.userData.ownNight = true;
      noBloom(w);
    }
    for (const w of [puffMesh, pillarMesh]) {
      w.frustumCulled = false;
      root.add(w);
    }

    // ---- Sparks over the near tower: most of them when a fire flares up
    const many = Math.round(SPARKS * share * Math.min(1, ctx.quality.particles));
    const swarm = sheets(many);
    swarm.setAttribute('spark', new InstancedBufferAttribute(Float32Array.from(Array.from({ length: many }, (_, i) => {
      const from = near[i % near.length]!;
      return [from.at[0], from.at[1] + from.tall * 0.4, from.at[2], ((i * 0.618) % 1) * 0.98 + from.index];
    }).flat()), 4));
    const spark = v4(attribute<'vec4'>('spark', 'vec4'));
    const [number, dice] = [f(floor(spark.w)), f(fract(spark.w))];
    const life = f(dice.mul(1.5).add(1.6));
    const turns = f(t.div(life).add(dice.mul(17)));
    const [gone, lot] = [f(fract(turns)), f(floor(turns).mul(3.77).add(dice.mul(43)))];
    const flew = f(gone.mul(life));
    const from = f(burnAt(air, f(float(NEAR)), number, flew));
    const high = f(gone.pow(0.85).mul(lot.mul(1.9).fract().mul(9).add(5)));
    const stray = (n: number): F => f(bakedNoise(v3(vec3(high.mul(0.3).sub(t.mul(0.35)), lot.mul(0.71), n))));
    const flies = v3(spark.xyz.add(vec3(stray(1.7).mul(gone).mul(5).add(lot.mul(5.3).fract().sub(0.5).mul(1.6)).add(high.mul(u.wind.mul(0.7).add(0.1))), high, stray(8.2).mul(gone).mul(4))));
    const chosen = f(smoothstep(0, 0.08, from.sub(0.75).mul(0.9).sub(lot.mul(11.1).fract().mul(0.8))));
    const glows = f(gone.oneMinus().pow(1.2).mul(smoothstep(0, 0.05, gone)).mul(sin(t.mul(23).add(lot.mul(9))).mul(0.25).add(0.8)).mul(chosen));
    const ember = new MeshBasicNodeMaterial();
    const dot = f(chosen.mul(0.085).mul(gone.oneMinus().mul(0.5).add(0.5)).add(0.0001));
    ember.positionNode = spread(flies, dot, dot);
    const round = f(exp(f(length(varying(vec2(positionGeometry.xy)))).pow(2).mul(-3.2)).sub(0.04).max(0));
    const spends = f(varying(glows));
    const light = v3(mix(vec3(1, 0.24, 0.03), vec3(1, 0.52, 0.14), spends.clamp(0, 1)).mul(round).mul(spends.max(0)).mul(day.mul(-1.3).add(1.7)).mul(shows(map, fragment, 6)).mul(calmNode(air, look)).mul(own.light).mul(own.presence));
    ember.colorNode = vec4(light, 1);
    ember.mrtNode = mrt({ emissive: vec4(light.mul(0.5), float(1)) });
    ember.blending = AdditiveBlending;
    ember.transparent = true;
    ember.depthWrite = false;
    ember.fog = false;
    ember.userData.ownNight = true;
    const sparks = new Mesh(swarm, ember);
    sparks.name = 'sparks:particles';
    sparks.frustumCulled = false;
    sparks.renderOrder = 7;
    root.add(sparks);

    // ---- Guns: one for every fire, and the answers of the next towers
    const towers = seen.fires.map(([gx, , gw]) => Math.hypot(gx!, gw!)).sort((g, h) => g - h);
    const heard: (Gun & { readonly when: number })[] = [];
    const places = [...seen.fires].sort((g, h) => Math.hypot(g[0]!, g[2]!) - Math.hypot(h[0]!, h[2]!));
    let now = 0;
    let smokes = -1e4;
    const told = (count: number): void => {
      smokes = now;
      for (const gun of guns(count, towers.slice(0, 3), air.p.signal)) heard.push({ ...gun, when: now + gun.at });
    };
    air.told.add(told);

    return {
      object: root,
      reactive: { light: own.light, smoke: own.smoke },
      update(frame) {
        now += Math.min(0.1, Math.max(0, frame.dt));
        for (let i = heard.length - 1; i >= 0; i--) {
          const gun = heard[i]!;
          if (gun.when > now) continue;
          const [gx, gy, gw] = places[gun.tower]! as [number, number, number];
          // From where it is seen, but no further than one hears in a game.
          const near_ = 40 / Math.hypot(gx, gw);
          ctx.sounds.emit('firework', EYE[0] + gx * near_, EYE[1] + gy * near_, EYE[2] + gw * near_, gun.gain * p.guns);
          heard.splice(i, 1);
        }
        const alight = now - smokes < SMOKE + 14;
        puffMesh.visible = pillarMesh.visible = alight;
        sparks.visible = alight && !ctx.quality.reducedMotion;
      },
      setPresence(v) {
        own.presence.value = v;
        root.visible = v > 1e-3;
      },
      dispose() {
        air.told.delete(told);
        for (const g of [burning, cloud, pillars, swarm]) g.dispose();
        for (const w of [fire, smoke, columns, ember]) w.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
