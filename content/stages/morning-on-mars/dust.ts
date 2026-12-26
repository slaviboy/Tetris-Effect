import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { abs, asin, cos, dot, exp, float, max, mix, mrt, normalize, positionWorld, sin, smoothstep, sqrt, uv, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, noBloom, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { EDGE, calm, f, gustAt, marsOf, nearAir, releaseMars, seenAt, sendGust, smooth, sunDir, sunOver, tick, v3, type F, type Mars, type V3 } from './air';
import { EYE, METRE, UP, WIND, inWorld } from './place';

const schema = z.object({
  /** Grains that fly in the wind. */
  grains: z.number().int().min(0).max(6000).default(1500),
  /** Times how thick the sand drifts over the ground. */
  drift: z.number().min(0).max(3).default(1),
});
type Params = z.infer<typeof schema>;

/** Metres from the viewer to the sheets of sand that the wind drags along, and how high they reach. */
const SHEETS = [
  { away: 4.6, high: 0.42 },
  { away: 6.6, high: 0.55 },
  { away: 9.4, high: 0.7 },
  { away: 13.5, high: 0.95 },
  { away: 19, high: 1.3 },
] as const;

/** The whirlwind of a QUAD: seconds it lives, and the way it walks (degrees to the right of the board, metres away). It stays in the open part of the canyon. */
export const DEVIL = { lives: 17, comes: 2.6, goes: 4.5, high: 78, wide: 22, from: [35.5, 330], to: [13.5, 190] } as const;
/** Where it is and how much of it there is, some seconds after it was called. Metres. */
export function devilAt(age: number): { readonly x: number; readonly z: number; readonly much: number } {
  const t = Math.min(1, Math.max(0, age / DEVIL.lives));
  const [a, d] = [DEVIL.from[0] + (DEVIL.to[0] - DEVIL.from[0]) * t, DEVIL.from[1] + (DEVIL.to[1] - DEVIL.from[1]) * t];
  const r = (a * Math.PI) / 180;
  return { x: Math.sin(r) * d, z: -Math.cos(r) * d, much: age < 0 || age >= DEVIL.lives ? 0 : smooth(0.2, DEVIL.comes, age) * smooth(DEVIL.lives, DEVIL.lives - DEVIL.goes, age) };
}

/** Sand in the air takes its light from behind as well: it is brightest towards the sun. */
function sandLight(g: Mars, dir: V3, before: F): V3 {
  const c = g.light.color;
  const s = f(dot(dir, sunDir(g)).max(0));
  const through = f(float(0.22).add(s.pow(4).mul(0.5)).add(s.pow(24).mul(0.8)));
  return v3(vec3(0.72, 0.44, 0.24).mul(c.sun.mul(through.mul(before)).add(c.sky.mul(0.95)).add(c.night.mul(0.24)).add(c.bounce.mul(0.3))));
}

/** The wind of Mars: sand that drifts over the ground, grains that glint in the sun, and the whirlwind that walks through the canyon at a QUAD. */
export const dustLayer: ComponentFactory<Params> = {
  type: 'marsDust',
  version: 1,
  description: 'Sand drifting low over the ground, stronger in every gust that a clear sends; a QUAD raises a whirlwind that walks through the canyon.',
  schema,
  create(ctx, p) {
    const g = marsOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'dust';
    const presence = floatUniform(1);
    const drift = floatUniform(p.drift);
    const wind = floatUniform(0);
    const spark = floatUniform(1);

    // ---- Sheets of drifting sand, one behind the other.
    const sheet = new MeshBasicNodeMaterial();
    {
      const seen = seenAt(v3(positionWorld));
      const h = f(uv().y);
      const along = f(seen.at.x.mul(WIND[0]).add(seen.at.z.mul(WIND[1])).sub(g.carried));
      const across = f(seen.at.x.mul(WIND[1]).sub(seen.at.z.mul(WIND[0])));
      // Near the ground it is fastest and thickest; threads of it are torn upwards.
      const n = (wide: number, tall: number, seed: number): F => f(bakedNoise(v3(vec3(along.div(wide * 2.2).add(h.mul(0.5)), across.div(wide).add(seed), h.div(tall).sub(g.time.mul(0.12)).add(seed)))));
      const body = f(n(1.5, 1.4, 1.3).mul(0.8).add(n(0.55, 0.7, 4.2).mul(0.5)).add(n(0.2, 0.4, 7.9).mul(0.25)));
      const come = f(smoothstep(7, -7, seen.at.x.mul(WIND[0]).add(seen.at.z.mul(WIND[1])).sub(g.front)));
      const blows = f(g.blow.sub(0.22).max(0).mul(come.mul(0.8).add(0.2)));
      const thick = f(smoothstep(0.05, 0.9, body.add(0.12).sub(h.mul(0.7))).mul(smoothstep(0, 0.12, h)).mul(smoothstep(1, 0.35, h)).mul(blows).mul(drift));
      sheet.colorNode = vec4(asShown(v3(nearAir(g, sandLight(g, seen.dir, sunOver(g, f(float(EDGE)))), seen).mul(calm(seen.dir, 0.4))), 1.08).mul(presence), thick.mul(0.5).min(0.6).mul(calm(seen.dir, 0.35)).mul(presence));
    }
    sheet.transparent = true;
    sheet.depthWrite = false;
    sheet.side = DoubleSide;
    sheet.fog = false;
    sheet.userData.ownNight = true;
    noBloom(sheet);
    const sheets = SHEETS.map(({ away, high }, i) => {
      const side = (44 * Math.PI) / 180;
      // A piece of a wall round the viewer: it starts at the ground and follows it no closer than the stones do.
      const m = new Mesh(new CylinderGeometry(away * METRE, away * METRE, (high + 0.25) * METRE, 40, 1, true, Math.PI - side, side * 2), sheet);
      m.position.set(...inWorld(0, (high + 0.25) / 2 - 0.25, 0));
      m.renderOrder = 6 - i;
      m.frustumCulled = false;
      m.name = 'dust:sheet';
      group.add(m);
      return m;
    });

    // ---- Grains.
    const many = scaledCount(p.grains, ctx.quality.detail, ctx.quality.particles);
    const rnd = seeded(33);
    const [positions, sizes, extra] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 4)];
    for (let i = 0; i < many; i++) {
      // A box that the wind carries round and round: places along the wind, across it, and up.
      positions.set([rnd() * 26, rnd() * 24 - 12, 0], i * 3);
      sizes[i] = (0.006 + 0.012 * rnd() ** 2) * METRE;
      extra.set([rnd(), 0.75 + rnd() * 0.6, 0.03 + 1.1 * rnd() ** 3.2, rnd()], i * 4);
    }
    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      seed: 12,
      bloom: 0.1,
      near: [6, 12],
      maxPixels: 12,
      renderOrder: 8,
      name: 'dust:particles',
      position: (d) => {
        const along = f(d.home.x.add(g.carried.mul(d.extra.y)).mod(26).sub(22));
        const hop = f(abs(sin(g.carried.mul(0.9).mul(d.extra.y).add(d.extra.x.mul(40)))).mul(d.extra.z));
        const [x, zz] = [along.mul(WIND[0]).add(d.home.y.mul(WIND[1])), along.mul(WIND[1]).sub(d.home.y.mul(WIND[0]))];
        return vec3(x.mul(METRE).add(EYE[0]), hop.sub(UP).mul(METRE).add(EYE[1]), zz.mul(METRE).add(EYE[2] - 9 * METRE)) as never;
      },
      stretch: () => vec3(WIND[0], 0, WIND[1]).mul(g.blow.mul(0.09 * METRE)) as never,
      light: (d, at) => {
        const seen = seenAt(v3(at));
        const come = f(smoothstep(7, -7, seen.at.x.mul(WIND[0]).add(seen.at.z.mul(WIND[1])).sub(g.front)));
        const turns = f(sin(g.time.mul(d.extra.w.mul(9).add(5)).add(d.extra.x.mul(60))).mul(0.5).add(0.5));
        const lit = v3(sandLight(g, seen.dir, sunOver(g, f(float(EDGE)))).mul(1.6).add(vec3(0.08, 0.1, 0.34).mul(smoothstep(0.4, 0.1, g.day))));
        return lit.mul(turns.mul(turns).mul(0.85).add(0.15)).mul(smoothstep(0.25, 0.9, g.blow)).mul(come).mul(calm(seen.dir, 0.25)).mul(spark) as never;
      },
    });
    group.add(cloud.object);

    // ---- The whirlwind.
    const pillar = new MeshBasicNodeMaterial();
    const size = { w: DEVIL.wide, h: DEVIL.high };
    {
      const h = f(uv().y);
      const s = f(uv().x.mul(2).sub(1));
      const t = g.time;
      // It bends and staggers, and widens upwards; at its foot it throws a skirt of dust.
      const bent = f(sin(h.mul(2.6).add(t.mul(0.33))).mul(0.3).mul(h).add(sin(h.mul(7).sub(t.mul(0.9))).mul(0.055)).add(h.mul(0.16)));
      const r = f(float(0.11).add(h.pow(1.4).mul(0.26)).add(exp(h.mul(-20)).mul(0.3)));
      const q = f(s.sub(bent).div(r));
      const inside = f(q.clamp(-0.999, 0.999));
      const deep = f(sqrt(max(float(1).sub(inside.mul(inside)), 0)));
      const angle = f(asin(inside));
      const wound = (a: F, k: number, seed: number): F => f(bakedNoise(v3(vec3(cos(a).mul(k), sin(a).mul(k).add(seed), h.mul(5.5 * k).sub(t.mul(0.55)).add(a.mul(0.35))))));
      const spins = f(t.mul(2.7).sub(h.mul(3)));
      const front = f(angle.add(spins));
      const back = f(float(Math.PI).sub(angle).add(spins));
      // Beside the pillar there is only a thin haze, without a grain of its own.
      const within = f(smoothstep(1.35, 0.92, abs(q)));
      const threads = f(wound(front, 1.1, 0).mul(0.75).add(wound(front, 2.7, 3.1).mul(0.5)).add(wound(back, 1.1, 0).mul(0.45)).mul(within));
      const cloak = f(exp(abs(q).mul(-1.15)).mul(0.2).mul(smoothstep(0.85, 0.3, abs(s))));
      const body = f(deep.mul(threads.mul(0.9).add(0.72).max(0)));
      const much = f(body.mul(1.5).add(cloak).mul(smoothstep(1, 0.55, h)).mul(smoothstep(0, 0.02, h)));
      const alpha = f(exp(much.mul(-1.7)).oneMinus().mul(smoothstep(1, 0.72, abs(s))).mul(g.devil).mul(0.92));
      const dir = v3(normalize(vec3(positionWorld.x.sub(EYE[0]), positionWorld.y.sub(EYE[1]), positionWorld.z.sub(EYE[2]))));
      const dark = f(smoothstep(0.42, 0.12, g.day));
      // The side towards the sun is lit, and light comes through its thin edges.
      const side = f(inside.mul(-0.32).add(0.72).add(deep.oneMinus().mul(0.35)));
      const lit = v3(vec3(0.8, 0.48, 0.27).mul(c.sun.mul(side.mul(0.3).mul(sunOver(g, f(float(5)), 3))).add(c.sky.mul(0.85)).add(c.night.mul(dark.mul(0.5).add(0.22))).add(c.bounce.mul(0.3))).mul(threads.mul(0.4).add(1)));
      // Dry dust that rubs against dust is charged: at night a faint light runs through it.
      const charge = f(smoothstep(-0.25, 1.3, threads).mul(deep.mul(0.6).add(0.4)).mul(within).mul(dark));
      const shine = v3(vec3(0.16, 0.3, 1.0).mul(charge).mul(0.8));
      const haze = f(exp(float(-240 / 7000).mul(g.dust)).oneMinus());
      const out = v3(mix(lit, c.haze, haze).add(shine));
      pillar.colorNode = vec4(asShown(v3(out.mul(calm(dir, 0.5))), 1.08).mul(presence), alpha.mul(presence));
      pillar.mrtNode = mrt({ emissive: vec4(shine.mul(alpha).mul(0.35).mul(presence), alpha) });
    }
    pillar.transparent = true;
    pillar.depthWrite = false;
    pillar.side = DoubleSide;
    pillar.fog = false;
    pillar.userData.ownNight = true;
    const quad = new Mesh(new PlaneGeometry(size.w * METRE, size.h * METRE), pillar);
    quad.name = 'dust:whirlwind';
    quad.frustumCulled = false;
    // Before the canyon, behind the ground.
    quad.renderOrder = -9.6;
    quad.visible = false;
    group.add(quad);
    let age = 1e4;
    let strength = 1;

    return {
      object: group,
      reactive: { drift, wind, spark, grains: cloud.reactive.density },
      update(frame) {
        tick(ctx, g, frame);
        g.windGain = Math.max(0, wind.value);
        const blows = g.blow.value > 0.23;
        for (const m of sheets) m.visible = blows && presence.value > 1e-3;
        cloud.object.visible = blows;
        age += Math.min(frame.dt, 0.1);
        const { x, z: away, much } = devilAt(age);
        g.devil.value = much * strength * Math.min(1, ctx.uniforms.worldEvents.value);
        g.devilAt.value.set(x, 0, away);
        quad.visible = g.devil.value > 0.004;
        // Thin air carries only the low part of the wind's voice; it never whistles.
        ctx.sounds.weather?.({ rain: 0, wind: Math.min(0.7, 0.06 + 0.34 * g.blow.value) * frame.presence, gust: Math.min(0.34, 0.3 * gustAt(g.gustAge) * g.gustPower) * frame.presence });
        if (!quad.visible) return;
        // The floor of the canyon lies lower than the ground here.
        quad.position.set(...inWorld(x, size.h / 2 - 5, away));
        quad.rotation.y = Math.atan2(-x, -away);
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        const quadClear = e.lines >= 4 || e.perfectClear;
        sendGust(g, quadClear ? 1.35 : 0.5 + e.lines * 0.18 + Math.min(4, e.combo) * 0.05);
        if (quadClear) {
          // A second one while the first still walks only makes it stronger.
          if (age > DEVIL.lives - DEVIL.goes) age = 0;
          strength = 1;
        }
      },
      onCall(call) {
        if (call.action === 'pass') sendGust(g, 0.45 * call.strength);
        else if (call.action === 'reveal' && age > DEVIL.lives) {
          age = 0;
          strength = 0.55 * Math.min(1.4, call.strength);
        }
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const m of sheets) m.geometry.dispose();
        sheet.dispose();
        quad.geometry.dispose();
        pillar.dispose();
        cloud.dispose();
        releaseMars(ctx);
      },
    };
  },
};
