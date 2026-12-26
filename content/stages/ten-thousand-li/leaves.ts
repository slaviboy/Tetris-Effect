import { DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, cos, float, floor, fract, max, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type F, type V3 } from './air';
import { calmNode, fromEye } from './nodes';
import { picture } from './pictures';
import { EYE } from './place';
import { FLAME } from './wall';

const schema = z.object({
  /** Leaves in the air at High detail, and how large one is (metres). */
  count: z.number().int().min(0).max(400).default(34),
  size: z.tuple([z.number().positive(), z.number().positive()]).default([0.13, 0.24]),
  light: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

/** The air they drift through (metres from the eye): across, up, away. A leaf that leaves it on one side comes in again on the other. */
const ROOM = { wide: 96, low: -17, high: 21, near: 9, deep: 40 } as const;
/** Leaves in a row of the picture. */
const ROW = 4;

/** Leaves of a scanned oak that the wind carries over the ridge, from left to right; a landing gives them a push. */
export const leafLayer: ComponentFactory<Params> = {
  type: 'wallLeaves',
  version: 1,
  description: 'Dry oak leaves that drift past on the wind and tumble; every landing gives them a push.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const map = await picture(ctx, 'leaves', { color: true });
    const own = { light: floatUniform(p.light), presence: floatUniform(1), blown: floatUniform(0), sunk: floatUniform(0) };
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const flat = new PlaneGeometry(1, 1, 4, 4);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', flat.getAttribute('position'));
    geometry.setAttribute('uv', flat.getAttribute('uv'));
    geometry.setIndex(flat.getIndex());
    geometry.instanceCount = count;
    const rand = seeded(23);
    const home = new Float32Array(count * 4);
    const lots = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      home.set([rand(), rand(), ROOM.near + (ROOM.deep - ROOM.near) * rand() ** 1.3, p.size[0] + (p.size[1] - p.size[0]) * rand()], i * 4);
      lots.set([rand(), rand(), rand(), Math.floor(rand() * ROW * ROW)], i * 4);
    }
    geometry.setAttribute('leaf', new InstancedBufferAttribute(home, 4));
    geometry.setAttribute('lot', new InstancedBufferAttribute(lots, 4));

    const leaf = v4(attribute<'vec4'>('leaf', 'vec4'));
    const lot = v4(attribute<'vec4'>('lot', 'vec4'));
    const t = f(u.time);
    // Each has its own pace; what is lighter flies faster and sinks more slowly.
    const pace = f(lot.x.mul(0.7).add(0.65));
    const way = f(leaf.x.add(own.blown.mul(pace).div(ROOM.wide)));
    const fall = f(leaf.y.add(own.sunk.mul(lot.y.mul(0.8).add(0.6)).div(ROOM.high - ROOM.low)));
    const [across, down] = [f(fract(way)), f(fract(fall))];
    const swing = f(t.mul(lot.z.mul(0.8).add(0.9)).add(lot.x.mul(40)));
    const drift = v3(vec3(sin(swing).mul(0.5), sin(swing.mul(2)).mul(0.22), cos(swing.mul(0.7)).mul(0.5)));
    const at = v3(vec3(across.sub(0.5).mul(ROOM.wide), mix(float(ROOM.high), float(ROOM.low), down), leaf.z.negate()).add(drift));
    // It rocks as it falls, and now and then it turns over.
    const roll = f(sin(swing).mul(0.9).add(t.mul(lot.y.sub(0.5).mul(2.4))).add(lot.z.mul(6.3)));
    const pitch = f(cos(swing.mul(1.3)).mul(0.8).add(t.mul(lot.z.sub(0.5).mul(1.9))).add(lot.x.mul(6.3)));
    const turn = f(lot.y.mul(6.3).add(t.mul(0.4)));
    const [g, half] = [v3(positionGeometry), f(positionGeometry.x.mul(2))];
    // Dry leaves are curled.
    const bent = v3(vec3(g.x, g.y, half.mul(half).mul(0.13).add(g.y.mul(g.y).mul(0.35))));
    const turnX = (v: V3, a: F): V3 => v3(vec3(v.x, v.y.mul(cos(a)).sub(v.z.mul(sin(a))), v.y.mul(sin(a)).add(v.z.mul(cos(a)))));
    const turnY = (v: V3, a: F): V3 => v3(vec3(v.x.mul(cos(a)).add(v.z.mul(sin(a))), v.y, v.z.mul(cos(a)).sub(v.x.mul(sin(a)))));
    const turnZ = (v: V3, a: F): V3 => v3(vec3(v.x.mul(cos(a)).sub(v.y.mul(sin(a))), v.x.mul(sin(a)).add(v.y.mul(cos(a))), v.z));
    const turned = (v: V3): V3 => turnY(turnX(turnZ(v, turn), pitch), roll);
    const material = new MeshBasicNodeMaterial();
    material.positionNode = turned(bent).mul(leaf.w).add(at).add(vec3(...EYE));
    const normal = v3(varying(turned(v3(normalize(vec3(half.mul(-0.26), g.y.mul(-0.7), 1))))));
    // Which of the sixteen leaves.
    const cell = v2(vec2(lot.w.mod(ROW), floor(lot.w.div(ROW))));
    const spot = v2(varying(v2(uv().add(cell).div(ROW))));
    const read = v4(texture(map, spot));
    const look = v3(normalize(fromEye(v3(positionWorld))));
    const facing = f(normal.dot(v3(u.sun)));
    // The sun shines on one side of it and through it from the other.
    const sun = f(max(facing, 0).add(max(facing.negate(), 0).mul(0.6)).mul(0.8).add(0.06));
    const own_ = f(varying(lot.z));
    const tone = v3(mix(vec3(1.25, 0.72, 0.4), vec3(1.5, 1.05, 0.5), own_));
    const light = v3(v3(c.fill).mul(normal.y.mul(0.25).add(0.75)).add(v3(c.moon).mul(0.5)).add(v3(c.dawn).mul(0.4)).add(v3(c.key).mul(sun).mul(smoothstep(-0.5, 2.5, u.amount.sun))).add(vec3(...FLAME).mul(f(u.amount.lamps).mul(0.2))));
    const near = f(varying(f(bakedNoise(v3(vec3(t.mul(0.9), lot.x.mul(9), 1.5))).mul(0.2).add(1))));
    material.colorNode = vec4(asShown(v3(read.rgb.mul(tone).mul(light).mul(near).mul(calmNode(air, look)).mul(own.light)), 1.05).mul(own.presence), 1);
    material.opacityNode = read.a.mul(varying(smoothstep(0, 0.03, down).mul(smoothstep(0.97, 1, down).oneMinus())));
    material.alphaTest = 0.45;
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(geometry, material);
    mesh.name = 'leaves';
    mesh.frustumCulled = false;
    const group = new Group();
    group.name = 'leaves';
    group.add(mesh);
    const slow = ctx.quality.reducedMotion ? 0.35 : 1;
    let push = 0;

    return {
      object: group,
      reactive: { light: own.light },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        push *= Math.exp(-dt * 1.3);
        own.blown.value += dt * slow * (u.wind.value * 4.6 + 0.6 + push * 7);
        own.sunk.value += dt * slow * (0.62 - push * 0.4);
      },
      onGameEvent(event) {
        if (event.kind === 'lock') push = Math.min(1.4, push + 0.3);
        else if (event.kind === 'hardDrop') push = Math.min(1.4, push + 0.4 + 0.03 * event.rows);
      },
      setPresence(v) {
        own.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        geometry.dispose();
        flat.dispose();
        material.dispose();
        map.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
