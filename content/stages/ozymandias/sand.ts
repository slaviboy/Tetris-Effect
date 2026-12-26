import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, type Texture } from 'three/webgpu';
import { attribute, exp, float, floor, fract, length, max, mix, normalGeometry, normalize, positionGeometry, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { CASTERS, calm, chance, drawn, f, inAir, lightOn, releaseSands, sandsOf, seenFrom, tick, v2, v3, v4, type F, type Sands, type V2, type V3 } from './air';
import { LINE, crestAlong, ground, heap } from './dunes';
import { picture } from './pictures';
import { plumeOf } from './plume';
import { EYE, KING, KING_BODY, METRE, SPHINX, SPHINX_BODY, UP, WIND, type Oval, type Standing } from './place';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Share of its light the sand keeps straight before the viewer, under the board. */
  calm: z.number().min(0).max(1).default(0.6),
  /** How strongly the grains glint. */
  glitter: z.number().min(0).max(3).default(1),
});
type Params = z.infer<typeof schema>;

const RAD = Math.PI / 180;
/** The picture of the ripples lies on so many metres of sand, and once more on wider ones; how steep its steepest slope is (`build-giza.ts sand`). */
const TILE = { fine: 6.4, wide: 27, steep: 1.1 } as const;
/** The colour of the sand in even light. */
export const SAND = [0.6, 0.41, 0.225] as const;

/** The sand as a net: fine where the viewer looks, wide elsewhere. In metres: where a corner lies by day, which way it faces, how much lies on it at night, how steeply that rises, and how far along the crest of the dune it is. */
export function sandNet(fine: number): BufferGeometry {
  const step = 0.2 / fine;
  const sides: number[] = [];
  for (let a = -50; a <= 50 + 1e-6; a += step) sides.push(a);
  for (let a = 53; a < 310 - 1e-6; a += 257 / Math.round(90 * fine)) sides.push(a);
  sides.push(310);
  const far: number[] = [];
  for (let r = 2.4; r < 5200; r *= r < 90 ? 1 + 0.0125 / fine : 1 + 0.032 / fine) far.push(r);
  const [wide, deep] = [sides.length, far.length];
  const [low, high] = [new Float32Array(wide * deep), new Float32Array(wide * deep)];
  const [position, normal, heaped] = [new Float32Array(wide * deep * 3), new Float32Array(wide * deep * 3), new Float32Array(wide * deep * 4)];
  for (let k = 0; k < deep; k++)
    for (let i = 0; i < wide; i++) {
      const a = sides[i]! * RAD;
      position.set([Math.sin(a) * far[k]!, 0, -Math.cos(a) * far[k]!], (k * wide + i) * 3);
    }
  // The dune has an edge: the corners next to it lie right on it, or it would show teeth.
  const held = new Map<number, number>();
  const many = LINE.length / 3;
  for (let j = 0; j < (many - 1) * 5; j++) {
    const [n, t] = [Math.floor(j / 5) * 3, (j % 5) / 5];
    const [x, z0] = [LINE[n]! + (LINE[n + 3]! - LINE[n]!) * t, LINE[n + 1]! + (LINE[n + 4]! - LINE[n + 1]!) * t];
    const [i, k] = [Math.round((Math.atan2(x, -z0) / RAD + 50) / step), Math.round(Math.log(Math.hypot(x, z0) / far[0]!) / Math.log(1 + 0.0125 / fine))];
    if (i < 1 || i > 100 / step - 1 || k < 1 || far[k + 1]! > 90) continue;
    const o = k * wide + i;
    const a = sides[i]! * RAD;
    const off = Math.hypot(Math.sin(a) * far[k]! - x, -Math.cos(a) * far[k]! - z0);
    if ((held.get(o) ?? Infinity) <= off) continue;
    held.set(o, off);
    position.set([x, 0, z0], o * 3);
  }
  for (let o = 0; o < wide * deep; o++) {
    const [x, z0] = [position[o * 3]!, position[o * 3 + 2]!];
    low[o] = ground(x, z0);
    high[o] = Math.hypot(x, z0) < 140 ? heap(x, z0) : 0;
    position[o * 3 + 1] = low[o]!;
  }
  // How it rises to the right and towards the viewer, out of its neighbours.
  for (let k = 0; k < deep; k++)
    for (let i = 0; i < wide; i++) {
      const o = k * wide + i;
      const [k0, k1, i0, i1] = [Math.max(0, k - 1), Math.min(deep - 1, k + 1), Math.max(0, i - 1), Math.min(wide - 1, i + 1)];
      const [p0, p1, q0, q1] = [k0 * wide + i, k1 * wide + i, k * wide + i0, k * wide + i1];
      const [px, pz, qx, qz] = [position[p1 * 3]! - position[p0 * 3]!, position[p1 * 3 + 2]! - position[p0 * 3 + 2]!, position[q1 * 3]! - position[q0 * 3]!, position[q1 * 3 + 2]! - position[q0 * 3 + 2]!];
      const area = px * qz - pz * qx;
      const rise = (v: Float32Array): readonly [number, number] => {
        const [p, q] = [v[p1]! - v[p0]!, v[q1]! - v[q0]!];
        return [(p * qz - q * pz) / area, (q * px - p * qx) / area];
      };
      const [gx, gz] = rise(low);
      const n = Math.hypot(gx, 1, gz);
      normal.set([-gx / n, 1 / n, -gz / n], o * 3);
      // Beside the crest the neighbours lie on both sides of it: there it is asked how the sand rises right here.
      const beside = held.has(o) || held.has(p0) || held.has(p1) || held.has(q0) || held.has(q1);
      const [x, z0, e] = [position[o * 3]!, position[o * 3 + 2]!, 0.06];
      const [hx, hz] = beside ? [(heap(x + e, z0) - heap(x - e, z0)) / (2 * e), (heap(x, z0 + e) - heap(x, z0 - e)) / (2 * e)] : rise(high);
      heaped.set([high[o]!, hx, hz, high[o]! > 0.02 && Math.hypot(hx, hz) > 0.2 ? crestAlong(x, z0) : 0], o * 4);
    }
  const index = new Uint32Array((wide - 1) * (deep - 1) * 6);
  let q = 0;
  for (let k = 0; k < deep - 1; k++)
    for (let i = 0; i < wide - 1; i++) {
      const [a, b, c, d] = [k * wide + i, k * wide + i + 1, (k + 1) * wide + i, (k + 1) * wide + i + 1];
      // A square is folded so that its fold stands up, not in.
      index.set(high[a]! + high[d]! > high[b]! + high[c]! + 1e-4 ? [a, b, d, a, d, c] : [a, b, c, b, d, c], q);
      q += 6;
    }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(position, 3));
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  out.setAttribute('heaped', new BufferAttribute(heaped, 4));
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

/** Sand that the wind drags along the ground in long low streams: 0..1. Metres. */
export function streams(g: Sands, at: V3): F {
  const along = f(at.x.mul(WIND[0]).add(at.z.mul(WIND[1])));
  const across = f(at.x.mul(WIND[1]).sub(at.z.mul(WIND[0])));
  const bend = f(bakedNoise(v3(vec3(along.div(8).sub(g.carried.mul(0.03)), across.div(6), 1.7))));
  const n = (wide: number, long: number, pace: number, seed: number): F => f(bakedNoise(v3(vec3(along.sub(g.carried.mul(pace)).div(long), across.add(bend.mul(1.2)).div(wide), seed))));
  const body = f(n(0.55, 4, 1, 2.2).mul(0.7).add(n(0.2, 1.8, 1.25, 5.6).mul(0.42)).add(n(3, 11, 0.8, 8.1).mul(0.65)));
  return f(smoothstep(0.14, 0.9, body).mul(g.blow).min(1));
}

/** How much of the sky a place on the sand sees beside something that stands there: little right at its foot, and a thing so many metres high takes some of it far out (`wide`). The same oval as `awayFrom`. */
function beside(at: V2, o: Standing, body: Oval, wide: number): F {
  const [c, s] = [Math.cos(o.turn * RAD), Math.sin(o.turn * RAD)];
  const [x, y] = [f(at.x.sub(o.at[0])), f(at.y.sub(o.at[1]))];
  const own = v2(vec2(x.mul(c).sub(y.mul(s)).sub(body.middle[0]), x.mul(s).add(y.mul(c)).sub(body.middle[1])));
  const away = f(max(length(own).mul(float(1).sub(float(1).div(max(length(own.div(vec2(...body.half))), 1e-3)))), 0));
  return f(float(1).sub(exp(away.div(-wide)).mul(0.5)).sub(exp(away.div(-0.35)).mul(0.32)));
}

/** The slope of the ripples at a place (metres on the sand): along the wind, and across it. */
function ripples(maps: readonly [Texture, Texture], p: V2, tile: number): V2 {
  const spot = v2(vec2(p.x.mul(-WIND[1]).add(p.y.mul(WIND[0])), p.x.mul(WIND[0]).add(p.y.mul(WIND[1])).negate()).div(tile));
  const other = v2(spot.mul(0.83).add(vec2(0.37, 0.61)));
  const mask = f(smoothstep(-0.14, 0.14, bakedNoise(v3(vec3(p.x.div(tile * 1.7), 3.3, p.y.div(tile * 1.7))))));
  const read = (map: Texture): F => f(mix(v4(texture(map, spot)).x, v4(texture(map, other)).x, mask).mul(2).sub(1).mul(TILE.steep));
  return v2(vec2(read(maps[0]), read(maps[1])));
}

export const sandLayer: ComponentFactory<Params> = {
  type: 'gizaSand',
  version: 1,
  description: 'Rippled sand to the horizon. At night a dune buries the king to the belt; it sinks as time goes back. The wind drags streams of sand over it.',
  schema,
  async create(ctx, p) {
    const g = sandsOf(ctx);
    const presence = floatUniform(1);
    const brightness = floatUniform(p.brightness);
    const glitter = floatUniform(p.glitter);
    const fine = ctx.quality.detail === 'low' ? 8 : 16;
    const maps = (await Promise.all([picture(ctx, 'ripples', { tiled: true, fine }), picture(ctx, 'ripples-across', { tiled: true, fine: 8 })])) as [Texture, Texture];
    const net = sandNet(ctx.quality.detail === 'low' ? 0.5 : 1);
    const group = new Group();
    group.name = 'sand';

    const heaped = v4(attribute<'vec4'>('heaped', 'vec4'));
    const place = v3(positionGeometry.add(vec3(0, heaped.x.mul(g.heaped), 0)));
    const m = new MeshBasicNodeMaterial();
    m.name = 'giza-sand';
    m.positionNode = drawn(place);
    const seen = seenFrom(v3(varying(place)));
    const day = v3(varying(normalGeometry));
    const lean = v2(varying(vec2(heaped.y, heaped.z)));
    const crest = f(varying(heaped.w));
    // How steeply it rises to the right and towards the viewer, just now.
    const rise = v2(vec2(day.x, day.z).negate().div(day.y).add(lean.mul(g.heaped)));
    const steep = f(length(rise));

    // The wind bends its ripples a little everywhere; where sand has slid down there are none.
    const flat = v2(seen.at.xz);
    const warp = (size: number, seed: number): F => f(bakedNoise(v3(vec3(flat.x.div(size), seed, flat.y.div(size)))));
    const bent = v2(flat.add(vec2(warp(11, 1.4), warp(11, 6.2)).mul(1.1)).add(vec2(warp(34, 2.7), warp(34, 8.8)).mul(3.4)));
    const slid = f(smoothstep(0.36, 0.52, steep));
    const small = ripples(maps, bent, TILE.fine);
    const large = ripples(maps, bent, TILE.wide);
    const combed = v2(small.mul(warp(17, 4.4).mul(0.5).add(0.95)).add(large.mul(0.5)).mul(slid.oneMinus()));
    const [w, c] = [vec3(WIND[0], 0, WIND[1]), vec3(-WIND[1], 0, WIND[0])];
    const facing = v3(normalize(vec3(rise.x.negate(), 1, rise.y.negate())));
    // In the lee it has run down from the crest in streaks and tongues.
    const down = f(seen.at.y.mul(0.22).add(warp(4, 12.6).mul(0.35)));
    const run = f(f(bakedNoise(v3(vec3(crest.mul(1.5), down, 2.2)))).mul(0.16).add(f(bakedNoise(v3(vec3(crest.mul(4.6), down.mul(1.6), 7.7)))).mul(0.1)).mul(slid));
    const normal = v3(normalize(facing.add(w.mul(combed.x)).add(c.mul(combed.y)).add(c.mul(run))));

    const grain = f(chance(v2(floor(flat.mul(150)))).sub(0.5).mul(0.16).mul(smoothstep(13, 5, seen.far)));
    const patchy = f(warp(2.3, 9.9).mul(0.07).add(warp(26, 5.1).mul(0.1)).add(combed.x.mul(-0.12)));
    const albedo = v3(vec3(...SAND).mul(float(1).add(patchy).add(grain)));
    const open = f(beside(flat, KING, KING_BODY, 3.4).mul(beside(flat, SPHINX, SPHINX_BODY, 3)));
    const shown = lightOn(g, { normal, seen, open, low: f(steep.mul(0.2).add(0.05)), shade: g.shade, high: f(seen.at.y) });
    let color = v3(albedo.mul(shown));

    // What the wind drags along lies over it like a thin veil.
    const drag = f(streams(g, seen.at).mul(smoothstep(3.4, 7, seen.far)).mul(smoothstep(120, 45, seen.far)));
    const veil = v3(vec3(SAND[0] * 1.18, SAND[1] * 1.2, SAND[2] * 1.3).mul(lightOn(g, { normal: v3(vec3(0, 1, 0)), seen, open, low: f(float(0.1)), shade: g.shade })));
    color = v3(mix(color, veil, drag.mul(0.6)));

    // Here and there a grain turns a bright face to the eye.
    const cell = v2(floor(flat.mul(34)));
    const [aside, ahead] = [f(fract(flat.x.mul(34)).sub(0.5).div(34)), f(fract(flat.y.mul(34)).sub(0.5).div(34))];
    // As small as a point of the picture, and round, though one looks along the ground.
    const point = f(seen.far.div(1000));
    const round = f(smoothstep(1.3, 0.3, length(vec2(aside.div(point), ahead.div(point).mul(float(UP).div(seen.far))))));
    const own = chance(cell, 1);
    const turn = f(sin(g.time.mul(0.7).add(chance(cell, 2).mul(60))).mul(0.5).add(0.5));
    const spark = f(smoothstep(0.985, 1, own).mul(round).mul(turn.pow(6)).mul(smoothstep(24, 6, seen.far)).mul(max(normal.y, 0)));
    color = v3(color.add(v3(g.light.color.moon.mul(0.5).add(g.light.color.sun.mul(0.24))).mul(spark).mul(glitter).mul(g.shade)));

    m.colorNode = vec4(asShown(v3(inAir(g, color, seen).mul(brightness).mul(calm(seen.dir, p.calm))), 1.06).mul(presence), 1);
    m.side = DoubleSide;
    m.fog = false;
    m.userData.ownNight = true;
    noBloom(m);
    const sand = new Mesh(net, m);
    sand.name = 'sand';
    sand.frustumCulled = false;
    sand.renderOrder = -6;
    group.add(sand);

    const plume = plumeOf(g, { presence, brightness, calm: p.calm });
    group.add(plume.object);

    // The dune throws its shadow into its own lee.
    const plain = new MeshBasicNodeMaterial();
    plain.positionNode = drawn(place);
    plain.side = DoubleSide;
    const coarse = sandNet(0.3);
    const caster = new Mesh(coarse, plain);
    caster.name = 'sand:shadow';
    caster.castShadow = true;
    caster.frustumCulled = false;
    caster.layers.set(CASTERS);
    group.add(caster, g.caster, g.caster.target);

    ctx.ground.provide((x, z0) => {
      const [px, pz] = [(x - EYE[0]) / METRE, (z0 - EYE[2]) / METRE];
      return EYE[1] + (ground(px, pz) + g.heaped.value * heap(px, pz) - UP) * METRE;
    });

    return {
      object: group,
      reactive: {
        brightness,
        glitter,
        wind: {
          get value() {
            return g.windGain;
          },
          set value(v: number) {
            g.windGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        plume.object.visible = g.heaped.value > 0.03;
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        ctx.ground.provide(null);
        plume.dispose();
        net.dispose();
        coarse.dispose();
        m.dispose();
        plain.dispose();
        for (const t of maps) t.dispose();
        releaseSands(ctx);
      },
    };
  },
};
