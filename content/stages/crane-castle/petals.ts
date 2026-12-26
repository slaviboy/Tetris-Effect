import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, Vector4 } from 'three/webgpu';
import { abs, attribute, cos, cross, dot, float, fract, fwidth, length, max, mix, normalize, positionGeometry, sin, smoothstep, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, pixelSize, scaledCount, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, placeOf, releaseAir, v2, v3, v4, type V3 } from './air';
import { FLAME, calmNode, shows, toWorld, waveAt } from './nodes';
import { CORNER, FAR, FIRE, NEAR, seen } from './place';

const schema = z.object({
  /** Petals in the air at High detail: those that always drift past, and those each landing shakes loose. */
  count: z.number().int().min(0).max(4000).default(520),
  shaken: z.number().int().min(0).max(2000).default(150),
  light: z.number().min(0).default(1),
  /** Share of them that is seen straight behind the board. */
  calm: z.number().min(0).max(1).default(0.35),
});
type Params = z.infer<typeof schema>;

/** The air they drift through (metres from the eye): nearest and furthest, and how far up and down for a metre ahead. */
const ROOM = { near: 8.5, deep: 46, low: -0.42, high: 0.3, wide: 1.02 } as const;
/** Landings whose petals are in the air at once, and seconds until the last of one has gone. */
const [GUSTS, LASTS] = [4, 6];
/** Real petals are a centimetre and a half long; in the air one sees them as larger. */
const LONG = 0.024;

/** Where the blossom hangs that a landing shakes: metres from the eye, and how far round about. The old tree on the wall, and three crowns left and right below the board. */
export const BOUGHS = [
  { at: [7.4, 0.2, -9.4], round: [1.5, 0.8, 1.2] },
  { at: [7.4, -5.1, -21.5], round: [3.6, 1.2, 2.5] },
  { at: [-5, -5.3, -21.5], round: [3, 1.2, 2.5] },
  { at: [1, -8, -21], round: [3.4, 1, 2] },
] as const;

/** Cherry petals on the wind, from right to left; every landing shakes more of them off the trees. */
export const petalLayer: ComponentFactory<Params> = {
  type: 'cranePetals',
  version: 1,
  description: 'Cherry petals that drift past on the wind, lit by the moon, the lanterns and the guard\'s fire; every landing shakes more of them loose.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const [far, near] = await Promise.all([placeOf(ctx, air, 'far'), placeOf(ctx, air, 'near')]);
    const own = { light: floatUniform(p.light), presence: floatUniform(1), density: floatUniform(1), blown: floatUniform(0), now: floatUniform(0) };
    const amount = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const drifting = amount(p.count);
    const each = amount(p.shaken);
    const many = drifting + GUSTS * each;
    const gusts = Array.from({ length: GUSTS }, () => new Vector4(-1e3, 0, 0, 0));
    const told = uniformArray(gusts, 'vec4');

    const shape = new InstancedBufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    shape.setIndex([0, 1, 2, 2, 1, 3]);
    shape.instanceCount = many;
    const rand = seeded(29);
    const [homes, lots, ofs] = [new Float32Array(many * 4), new Float32Array(many * 4), new Float32Array(many * 2)];
    for (let i = 0; i < many; i++) {
      if (i < drifting) {
        // As many near as far for the same piece of the picture.
        const deep = ROOM.near * (ROOM.deep / ROOM.near) ** (rand() ** 0.85);
        homes.set([rand(), rand(), deep, 0], i * 4);
        ofs.set([-1, i / Math.max(1, drifting)], i * 2);
      } else {
        const k = (i - drifting) % each;
        // The tree beside the guard gives most.
        const bough = BOUGHS[k % 5 < 2 ? 0 : 1 + (k % 3)]!;
        const [turn, up, out] = [rand() * Math.PI * 2, rand() * 2 - 1, Math.cbrt(rand())];
        const flat = Math.sqrt(1 - up * up) * out;
        homes.set([bough.at[0] + Math.cos(turn) * flat * bough.round[0], bough.at[1] + up * out * bough.round[1], bough.at[2] + Math.sin(turn) * flat * bough.round[2], 0], i * 4);
        ofs.set([Math.floor((i - drifting) / each), (k + 0.5) / each], i * 2);
      }
      lots.set([rand(), rand(), rand(), rand()], i * 4);
    }
    shape.setAttribute('petalHome', new InstancedBufferAttribute(homes, 4));
    shape.setAttribute('petalLot', new InstancedBufferAttribute(lots, 4));
    shape.setAttribute('petalOf', new InstancedBufferAttribute(ofs, 2));
    const home = v4(attribute<'vec4'>('petalHome', 'vec4'));
    const lot = v4(attribute<'vec4'>('petalLot', 'vec4'));
    const of = v2(attribute<'vec2'>('petalOf', 'vec2'));
    const t = f(u.time);

    // ---- Those that always drift past: out of the picture on one side, in again on the other.
    const pace = f(lot.x.mul(0.7).add(0.65));
    const deep = f(home.z);
    const across = f(fract(home.x.sub(own.blown.mul(pace).div(deep.mul(2 * ROOM.wide)))));
    const down = f(fract(home.y.add(t.mul(lot.y.mul(0.24).add(0.34)).div(deep.mul(ROOM.high - ROOM.low)))));
    const drift = v3(vec3(across.mul(2).sub(1).mul(ROOM.wide), mix(float(ROOM.high), float(ROOM.low), down), -1).mul(deep));
    const inside = f(smoothstep(0, 0.02, across).mul(smoothstep(0.98, 1, across).oneMinus()).mul(smoothstep(0, 0.06, down)).mul(smoothstep(0.94, 1, down).oneMinus()));
    const enough = f(smoothstep(0, 0.05, own.density.mul(0.72).sub(of.y)));

    // ---- Those a landing shakes off: the gust takes them along at once and lets them down slowly.
    const gust = v4(told.element(of.x.max(0).toInt()));
    const age = f(own.now.sub(gust.x).sub(lot.w.mul(lot.w).mul(0.9)).clamp(0, LASTS));
    const taken = f(age.sub(age.mul(-1.5).exp().oneMinus().div(1.5)));
    const falls = f(home.xyz.x.sub(taken.mul(lot.x.mul(1.3).add(0.7)).mul(f(u.wind).mul(0.6).add(0.7))));
    const shaken = v3(vec3(falls, home.y.sub(taken.mul(lot.y.mul(0.4).add(0.55))), home.z.add(taken.mul(lot.z.sub(0.4).mul(0.6)))));
    const there = f(smoothstep(0, 0.03, gust.y.sub(of.y)).mul(smoothstep(0, 0.2, age)).mul(smoothstep(LASTS - 2, LASTS - 0.2, age).oneMinus()));
    const loose = f(of.x.greaterThan(-0.5).select(1, 0));

    const swing = f(t.mul(lot.z.mul(1.1).add(1.7)).add(lot.x.mul(40)));
    const sway = v3(vec3(sin(swing).mul(0.2), abs(cos(swing)).mul(0.09), cos(swing.mul(0.83)).mul(0.16)));
    const at = v3(mix(drift, shaken, loose).add(sway));
    const metres = f(length(at));
    // Far petals are drawn larger than they are, or they would only flicker.
    const size = f(max(f(lot.w.mul(0.4).add(0.85)).mul(LONG), pixelSize(metres).mul(1.15)));
    const heading = f(lot.y.mul(6.283).add(t.mul(lot.z.sub(0.5))));
    const axis = v3(vec3(cos(heading), sin(swing.mul(0.6)).mul(0.5), sin(heading)).normalize());
    const turn = f(t.mul(lot.x.mul(2.6).add(1.6)).add(lot.z.mul(6.283)));
    const flat = v3(normalize(cross(vec3(0, 1, 0), axis)));
    const side = v3(flat.mul(cos(turn)).add(cross(axis, flat).mul(sin(turn))));
    const face = v3(cross(side, axis));
    const corner = positionGeometry;
    const m = new MeshBasicNodeMaterial();
    m.name = 'petals';
    m.positionNode = toWorld(v3(at.add(axis.mul(corner.y.mul(size))).add(side.mul(corner.x.mul(size).mul(0.74)))));

    // A petal: narrow at its foot, broad and notched at its tip.
    const q = v2(varying(vec2(corner.x, corner.y)));
    const broad = f(q.y.mul(0.22).add(0.72));
    const edge = f(length(vec2(q.x.div(broad), q.y)).add(smoothstep(0.55, 1, q.y).mul(smoothstep(0, 0.24, abs(q.x)).oneMinus()).mul(0.4)));
    const soft = f(max(fwidth(edge), 0.02));
    const dir = v3(normalize(at));
    const behind = f(abs(dir.x).div(length(dir.xz).max(1e-3)));
    // What floats nearer to the eye than the blocks (they are fifteen and a half metres off here) keeps away from them and from the pieces beside them.
    const before = f(smoothstep(16, 18, at.z.negate()).oneMinus());
    const kept = f(mix(mix(float(p.calm), 1, smoothstep(0.14, 0.3, behind)), smoothstep(0.29, 0.36, behind), before));
    const alive = f(varying(f(mix(inside.mul(enough), there, loose)).mul(kept).mul(shows(far, FAR, at, 1.5)).mul(shows(near, NEAR, at, 0.5)).mul(own.presence)));
    m.opacityNode = smoothstep(float(1).sub(soft), soft.add(1), edge).oneMinus().mul(alive);

    // They are thin: what falls on one side comes out at the other, redder.
    const lying = f(abs(dot(face, u.sun)));
    const against = f(max(dot(dir, u.moonward), 0).pow(6));
    const hearth = seen(FIRE.east, FIRE.north, CORNER.high + FIRE.tall + 0.2);
    const off = f(length(at.sub(vec3(...hearth))));
    const fires = f(float(1).div(off.mul(off).mul(0.55).add(0.5)).mul(u.blaze).mul(u.amount.watch).mul(1.25));
    // The lanterns stand under the trees: what floats low over the garden is lit from below.
    const low = f(smoothstep(0.02, -0.24, at.y.div(deep)).mul(smoothstep(9, 16, metres)));
    const lamps = f(low.mul(bakedNoise(v3(vec3(at.x.div(7), 1.3, at.z.div(7)))).mul(0.5).add(0.42)).mul(u.amount.lamps).mul(waveAt(air, metres).mul(1.4).add(1)));
    const light: V3 = v3(
      v3(c.fill)
        .mul(abs(face.y).mul(0.25).add(0.85))
        .add(v3(c.moon).mul(against.mul(0.9).add(0.45)))
        .add(v3(c.dawn).mul(0.6))
        .add(v3(c.key).mul(u.low.add(u.high)).mul(lying.mul(0.55).add(0.35)))
        .add(vec3(...FLAME).mul(fires.min(2).add(lamps))),
    );
    const petal = v3(mix(vec3(0.86, 0.5, 0.62), vec3(0.93, 0.72, 0.8), lot.w));
    m.colorNode = varying(vec4(asShown(v3(petal.mul(light).mul(calmNode(air, dir)).mul(own.light)), 1.05).mul(own.presence), 1)) as never;
    m.transparent = true;
    m.depthWrite = false;
    m.blending = NormalBlending;
    m.side = DoubleSide;
    m.fog = false;
    m.userData.ownNight = true;
    noBloom(m);
    const mesh = new Mesh(shape, m);
    mesh.name = 'petals:particles';
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    const group = new Group();
    group.name = 'petals';
    group.add(mesh);
    const calmer = ctx.quality.reducedMotion ? 0.35 : 1;
    let [push, next] = [0, 0];
    /** A landing shakes the trees. */
    const shake = (strength: number): void => {
      push = Math.min(1.5, push + strength * 0.5);
      gusts[next]!.set(own.now.value, Math.min(1, strength) * calmer, 0, 0);
      next = (next + 1) % GUSTS;
    };

    return {
      object: group,
      reactive: { light: own.light, density: own.density },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        own.now.value += dt;
        push *= Math.exp(-dt * 1.2);
        own.blown.value += dt * calmer * (u.wind.value * 1.5 + 0.35 + push * 2.4);
      },
      onGameEvent(event) {
        if (event.kind === 'lock') shake(0.35);
        else if (event.kind === 'hardDrop') shake(0.4 + 0.6 * Math.min(1, event.rows / 14));
      },
      setPresence(v) {
        own.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        shape.dispose();
        m.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
