import { BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, Vector4 } from 'three/webgpu';
import { Fn, Loop, attribute, cos, cross, exp, float, floor, fract, int, length, max, mix, mrt, normalize, positionGeometry, sin, smoothstep, uniformArray, varying, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, pixelSize, z, type ComponentFactory } from '@prismfall/sdk';
import { EARLIER, f, facing, flashOn, galeOf, inGale, lampsOn, releaseGale, risen, sideOf, sunDir, tick, v2, v3, v4, type F, type Gale, type V2, type V3 } from './air';
import { AHEAD, DOWNWIND, EYE, SPEED } from './place';
import { calmLevel, greatShare } from './sea';

const schema = z.object({
  /** Clouds of spray that the wind tears from the crests, and drops that her bow throws up. */
  crests: z.number().int().min(0).max(6000).default(2600),
  bow: z.number().int().min(0).max(9000).default(5400),
  density: z.number().min(0).max(3).default(1),
});
type Params = z.infer<typeof schema>;

/** How often her bow throws water up at once at most, and how long it is in the air (seconds). */
const BURSTS = 3;
const FLIGHT = 3.4;
/** Fingers of water in a burst, half of them to each side of her stem. */
const FINGERS = 44;

const seeds = (count: number, seed: number): Float32Array => {
  let a = seed >>> 0;
  return Float32Array.from({ length: count * 4 }, () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
};

function sheets(count: number, seed: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('sprayIs', new InstancedBufferAttribute(seeds(count, seed), 4));
  g.instanceCount = count;
  return g;
}

/** A number 0..1 for the n-th life of a particle. */
const chance = (own: F, life: F, k: number): F => f(fract(sin(own.mul(127.1 + k * 31.7).add(life.mul(311.7 + k * 17.3))).mul(43758.5453)));

/** The great waves at a place of rest as they were `ago` seconds ago: where the water was, and how far pushed together. To be called inside `Fn`. */
function wasAt(g: Gale, q: V2, share: F, ago: F): { readonly move: V3; readonly pinch: F } {
  const move = vec3(0, 0, 0).toVar();
  const pinch = float(0).toVar();
  Loop({ start: int(0), end: int(g.great.length) }, ({ i }) => {
    const w = v4(g.greatIs.element(i));
    const p = v4(g.greatNow.element(i));
    // As the ship meets it: she sails with the waves, and so they turn more slowly for her.
    const pace = f(p.y.div(EARLIER[0]).sub(w.x.mul(AHEAD.x * SPEED).add(w.y.mul(AHEAD.z * SPEED))));
    const at = f(w.x.mul(q.x).add(w.y.mul(q.y)).add(p.x).add(pace.mul(ago)));
    const a = f(w.w.mul(share));
    move.addAssign(vec3(w.x.div(w.z).mul(sin(at)).mul(a).negate(), cos(at).mul(a), w.y.div(w.z).mul(sin(at)).mul(a).negate()));
    pinch.addAssign(cos(at).mul(a).mul(w.z));
  });
  return { move: v3(move), pinch: f(pinch) };
}

/** Spray: where a crest breaks the wind tears it off and carries it away as a veil; and when her bow goes into a wave, the wave comes over it. */
export const sprayLayer: ComponentFactory<Params> = {
  type: 'stormSpray',
  version: 1,
  description: 'Spray that the wind tears from breaking crests, and the water that comes over the bow of the ship when she plunges into a wave; after a QUAD by day a whole sea of it.',
  schema,
  create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const presence = floatUniform(1);
    const density = floatUniform(p.density);
    const share = ctx.quality.detail === 'low' ? 0.3 : ctx.quality.detail === 'medium' ? 0.6 : 1;
    const group = new Group();
    group.name = 'spray';
    const materials: MeshBasicNodeMaterial[] = [];

    const vAt = varyingProperty('vec3', 'vSprayAt');
    const vHow = varyingProperty('float', 'vSprayHow');
    const vOwn = varyingProperty('vec3', 'vSprayOwn');
    const vDrop = varyingProperty('float', 'vSprayDrop');
    const is = v4(attribute<'vec4'>('sprayIs', 'vec4'));

    /** A veil of drops: torn at its edges, lit through by the sun. `holes`: 0 a cloud of small drops .. 1 lace. */
    const veil = (name: string, place: V3, holes: number): MeshBasicNodeMaterial => {
      const m = new MeshBasicNodeMaterial();
      m.name = name;
      m.positionNode = place;
      const q = v2(varying(v2(vec2(positionGeometry.x, positionGeometry.y))));
      const at = v3(vAt);
      const own = v3(vOwn);
      const { dir, far } = facing(at);
      const r = f(length(q));
      // Drawn out along its way: threads and drops, with holes between them.
      const broad = f(bakedNoise(v3(vec3(q.x.mul(0.9).add(own.x.mul(19)), q.y.mul(1.7).add(own.y.mul(23)), own.z.mul(0.9).add(own.x.mul(7))))));
      const threads = f(bakedNoise(v3(vec3(q.x.mul(2.2).add(own.y.mul(31)).sub(own.z.mul(1.5)), q.y.mul(8.5), own.x.mul(13)))));
      const drops = f(bakedNoise(v3(vec3(q.x.mul(9).add(own.x.mul(41)), q.y.mul(15), own.y.mul(9)))));
      const torn = f(broad.mul(0.5).add(threads.mul(0.4)).add(drops.mul(0.42)));
      const veiled = f(smoothstep(1, 0.1, r.add(broad.mul(0.42))).mul(smoothstep(-0.3 + holes * 0.22, 0.42 + holes * 0.1, torn)));
      // A single drop is round.
      const shape = f(mix(veiled, smoothstep(1, 0.4, r), f(vDrop)));
      const toEye = v3(dir.negate());
      const flash = flashOn(g, at, toEye, 1);
      const lamps = lampsOn(g, at, toEye, 1, 8);
      const sun = f(risen(g).mul(max(sunDir(g).y, 0).mul(0.25).add(0.75)));
      const light = v3(c.sky.mul(0.82).add(c.sun.mul(sun.mul(0.36))).add(c.flash.mul(flash.mul(0.75))).add(v3(mix(c.fire, c.flash, 0.45)).mul(lamps.x.mul(0.42))).add(c.lamp.mul(lamps.y.mul(0.8))));
      // No two fingers are equally bright: some stand in the shadow of the others.
      const shade = f(mix(float(0.86), own.x.mul(0.34).add(0.64), holes));
      const color = v3(v3(varying(inGale(g, light, dir, far))).mul(threads.mul(0.22).add(broad.mul(0.16)).add(shade)));
      const alpha = f(shape.mul(f(vHow)).mul(mix(float(0.3), 1, sideOf(dir, 8, 17))).mul(presence).clamp(0, 0.95));
      m.colorNode = vec4(asShown(color, 1.02), alpha);
      m.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
      m.transparent = true;
      m.depthWrite = false;
      m.blending = NormalBlending;
      m.fog = false;
      m.userData.ownNight = true;
      materials.push(m);
      return m;
    };
    /** A quad that faces the eye, drawn out along a way. */
    const quad = (at: V3, way: V3, wide: F, long: F): V3 => {
      const { dir } = facing(at);
      const along = v3(normalize(way.sub(dir.mul(way.dot(dir))).add(vec3(1e-4, 0, 0))));
      const across = v3(normalize(cross(along, dir)));
      return v3(at.add(along.mul(positionGeometry.x.mul(long))).add(across.mul(positionGeometry.y.mul(wide))));
    };

    // ---- From the crests. Each veil lives a second or two, and looks for a breaking crest along the wind at the beginning of every life
    const crests = Math.round(p.crests * share);
    if (crests > 0) {
      const place = Fn(() => {
        const long = f(is.x.mul(1.1).add(1.5));
        const clock = f(g.time.div(long).add(is.y));
        const life = f(floor(clock));
        const age = f(fract(clock).mul(long));
        const [h1, h2, h3] = [chance(is.z, life, 0), chance(is.w, life, 1), chance(is.x, life, 2)];
        const far = f(float(30).mul(exp(h1.mul(2.75))));
        const way = f(h2.sub(0.5).mul(1.75));
        const from = v2(vec2(sin(way).mul(far).add(EYE.x), float(EYE.z).sub(cos(way).mul(far))));
        const step = 13;
        const best = vec4(0, -50, 0, 0).toVar();
        const highest = float(-1).toVar();
        const waves = greatShare(g, far);
        Loop({ start: int(0), end: int(6) }, ({ i }) => {
          const off = f(float(i).sub(2.5).add(h3.sub(0.5)).mul(step));
          const q = v2(from.add(vec2(DOWNWIND.x, DOWNWIND.z).mul(off)));
          const there = wasAt(g, q, waves, age);
          const better = f(there.pinch.greaterThan(highest).select(float(1), float(0)));
          best.assign(mix(best, vec4(q.x.add(there.move.x), there.move.y, q.y.add(there.move.z), 0), better));
          highest.assign(max(highest, there.pinch));
        });
        const breaks = f(smoothstep(0.26, 0.5, highest).mul(g.gust.mul(0.5).add(0.6)));
        // The wind takes it along, faster than the ship sails; it settles slowly.
        const wind = f(g.gust.mul(7).add(11).mul(h2.mul(0.5).add(0.65)));
        const [vx, vz] = [f(wind.mul(DOWNWIND.x).sub(AHEAD.x * SPEED)), f(wind.mul(DOWNWIND.z).sub(AHEAD.z * SPEED))];
        const rise = f(h3.mul(2.6).add(1.2));
        const at = v3(vec3(best.x.add(vx.mul(age)), best.y.add(calmLevel(far)).add(0.5).add(rise.mul(age)).sub(age.mul(age).mul(1.25)), best.z.add(vz.mul(age)))).toVar();
        const grown = f(age.mul(1.1).add(0.75).mul(h1.mul(0.5).add(0.75)));
        vAt.assign(at);
        vOwn.assign(vec3(h1, h2, age));
        vDrop.assign(0);
        // None in the face of the viewer.
        const clear = f(smoothstep(24, 40, f(length(at.xz.sub(vec2(EYE.x, EYE.z))))));
        const how = f(breaks.mul(smoothstep(0, 0.3, age.div(long))).mul(smoothstep(1, 0.4, age.div(long))).mul(clear).mul(density));
        vHow.assign(how.mul(0.72));
        const there = f(how.greaterThan(0.01).select(float(1), float(0)));
        return quad(v3(at), v3(vec3(vx, rise.sub(age.mul(2.5)), vz)), f(grown.mul(there)), f(grown.mul(3.1).mul(there)));
      })();
      const mesh = new Mesh(sheets(crests, 31), veil('storm-spindrift', v3(place), 0));
      mesh.name = 'spray:particles';
      mesh.renderOrder = 952;
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    // ---- From her bow: a few bursts at a time, each with the particles of its own
    const bursts = Array.from({ length: BURSTS }, () => new Vector4(-100, 0, 0, 0));
    const burstAt = uniformArray(bursts, 'vec4');
    const bow = Math.round((p.bow * share) / BURSTS) * BURSTS;
    if (bow > 0) {
      const which = f(floor(is.y.mul(BURSTS)));
      const place = Fn(() => {
        const burst = v4(burstAt.element(int(which)));
        const own = f(fract(is.y.mul(BURSTS)));
        const power = f(burst.y);
        // What it is: a single drop, a piece of one of the fingers the water leaps up in, or the mist that is left of them.
        const drops = f(own.lessThan(0.62).select(float(1), float(0)));
        const mist = f(own.greaterThan(0.93).select(float(1), float(0)));
        const finger = f(floor(is.x.mul(FINGERS)));
        const [j1, j2, j3] = [chance(f(finger.add(0.5).div(FINGERS)), f(burst.z), 0), chance(f(finger.add(0.5).div(FINGERS)), f(burst.z), 1), chance(f(finger.add(0.5).div(FINGERS)), f(burst.z), 2)];
        const side = f(fract(finger.mul(0.5)).lessThan(0.25).select(float(-1), float(1)));
        // Her stem goes in first; further aft the water comes a moment later and not so high.
        const aft = f(floor(finger.mul(0.5)).add(j1).div(FINGERS / 2).pow(1.35));
        const foot = f(is.z);
        const age = f(g.time.sub(burst.x).sub(aft.mul(0.3)).sub(foot.mul(mix(float(0.22), 0.34, drops))).sub(mist.mul(is.w).mul(0.35))).toVar();
        const alive = f(age.greaterThan(0).select(float(1), float(0)).mul(age.lessThan(FLIGHT).select(float(1), float(0))).mul(power.greaterThan(0.01).select(float(1), float(0))));
        const start = v3(vec3(side.mul(aft.mul(1.7).add(0.4)), j2.mul(0.7).add(0.2), float(15.7).sub(aft.mul(9.5))));
        // The tip of a finger is faster than its foot, and so it draws itself out.
        const speed = f(power.sqrt().mul(j2.mul(0.62).add(0.56)).mul(foot.mul(-0.5).add(1)));
        const loose = f(mix(float(0.35), 1.7, drops));
        const strays = v3(vec3(is.w.sub(0.5), fract(is.w.mul(7.13)).sub(0.5), fract(is.w.mul(13.7)).sub(0.5)).mul(loose).mul(2));
        const leap = v3(vec3(side.mul(j3.mul(4.6).add(aft.mul(2.4)).add(1.6)), float(11.8).sub(aft.mul(5)), float(4.4).sub(aft.mul(5.5)).add(j1.mul(1.4))).mul(speed).add(strays));
        const from = v3(g.ship.mul(vec4(start, 1)).xyz);
        const v0 = v3(g.ship.mul(vec4(leap, 0)).xyz);
        // Veils of small drops are soon as slow as the air round them; large drops fly on.
        const drag = f(mix(float(1), 0.3, drops));
        const slowed = f(exp(age.mul(drag).negate()).oneMinus().div(drag));
        const wind = v3(vec3(DOWNWIND.x, 0, DOWNWIND.z).mul(g.gust.mul(5).add(9)).sub(vec3(AHEAD.x, 0, AHEAD.z).mul(SPEED)));
        const fall = f(mix(mix(float(3), 0.9, mist), 4.7, drops));
        const at = v3(from.add(v0.mul(slowed)).add(wind.mul(age.sub(slowed))).sub(vec3(0, age.mul(age).mul(fall), 0))).toVar();
        const way = v3(v0.mul(exp(age.mul(drag).negate())).add(wind.mul(exp(age.mul(drag).negate()).oneMinus())).sub(vec3(0, age.mul(fall).mul(2), 0)));
        const wide = f(mix(age.mul(0.6).add(0.2).mul(j3.mul(0.5).add(0.75)), age.mul(1.05).add(1.1).mul(is.w.mul(0.6).add(0.7)), mist).mul(power.mul(0.25).add(0.7)));
        // A drop is finer than a point of the screen: it is drawn as wide as one, and fainter. In the time one looks at it, it flies a little way.
        const pixel = f(pixelSize(f(length(at.sub(vec3(EYE.x, EYE.y, EYE.z))))));
        const drop = f(is.w.pow(4).mul(0.05).add(0.016));
        const grown = f(mix(wide, max(drop, pixel.mul(0.62)), drops));
        const faint = f(drop.div(max(drop, pixel.mul(0.62))));
        vAt.assign(at);
        vOwn.assign(vec3(j1, is.x, age));
        vDrop.assign(drops);
        const lace = f(smoothstep(0, 0.07, age).mul(smoothstep(1.75, 0.25, age)));
        const haze = f(smoothstep(0.15, 0.8, age).mul(smoothstep(FLIGHT, 0.9, age)).mul(0.12));
        const fades = f(mix(mix(lace, haze, mist).mul(mix(float(0.62), 0.86, risen(g))), smoothstep(2.3, 0.6, age).mul(faint), drops));
        vHow.assign(fades.mul(alive).mul(density));
        const long = f(mix(grown.mul(mix(float(2.3), 1.3, mist)), grown.add(length(way).mul(0.006)), drops));
        return quad(v3(at), way, f(grown.mul(alive)), f(long.mul(alive)));
      })();
      const mesh = new Mesh(sheets(bow, 57), veil('storm-bow-wave', v3(place), 1));
      mesh.name = 'bow:particles';
      mesh.renderOrder = 953;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    let thrown = 0;
    const burst = (power: number): void => {
      // The one that has been in the air for the longest makes room. No burst looks like the one before.
      const next = bursts.reduce((oldest, b, i) => (b.x < bursts[oldest]!.x ? i : oldest), 0);
      bursts[next]!.set(g.time.value, power, (++thrown * 0.61803) % 1, 0);
    };
    const plunged = (power: number): void => burst(power * (g.reduced ? 0.5 : 1));
    g.onPlunge.add(plunged);

    return {
      object: group,
      reactive: { density },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (e.kind !== 'clear' || events <= 0) return;
        const four = e.lines >= 4 || e.perfectClear;
        burst((four ? 1.75 : 0.35 + 0.16 * e.lines) * events * (g.reduced ? 0.5 : 1));
      },
      onCall(call) {
        if (call.action === 'burst') burst(Number(call.params.power ?? 1.2) * Math.min(1.2, call.strength));
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        g.onPlunge.delete(plunged);
        group.traverse((o) => (o as Mesh).geometry?.dispose());
        for (const m of materials) m.dispose();
        releaseGale(ctx);
      },
    };
  },
};
