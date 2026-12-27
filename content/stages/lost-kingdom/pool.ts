import { BufferAttribute, BufferGeometry, HalfFloatType, LinearFilter, Mesh, MeshBasicNodeMaterial, NormalBlending, OrthographicCamera, RenderTarget, type Renderer, type Texture } from 'three/webgpu';
import { Fn, cameraPosition, dFdx, dot, exp, float, length, log2, max, mix, mrt, normalize, positionWorld, reflect, refract, select, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, zColor, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, sharedPicture, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { colorOf } from './hours';
import { calmNode, distant, fromEye, gathered, held, lightOn, lowMist, mistIn, placeAt, skyFires, skyLight, spotOf, unrooted } from './nodes';
import { ABSORBS, BOARD_AHEAD, DEEPEST, EYE, EYE_HIGH, FAR, MIRROR, MOST, SCALE, WATER_Y } from './place';
import { inPool, makeWaves, type Waves } from './waves';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** How strongly the waves bend what one sees in the water and on it. */
  waves: z.number().min(0).default(1),
  /** The small ripples a breath of wind draws. */
  ripples: z.number().min(0).default(1),
  /** How much of what stands round the pool is seen in it. */
  mirror: z.number().min(0).default(1),
  /** The bright lines on the bed. */
  lines: z.number().min(0).max(1).default(0.8),
  foam: z.number().min(0).default(1),
  /** The blocks' own light on the water at the board's foot. */
  blocks: z.object({ color: zColor.default('#1fdc98'), strength: z.number().min(0).default(0.85) }).prefault({}),
});
type Params = z.infer<typeof schema>;

interface Pictures {
  readonly paint: Texture;
  readonly open: Texture;
  readonly sun: Texture;
  readonly place: Texture;
}
interface Own {
  readonly exposure: F;
  readonly waves: F;
  readonly ripples: F;
  readonly mirror: F;
  readonly lines: F;
  readonly foam: F;
  readonly glow: F;
}

/** The water's surface: from the viewer's feet to the far shore, flat; everything that moves on it is in its light. */
function surface(): BufferGeometry {
  const [left, right, near, far] = [-16, 32, 1.2, 33];
  const at: number[] = [];
  const index: number[] = [];
  const [across, along] = [8, 8];
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= across; i++) at.push((left + ((right - left) * i) / across) * SCALE + EYE[0], WATER_Y, EYE[2] - (near + (far - near) * (j / along) ** 1.6) * SCALE);
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  shape.setIndex(index);
  return shape;
}

function water(air: Air, p: Params, own: Own, far: Pictures, mirrored: Pictures, alive: Texture | null, hanging: Texture, map: Texture, waves: Waves, stack: F, presence: F, fine: boolean): MeshBasicNodeMaterial {
  const { u } = air;
  const c = u.color;
  const t = f(u.time);
  const shade = Fn(() => {
    // The place on the water, as metres from the eye the pictures were drawn from; and as a place of the site.
    const at = fromEye(positionWorld);
    const eye = fromEye(cameraPosition);
    const way = v3(normalize(at.sub(eye)));
    const metres = f(length(at.sub(eye)));
    const ahead = f(at.z.negate().max(0.5));
    const p2 = v2(vec2(at.x, ahead));
    const spot = inPool(p2);

    // What the picture shows in this direction lies behind the surface, or stands before it.
    const [x, y] = [f(at.x.div(ahead)), f(at.y.div(ahead))];
    const straight = spotOf(FAR, x, y);
    const seenAhead = placeAt(far.place, straight).ahead;
    const under = f(seenAhead.div(ahead).sub(1).mul(EYE_HIGH));
    const wet = f(smoothstep(0.002, 0.05, under));
    const coarse = f(log2(max(length(dFdx(v2(straight.mul(vec2(FAR.wide, FAR.high))))), 0.01)).sub(0.35).max(0));

    // How the water leans: the waves, and the ripples of what wind there is. They come in patches.
    const near = f(smoothstep(9, 15, ahead).oneMinus());
    const moved = v4(fine ? mix(waves.at(spot), waves.smooth(spot), near) : waves.at(spot));
    const small = (by: number, speed: number, k: number): V2 => v2(vec2(bakedNoise(v3(vec3(p2.x.mul(by).add(t.mul(0.11 * by)), p2.y.mul(by).add(k), t.mul(speed)))), bakedNoise(v3(vec3(p2.x.mul(by).add(t.mul(0.11 * by)).add(k), p2.y.mul(by).add(9.4), t.mul(speed).add(3.1))))));
    const gust = f(smoothstep(-0.45, 0.6, bakedNoise(v3(vec3(p2.x.mul(0.21).add(t.mul(0.05)), p2.y.mul(0.27), t.mul(0.035))))).mul(0.8).add(0.2).mul(u.wind.mul(1.4).add(0.35)));
    const ripples = v2(small(1.9, 0.42, 5.3).mul(0.024).add(small(4.7, 0.8, 1.7).mul(0.02)).mul(gust).mul(own.ripples));
    // However steep a wave gets, water mirrors and bends only so far before it breaks.
    const steep = v2(moved.xy.mul(own.waves));
    const lean = v2(steep.div(length(steep).mul(2.4).add(1)).add(ripples));
    const normal = v3(normalize(vec3(lean.x.negate(), 1, lean.y)));

    // ---- through the surface: the bed, where the bent ray meets it
    const bent = v3(refract(way, v3(normalize(vec3(lean.x.mul(-0.7), 1, lean.y.mul(0.7)))), float(1 / 1.333)));
    const slant = f(float(1).div(bent.y.negate().max(0.2)));
    const deepHere = f(v4(texture(map, spot).level(float(0))).x.mul(DEEPEST));
    const meets = (deep: F): V3 => v3(at.add(bent.mul(slant).mul(deep)));
    const spotAt = (q: V3): V2 => spotOf(FAR, f(q.x.div(q.z.negate().max(0.5))), f(q.y.div(q.z.negate().max(0.5))));
    /** How far under the water the bed is at a spot of the picture. */
    const bedAt = (s: V2): F => f(placeAt(far.place, s).ahead.mul(float(FAR.to).sub(s.y.mul(FAR.to - FAR.from))).negate().sub(EYE_HIGH));
    const first = f(deepHere.min(under.max(0.02).mul(1.2)).max(0.02));
    const second = bedAt(spotAt(meets(first)));
    const guess = f(mix(first, second, 0.8).clamp(0.01, DEEPEST));
    const bed = spotAt(meets(guess));
    const third = bedAt(bed);
    // Where a stone stands in the way of the bent ray, one looks straight on.
    const free = third.greaterThan(-0.015);
    const seen = v2(select(free, bed, straight));
    const deep = f(select(free, third, under).clamp(0, DEEPEST));
    const taken = (which: Texture, s: V2, level: F): V3 => v3(v4(texture(which, s).level(level)).rgb);
    const paint = taken(far.paint, seen, coarse);
    const open = unrooted(taken(far.open, seen, coarse), MOST.open);
    const sun = unrooted(taken(far.sun, seen, coarse), MOST.sun);
    const hung = v3(v4(texture(hanging, seen).level(float(0))).rgb);
    const onBed = lightOn(air, { open, sun, jade: f(hung.z.mul(hung.z).mul(MOST.own)) });
    // Waves gather the light of sun and moon into lines: looked up where that light came through the surface.
    const place = v3(meets(deep));
    const light = v3(mix(u.moonward, u.sun, smoothstep(-2, 2, u.sunUp)));
    const came = v2(vec2(place.x, place.z.negate()).add(vec2(light.x, light.z.negate()).mul(deep).mul(0.72)));
    const hollow = f(waves.at(inPool(came)).z.mul(own.waves));
    // (Twice as strongly as real water would: a ring has to be seen among all the other lines.)
    const lens = f(float(1.2).div(hollow.mul(deep.max(0.5)).mul(0.5).add(1).max(0).add(0.2)).min(3.2));
    const lines = f(mix(float(1), gathered(v2(came.mul(1.05)), f(t.mul(0.8))).mul(lens), own.lines.mul(smoothstep(0.03, 0.5, deep))));
    const through = v3(exp(vec3(...ABSORBS).mul(deep.mul(slant).add(deep.mul(1.15))).negate()));
    const lit = v3(paint.mul(onBed.straight.mul(lines).add(onBed.other)).mul(through));
    // And the water itself shines, the deeper the more, with whatever light gets into it.
    const strong = f(open.x.mul(0.8).add(sun.x.mul(u.morning).add(sun.y.mul(u.late)).mul(0.55)).add(open.z.mul(u.amount.stars).mul(0.25)).min(1.2));
    const own_ = v3(v3(c.deep).mul(exp(deep.mul(slant).mul(-0.42)).oneMinus()).mul(strong));
    const below = v3(lit.add(own_));

    // ---- on the surface: what stands round the pool, seen from the eye's own reflection under it
    const shown = f(float(0.02).add(dot(way, normal).negate().max(0.02).oneMinus().pow(5).mul(0.98)));
    const thrown = v3(reflect(way, normal));
    const up = v3(normalize(vec3(thrown.x, thrown.y.max(0.02), thrown.z)));
    const flat = v3(vec3(at.x, EYE_HIGH, at.z));
    const there = placeAt(mirrored.place, spotOf(MIRROR, x, f(float(EYE_HIGH).div(ahead))));
    const on = f(there.ahead.div(ahead).sub(1).max(0.04).mul(length(flat)));
    const q = v3(flat.add(up.mul(on)));
    const [mx, my] = [f(q.x.div(q.z.negate().max(0.5))), f(q.y.div(q.z.negate().max(0.5)))];
    const mirrorSpot = spotOf(MIRROR, mx, my);
    const blurred = f(smoothstep(7, 26, ahead).mul(0.9));
    const mirrorSun = taken(mirrored.sun, mirrorSpot, blurred);
    const glows = placeAt(mirrored.place, mirrorSpot).third;
    const onMirrored = lightOn(air, { open: unrooted(taken(mirrored.open, mirrorSpot, blurred), MOST.open), sun: unrooted(mirrorSun, MOST.sun), jade: f(glows.mul(glows).mul(MOST.own)) });
    const things = distant(air, v3(taken(mirrored.paint, mirrorSpot, blurred).mul(onMirrored.straight.add(onMirrored.other))), up, f(metres.add(on)));
    const heaven = v3(skyLight(air, up).add(skyFires(air, up).min(2.4)));
    let above = v3(mix(heaven, things, smoothstep(0.1, 0.85, mirrorSun.z)));
    // And whatever moves: the fall with its spray, birds.
    if (alive) {
      const moves = v4(texture(alive, mirrorSpot).level(float(0)));
      above = v3(above.mul(moves.a.oneMinus()).add(moves.rgb));
    }
    // The board stands in the pool: where a thrown ray meets it, its blocks are seen in the water, or its dark pane.
    const toBoard = f(float(BOARD_AHEAD).sub(ahead).div(up.z.negate().max(0.05)));
    const [bx, by] = [f(at.x.add(up.x.mul(toBoard)).mul(SCALE)), f(up.y.mul(toBoard).mul(SCALE))];
    const inside = f(smoothstep(4.85, 5.05, bx.abs()).oneMinus().mul(smoothstep(0.28, 0.5, by)).mul(smoothstep(20, 20.6, by).oneMinus()).mul(smoothstep(0, 0.02, toBoard)));
    const row = f(by.sub(0.42));
    const filled = f(smoothstep(-0.4, 0.4, row.sub(stack)).oneMinus());
    const joints = f(smoothstep(0.02, 0.14, row.fract().sub(0.5).abs().negate().add(0.5)).mul(smoothstep(0.02, 0.14, bx.add(5).fract().sub(0.5).abs().negate().add(0.5))).mul(0.45).add(0.55));
    const blocks = v3(uniform(colorOf(p.blocks.color)).mul(filled.mul(joints).mul(own.glow)));
    above = v3(mix(above, above.mul(0.3).add(blocks), inside));

    let out = v3(mix(below, above, shown.mul(own.mirror).min(1)));

    // ---- foam: it lies close where the fall strikes, and further out it tears into a net that gets thinner and thinner
    const much = f(moved.w.mul(own.foam));
    const boils = f(bakedNoise(v3(vec3(p2.x.mul(4.1).add(t.mul(0.5)), p2.y.mul(4.1).add(t.mul(0.9)), t.mul(1.3)))));
    const net = (by: number, speed: number, k: number): F => f(bakedNoise(v3(vec3(p2.x.mul(by).add(t.mul(0.09 * by)).add(boils.mul(0.12)), p2.y.mul(by).add(t.mul(0.15 * by)).add(k), t.mul(speed)))).abs().mul(-2.6).add(1));
    const torn = f(max(net(1.7, 0.16, 3.1), net(4.3, 0.3, 8.6).mul(0.86)));
    const white = f(smoothstep(0, 0.62, torn.sub(much.mul(1.22).oneMinus())).mul(smoothstep(0.015, 0.2, much)));
    // Where it is thick it is made of bubbles, heaped up and driven apart by what comes down.
    const bubbles = f(bakedNoise(v3(vec3(p2.x.mul(7.3).add(boils.mul(0.4)), p2.y.mul(4.2).add(t.mul(1.1)), t.mul(1.7)))).mul(0.6).add(bakedNoise(v3(vec3(p2.x.mul(16).sub(t.mul(0.4)), p2.y.mul(7.5).add(t.mul(1.6)), t.mul(2.3).add(4)))).mul(0.45)));
    const onFoam = v3(onBed.straight.add(onBed.other));
    const heaped = v3(vec3(0.8, 0.89, 0.92).mul(held(onFoam, 0.62, 0.3)).mul(bubbles.mul(0.62).add(boils.mul(0.2)).add(0.8).clamp(0.3, 1.15)).add(above.mul(0.08)));
    out = v3(mix(out, heaped, white.mul(smoothstep(-0.55, 0.35, bubbles).mul(0.5).add(0.42))));

    out = held(out);
    out = distant(air, out, way, metres);
    out = v3(mix(out, mistIn(air, way).mul(1.08), lowMist(air, x, y, ahead)));
    // The light in the mist goes on over the water.
    const air2 = v3(v4(texture(hanging, straight).level(float(0))).rgb);
    const shaft = f(air2.x.mul(air2.x).mul(u.gate).add(air2.y.mul(air2.y).mul(u.morning).mul(2.1)).mul(MOST.air).mul(u.amount.shafts));
    out = v3(out.add(v3(c.key).mul(shaft)));
    return vec4(out, wet);
  });
  const shaded = v4(shade());
  const material = new MeshBasicNodeMaterial();
  material.name = 'pool';
  const kept = calmNode(air, v3(normalize(positionWorld.sub(cameraPosition))));
  material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(kept).max(0)), 1.05).mul(presence), 1);
  material.opacityNode = shaded.a;
  material.mrtNode = mrt({ emissive: vec4(v3(shaded.rgb).sub(0.8).max(0).min(1).mul(0.3).mul(presence), shaded.a) });
  material.transparent = true;
  material.blending = NormalBlending;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** The pool under the gate: one sees its bed through it, the gate and the sky in it, and every ring that runs over it. */
export const poolLayer: ComponentFactory<Params> = {
  type: 'kingdomPool',
  version: 1,
  description: 'The turquoise pool: waves worked out live, stirred by the fall and by every landing, that bend the sight of its bed, gather the sun into lines on it and carry the mirrored gate; foam that drifts from the fall.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const low = ctx.quality.detail === 'low';
    const own = { exposure: floatUniform(p.exposure), waves: floatUniform(p.waves), ripples: floatUniform(p.ripples), mirror: floatUniform(p.mirror), lines: floatUniform(p.lines), foam: floatUniform(p.foam), glow: floatUniform(p.blocks.strength) };
    const [presence, stack] = [floatUniform(1), floatUniform(0)];
    const load = async (name: 'far' | 'mirror'): Promise<Pictures> => {
      const [paint, open, sun, place] = await Promise.all([sharedPicture(ctx, air, `${name}-paint`, { color: true }), sharedPicture(ctx, air, `${name}-open`), sharedPicture(ctx, air, `${name}-sun`), sharedPicture(ctx, air, `${name}-place`, { plain: true })]);
      return { paint, open, sun, place };
    };
    const [far, mirrored, hanging, map] = await Promise.all([load('far'), load('mirror'), sharedPicture(ctx, air, 'air', { plain: true }), sharedPicture(ctx, air, 'pool', { plain: true })]);
    // Whatever moves over the pool is drawn once more for its mirror, half as fine as the picture of the place: the waves break it anyway.
    const alive = low ? null : new RenderTarget(MIRROR.wide / 2, MIRROR.high / 2, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    const eye = new OrthographicCamera();
    const draw = (renderer: Renderer): void => {
      if (!alive) return;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(alive);
      renderer.render(air.mirrored, eye);
      renderer.setClearColor(0x000000, 1);
    };
    const waves = makeWaves(air, map, low ? 2 : 1, draw);
    const material = water(air, p, own as unknown as Own, far, mirrored, alive?.texture ?? null, hanging, map, waves, f(stack), f(presence), !low);
    const mesh = new Mesh(surface(), material);
    mesh.name = 'pool';
    mesh.frustumCulled = false;
    // After the picture of the land and the sky, before what stands near and before all that glows.
    mesh.renderOrder = -26;
    return {
      object: mesh,
      reactive: { exposure: own.exposure, waves: own.waves, ripples: own.ripples, mirror: own.mirror, lines: own.lines, foam: own.foam, glow: own.glow },
      update(frame) {
        waves.update(Math.min(0.1, Math.max(0, frame.dt)) * (ctx.quality.reducedMotion ? 0.6 : 1));
        stack.value += ((frame.game.stackHeight ?? 0) - stack.value) * (1 - Math.exp(-Math.max(0, frame.dt) * 3));
      },
      setPresence(v) {
        presence.value = v;
        mesh.visible = v > 1e-3;
      },
      dispose() {
        waves.dispose();
        alive?.dispose();
        mesh.geometry.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
