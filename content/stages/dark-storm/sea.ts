import { BufferAttribute, BufferGeometry, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, RepeatWrapping, TextureLoader, type Texture } from 'three/webgpu';
import { Fn, Loop, abs, cos, dot, exp, float, int, length, max, mix, mrt, normalize, positionGeometry, pow, reflect, rtt, sin, smoothstep, sqrt, texture, uv, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { EARLIER, LAMPS, drawn, f, facing, flashOn, galeOf, gustOn, inGale, lampsOn, releaseGale, risen, sendGust, sideOf, sunDir, tick, v2, v3, v4, type F, type Gale, type PatchState, type V2, type V3, type V4 } from './air';
import { cloudsOf, releaseClouds, skyColour } from './clouds';
import { AHEAD, DOWNWIND, EYE, SEA, SHIP_AT } from './place';
import { CALM, CHOP, GRAVITY, RIPPLES } from './waves';

const schema = z.object({
  /** Times the foam on it. */
  foam: z.number().min(0).max(3).default(1),
  /** Times the small waves and the ripples. */
  rough: z.number().min(0).max(3).default(1),
  /** Share of its light it keeps straight behind and under the board. */
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

/** The mesh: points round the eye's foot, close together in front and wide behind; ring after ring, each a little further than the last. */
export function seaMesh(share: number): BufferGeometry {
  const angles: number[] = [];
  const front = 56;
  const across = Math.round(300 * share);
  for (let i = 0; i <= across; i++) angles.push(-front + (2 * front * i) / across);
  const behind = Math.round(46 * share);
  for (let i = 1; i < behind; i++) angles.push(front + ((360 - 2 * front) * i) / behind);
  const rings: number[] = [];
  for (let r = 15; r < 11_000; ) {
    rings.push(r);
    // As fine as the waves need as far as one sees them one by one.
    r *= 1 + (r < 1300 ? 0.0098 : 0.045) / share;
  }
  const [n, m] = [angles.length, rings.length];
  const at = new Float32Array(n * m * 3);
  const index = new Uint32Array((m - 1) * n * 6);
  let o = 0;
  for (const r of rings) for (const a of angles) {
    at[o++] = Math.sin((a * Math.PI) / 180) * r;
    at[o++] = 0;
    at[o++] = -Math.cos((a * Math.PI) / 180) * r;
  }
  o = 0;
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) {
    const [a, b] = [j * n + i, j * n + ((i + 1) % n)];
    index.set([a, b, a + n, b, b + n, a + n], o);
    o += 6;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(at, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

interface Drawn {
  readonly at: (uv: V2) => V4;
  readonly still: (uv: V2) => V4;
  dispose(): void;
}

/** Adds up the waves of a patch into a picture that can be laid beside itself: `sum` gives what one wave adds at an angle of its circle. */
function patchPicture(patch: PatchState, side: number, size: number, name: string, sum: (w: { readonly k: F; readonly way: V2; readonly a: F; readonly at: F; readonly speed: F }) => V4): Drawn {
  const picture = Fn(() => {
    const q = v2(uv().mul(side));
    const out = vec4(0, 0, 0, 0).toVar();
    Loop({ start: int(0), end: int(patch.waves.length) }, ({ i }) => {
      const w = v4(patch.node.element(i));
      const k = f(length(w.xy));
      out.addAssign(sum({ k, way: v2(w.xy.div(k)), a: f(w.z), at: f(w.x.mul(q.x).add(w.y.mul(q.y)).add(w.w)), speed: f(sqrt(k.mul(GRAVITY))) }));
    });
    return out;
  })();
  const node = rtt(picture, size, size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 8, depthBuffer: false } as object) as unknown as { name: string; sample(uv: unknown): V4 & { level(l: unknown): V4 }; dispose(): void };
  node.name = name;
  return { at: (p) => v4(node.sample(p)), still: (p) => v4(node.sample(p).level(float(0))), dispose: () => node.dispose() };
}

/** What a place of the sea is like for what floats on it or flies from it. */
export interface GreatSea {
  /** How far the water there has been carried from where it rests (metres). */
  readonly move: V3;
  readonly lean: V2;
  /** How far it is pushed together: now, and at the moments of `EARLIER`. */
  readonly pinch: V4;
}
/** The great waves at a place of rest, for a vertex shader. To be called inside `Fn`. */
export function greatSea(g: Gale, q: V2, share: F): GreatSea {
  const move = vec3(0, 0, 0).toVar();
  const lean = vec2(0, 0).toVar();
  const pinch = vec4(0, 0, 0, 0).toVar();
  Loop({ start: int(0), end: int(g.great.length) }, ({ i }) => {
    const w = v4(g.greatIs.element(i));
    const p = v4(g.greatNow.element(i));
    const at = f(w.x.mul(q.x).add(w.y.mul(q.y)).add(p.x));
    const a = f(w.w.mul(share));
    const [s, c] = [f(sin(at).mul(a)), f(cos(at).mul(a))];
    move.addAssign(vec3(w.x.div(w.z).mul(s).negate(), c, w.y.div(w.z).mul(s).negate()));
    lean.addAssign(vec2(w.x.mul(s).negate(), w.y.mul(s).negate()));
    pinch.addAssign(vec4(c, cos(at.add(p.y)).mul(a), cos(at.add(p.z)).mul(a), cos(at.add(p.w)).mul(a)).mul(w.z));
  });
  return { move: v3(move), lean: v2(lean), pinch: v4(pinch) };
}
/** How much of the great waves is left so many metres from the eye: less close by, under the board, and none where the mesh is too coarse for them. */
export const greatShare = (g: Gale, far: F): F => f(g.swell.mul(mix(float(CALM.least), 1, smoothstep(CALM.from, CALM.to, far))).mul(smoothstep(7000, 1500, far)));
/** Height of the calm water so many metres from the eye. */
export const calmLevel = (far: F): F => f(smoothstep(CALM.to, CALM.from, far).mul(-CALM.lower).add(SEA));

/** The sea off the Cape of Storms. Its great waves carry the smaller ones, foam lies where it breaks and for a while where it broke, and the sky is seen in it. */
export const seaLayer: ComponentFactory<Params> = {
  type: 'stormSea',
  version: 1,
  description: 'A sea in a storm: great waves that lift the ship, smaller ones on them, foam that breaks from their crests and stays on the water in nets and streaks.',
  schema,
  async create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const clouds = cloudsOf(ctx, g);
    const { detail } = ctx.quality;
    const low = detail === 'low';
    const presence = floatUniform(1);
    const foamGain = floatUniform(p.foam);
    const roughGain = floatUniform(p.rough);

    const url = ctx.assets.url('textures/foam.webp');
    if (!url) throw new Error('textures/foam.webp is missing: node scripts/build-storm.ts foam');
    const net: Texture = await new TextureLoader().loadAsync(url);
    net.colorSpace = NoColorSpace;
    net.wrapS = net.wrapT = RepeatWrapping;
    net.minFilter = LinearMipmapLinearFilter;
    net.anisotropy = low ? 2 : 8;

    // ---- The smaller waves: two patches, each drawn once a frame
    const size = low ? 128 : 256;
    const chopMoves = patchPicture(g.chop, CHOP.side, size, 'storm chop', (w) => v4(vec4(w.way.x.mul(sin(w.at)).negate(), cos(w.at), w.way.y.mul(sin(w.at)).negate(), w.k.mul(cos(w.at))).mul(w.a)));
    const chopLeans = patchPicture(g.chop, CHOP.side, size, 'storm chop slopes', (w) => v4(vec4(w.way.x.mul(sin(w.at)).negate(), w.way.y.mul(sin(w.at)).negate(), cos(w.at.add(w.speed.mul(EARLIER[0]))), cos(w.at.add(w.speed.mul(EARLIER[1])))).mul(w.a.mul(w.k))));
    const ripples = patchPicture(g.ripples, RIPPLES.side, size, 'storm ripples', (w) => v4(vec4(w.way.x.mul(sin(w.at)).negate(), w.way.y.mul(sin(w.at)).negate(), cos(w.at), 0).mul(w.a.mul(w.k))));

    // ---- Where the water is
    const vAt = varyingProperty('vec3', 'vSeaAt');
    const vRest = varyingProperty('vec2', 'vSeaRest');
    const vLean = varyingProperty('vec2', 'vSeaLean');
    const vPinch = varyingProperty('vec4', 'vSeaPinch');
    const material = new MeshBasicNodeMaterial();
    material.name = 'storm-sea';
    material.positionNode = Fn(() => {
      const rest = positionGeometry;
      const q = v2(vec2(rest.x.add(EYE.x), rest.z.add(EYE.z)));
      const far = f(length(rest.xz));
      const great = greatSea(g, q, greatShare(g, far));
      const small = v3(chopMoves.still(v2(q.add(g.sailed).div(CHOP.side))).xyz.mul(smoothstep(460, 160, far)).mul(roughGain));
      const at = v3(vec3(q.x, calmLevel(far), q.y).add(great.move).add(small)).toVar();
      vAt.assign(at);
      vRest.assign(q);
      vLean.assign(great.lean);
      vPinch.assign(great.pinch);
      return drawn(v3(at));
    })();

    // ---- What one sees of it
    const at = v3(vAt);
    // The place in the water itself, which stays behind while the viewer sails on.
    const rest = v2(vRest.add(g.sailed));
    const { dir, far } = facing(at);
    const gust = gustOn(g, far);
    const windy = f(g.gust.mul(0.18).add(0.9).add(gust.mul(0.9)));
    const chopNow = chopMoves.at(v2(rest.div(CHOP.side)));
    const chop = chopLeans.at(v2(rest.div(CHOP.side)));
    // The same ripples twice, turned and smaller the second time: so nobody sees that they repeat.
    const r1 = ripples.at(v2(rest.div(RIPPLES.side)));
    const turned = v2(vec2(rest.x.mul(0.8).sub(rest.y.mul(0.6)), rest.x.mul(0.6).add(rest.y.mul(0.8))));
    const r2 = ripples.at(v2(turned.div(RIPPLES.side * 0.31)));
    const fine = v2(vec2(r1.x.add(r2.x.mul(0.8).add(r2.y.mul(0.6)).mul(0.55)), r1.y.add(r2.y.mul(0.8).sub(r2.x.mul(0.6)).mul(0.55))));
    const pinched = f(vPinch.x.add(chopNow.w.mul(roughGain)));
    const slope = v2(v2(vLean).add(chop.xy.mul(roughGain)).add(fine.mul(windy).mul(roughGain)).div(pinched.mul(-0.7).add(1).max(0.42)));
    const normal = v3(normalize(vec3(slope.x.negate(), 1, slope.y.negate())));
    const high = f(at.y.sub(calmLevel(far)));

    // Foam: thick where it breaks just now, a net with holes where it broke before, lines along the wind where it broke long ago.
    const breaks = (pinch: F, from: number, to: number): F => f(smoothstep(from, to, pinch));
    const fresh = f(breaks(pinched, 0.3, 0.56).mul(foamGain).mul(mix(float(0.3), 1, smoothstep(26, 62, far))).clamp(0, 1));
    const left = f(max(max(breaks(f(vPinch.y.add(chop.z.mul(roughGain))), 0.27, 0.55).mul(0.74), breaks(f(vPinch.z.add(chop.w.mul(roughGain))), 0.27, 0.58).mul(0.54)), breaks(f(vPinch.w), 0.2, 0.46).mul(0.36)));
    const along = f(rest.x.mul(DOWNWIND.x).add(rest.y.mul(DOWNWIND.z)));
    const across = f(rest.y.mul(DOWNWIND.x).sub(rest.x.mul(DOWNWIND.z)));
    const web = v4(texture(net, rest.div(23)));
    const wide = v4(texture(net, turned.div(67)));
    // Close by one sees the bubbles in it as well.
    const bubbles = low ? web : v4(texture(net, turned.div(6.7)));
    const lines = v4(texture(net, vec2(along.div(150), across.div(31))));
    // The ship: foam where her sides part the water, and the way she has come.
    const [sx, sz] = [f(at.x.sub(SHIP_AT.x)), f(at.z.sub(SHIP_AT.z))];
    const on = f(sx.mul(AHEAD.x).add(sz.mul(AHEAD.z)));
    const by = f(abs(sx.mul(AHEAD.z).sub(sz.mul(AHEAD.x))));
    const beam = f(sqrt(on.div(17.5).pow(2).oneMinus().max(0.0)).mul(4.7));
    const beside = f(max(by.sub(beam), 0).add(max(abs(on).sub(17), 0).mul(0.8)));
    const wash = f(exp(beside.div(-1.5)).mul(0.95).add(exp(beside.div(-5)).mul(0.3)));
    const behind = f(smoothstep(-13, -19, on).mul(exp(on.add(16).div(55))).mul(exp(by.div(on.add(14).mul(-0.09).add(3.4)).pow(2).negate())).mul(0.85));
    const lying = f(left.mul(wide.x.mul(0.7).add(0.62)).add(gust.mul(0.2)).add(wash).add(behind).mul(foamGain).clamp(0, 0.97));
    // Far away the net is finer than a point of the picture: there only its share of the water is seen.
    const net0 = (value: F, much: F, soft: number): F => f(mix(smoothstep(much.oneMinus().sub(soft), much.oneMinus().add(soft), value), much, smoothstep(70, 330, far)));
    const lace = net0(f(web.x), lying, 0.13);
    const streak = f(net0(f(lines.x), f(smoothstep(0.35, 0.95, wide.x).mul(0.2).add(g.gust.mul(0.03)).add(gust.mul(0.14)).mul(foamGain)), 0.1).mul(0.42));
    const holes = f(web.x.mul(0.62).add(bubbles.x.mul(0.38)).sub(0.5));
    const thick = f(smoothstep(0.1, 0.74, fresh.mul(1.12).add(holes.mul(1.35).mul(fresh.mul(1.6).min(1)))));
    const foam = f(max(max(thick, lace.mul(smoothstep(0.02, 0.2, lying)).mul(0.86)), streak).clamp(0, 1));

    // The sky in it. The further away, the more waves lie in one point of the picture: the sky is blurred, and less of it comes back.
    const uneven = f(mix(float(0.15), 0.27, smoothstep(30, 800, far)).add(gust.mul(0.05)));
    const cosine = f(max(dot(normal, dir.negate()), 0.015));
    const glance = f(pow(cosine.oneMinus(), exp(uneven.mul(-2.69)).mul(5)).div(pow(uneven, 1.5).mul(22.7).add(1)));
    const mirrors = f(glance.mul(0.98).add(0.02));
    // Every ripple has its own piece of the sky, and all of them together a soft one.
    const broad = v2(v2(vLean).add(chop.xy.mul(roughGain)).add(fine.mul(0.3)).div(pinched.mul(-0.7).add(1).max(0.42)));
    const back = v3(reflect(dir, normalize(vec3(broad.x.negate(), 1, broad.y.negate()))));
    const up = v3(normalize(vec3(back.x, abs(back.y).add(uneven.mul(0.34)), back.z)));
    // Water keeps back the warm part of what it mirrors: sunlit clouds are silver in it.
    const sky = v3(skyColour(g, clouds, up, f(uneven.mul(9).add(3.2))).mul(mix(vec3(1, 1, 1), vec3(0.72, 0.9, 1.02), risen(g))));

    // The water's own light: dark where one looks down into it, green where a crest is thin and full of air.
    const sun = sunDir(g);
    const day = risen(g);
    const sunny = f(max(dot(normal, sun), 0).mul(day));
    const flash = flashOn(g, at, normal, 0.35);
    const lamps = lampsOn(g, at, normal, 0.4, 9);
    const thin = f(smoothstep(0.4, 5.2, high).mul(smoothstep(0.02, 0.42, dot(normal.xz, dir.xz.negate()).add(0.12))).add(lying.mul(0.3)).clamp(0, 1));
    const lit = f(mix(float(1), sunny.mul(0.75).add(0.42), day).add(flash.mul(1.7)));
    const body = v3(mix(c.deep, c.crest, thin.mul(0.72)).mul(lit));
    let water: V3 = v3(mix(body, sky, mirrors));

    // The light of her fires and lanterns, broken up by the waves.
    let glints: V3 = v3(vec3(0, 0, 0));
    if (!low) {
      for (let i = 0; i < LAMPS; i++) {
        const lamp = v4(g.lamps.element(i));
        const way = v3(lamp.xyz.sub(at));
        const d = f(length(way));
        const half = v3(normalize(way.div(d).sub(dir)));
        const steep = f(dot(normal, half).max(0.01));
        const spread = 0.17;
        const lobe = f(exp(steep.mul(steep).reciprocal().sub(1).div(-spread * spread)).div(steep.pow(4).mul(spread * spread * 4)));
        glints = v3(glints.add((i === LAMPS - 1 ? c.lamp : c.fire).mul(lamp.w.mul(lobe).div(d.mul(0.09).add(1)).mul(i === LAMPS - 1 ? 0.024 : 0.05))));
      }
    }
    water = v3(water.add(glints));

    // Foam has a surface of its own: what leans to the light is bright, its holes and edges lie in shadow.
    const towards = v2(vec2(sun.x, sun.z).mul(0.0035));
    const relief = f(web.x.sub(v4(texture(net, rest.div(23).add(towards))).x).mul(smoothstep(260, 60, far)));
    const grain = f(web.y.mul(0.3).add(0.74).add(relief.mul(1.5)).add(wide.x.sub(0.5).mul(0.24)).add(bubbles.x.sub(0.5).mul(smoothstep(190, 40, far)).mul(0.42)).clamp(0.35, 1.25));
    const white = v3(c.sky.mul(normal.y.mul(0.35).add(0.62)).add(c.sun.mul(sunny.mul(0.52))).add(c.flash.mul(flash)).add(c.fire.mul(lamps.x.mul(0.9))).add(c.lamp.mul(lamps.y)));
    const foamy = v3(white.mul(grain).mul(0.9));
    const side = sideOf(dir, 8, 24);
    const covered = f(foam.mul(mix(float(0.72), 1, side)));
    let color: V3 = v3(mix(water, foamy, covered));
    color = inGale(g, color, dir, far, at);
    color = v3(color.mul(mix(float(p.calm), 1, side)));
    material.colorNode = vec4(asShown(color, 1.06).mul(presence), 1);
    material.mrtNode = mrt({ emissive: vec4(glints.mul(0.25).mul(presence), 1) });
    material.fog = false;
    material.userData.ownNight = true;

    const mesh = new Mesh(seaMesh(low ? 0.5 : detail === 'medium' ? 0.72 : 1), material);
    mesh.name = 'sea';
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    const group = new Group();
    group.add(mesh);
    ctx.ground.setWaterLevel(SEA);

    return {
      object: group,
      reactive: { foam: foamGain, rough: roughGain, swell: g.swell },
      update(frame) {
        tick(ctx, g, frame);
      },
      onGameEvent(e) {
        const events = ctx.uniforms.worldEvents.value;
        if (e.kind !== 'clear' || events <= 0) return;
        sendGust(g, (e.lines >= 4 || e.perfectClear ? 1.25 : 0.42 + 0.2 * e.lines) * events);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        for (const picture of [chopMoves, chopLeans, ripples]) picture.dispose();
        net.dispose();
        ctx.ground.setWaterLevel(null);
        releaseClouds(ctx);
        releaseGale(ctx);
      },
    };
  },
};
