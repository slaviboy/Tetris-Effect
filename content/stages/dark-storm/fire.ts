import { AdditiveBlending, BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, atan, attribute, cross, exp, float, length, mix, mrt, normalize, positionGeometry, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { f, facing, galeOf, releaseGale, tick, v2, v3, v4, type V3 } from './air';
import rig from './rig.json';
import { burning } from './ship';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** Metres a flame reaches from the head of a mast; those on her yards are smaller. */
  long: z.number().min(0.2).max(6).default(2.1),
});
type Params = z.infer<typeof schema>;

/** What burns: the heads of her masts, the ends of her yards, her two stern lanterns. */
const KIND = { mast: 0, yard: 1, lantern: 2 } as const;
export const LANTERNS: readonly (readonly [number, number, number])[] = [
  [1.76, 9.42, -17.47],
  [-1.76, 9.42, -17.47],
];

export function flames(): readonly (readonly [x: number, y: number, z: number, kind: number])[] {
  const metres = (at: readonly number[]): [number, number, number] => [at[0]! / 100, at[1]! / 100, at[2]! / 100];
  return [...rig.masts.map((at) => [...metres(at), KIND.mast] as const), ...rig.yards.map((at) => [...metres(at), KIND.yard] as const), ...LANTERNS.map((at) => [...at, KIND.lantern] as const)];
}

function quads(): InstancedBufferGeometry {
  const list = flames();
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('flameAt', new InstancedBufferAttribute(Float32Array.from(list.flat()), 4));
  g.setAttribute('flameOwn', new InstancedBufferAttribute(Float32Array.from(list.map((_, i) => (i * 0.618) % 1)), 1));
  g.instanceCount = list.length;
  return g;
}

/**
 * St. Elmo's fire: in a thunderstorm the air at every point of a ship begins to glow, in a brush of violet
 * rays that hisses and burns nothing. It sits on her mastheads all night, comes and goes at the ends of
 * her yards, and leaps up at a landing.
 */
export const fireLayer: ComponentFactory<Params> = {
  type: 'stormFire',
  version: 1,
  description: "St. Elmo's fire on the masts and yards of the ship, which leaps up at every landing, and the glow of her stern lanterns.",
  schema,
  create(ctx, p) {
    const g = galeOf(ctx);
    const c = g.light.color;
    const presence = floatUniform(1);
    const brightness = floatUniform(p.brightness);
    const flicker = floatUniform(1);

    const is = v4(attribute<'vec4'>('flameAt', 'vec4'));
    const own = f(attribute<'float'>('flameOwn', 'float'));
    const mast = f(is.w.lessThan(0.5).select(float(1), float(0)));
    const lantern = f(is.w.greaterThan(1.5).select(float(1), float(0)));
    const rest = v3(is.xyz);
    const foot = v3(g.ship.mul(vec4(rest, 1)).xyz);
    const { dir, far } = facing(foot);
    // Upright beside the mast it sits on, and always turned to the eye.
    const up = v3(normalize(g.ship.mul(vec4(0, 1, 0, 0)).xyz));
    const right = v3(normalize(cross(dir, up)));
    const alight = burning(g, rest);
    // On her yards it comes and goes.
    const comes = f(mix(smoothstep(-0.1, 0.42, bakedNoise(v3(vec3(own.mul(37), g.time.mul(0.11), 2.2)))), 1, mast));
    const strong = f(g.fire.mul(comes).mul(mix(float(0.62), 1, mast)).add(alight.mul(1.2)));
    const long = f(mix(float(0.58), 1, mast).mul(p.long).mul(g.flare.mul(0.75).add(alight.mul(0.8)).add(0.75)));
    const reach = f(long.mul(mix(float(1.7), 2.4, lantern)));
    const material = new MeshBasicNodeMaterial();
    material.name = 'st-elmos-fire';
    material.positionNode = foot.sub(dir.mul(0.8)).add(right.mul(positionGeometry.x.mul(reach))).add(up.mul(positionGeometry.y.mul(reach)));

    // A brush: a hot foot, and rays that spread out from it and tremble.
    const q = v2(varying(v2(vec2(positionGeometry.x, positionGeometry.y)).mul(reach.div(long))));
    const seed = f(varying(own.mul(61)));
    const r = f(length(q));
    const angle = f(atan(q.x, q.y.add(0.02)));
    const t = g.time;
    const rays = f(bakedNoise(v3(vec3(angle.mul(2.6).add(seed), r.mul(0.8).sub(t.mul(2.4)), t.mul(1.3)))).mul(0.5).add(0.5).pow(2).mul(1.9));
    const fan = f(smoothstep(1.5, 0.35, abs(angle)));
    const brush = f(exp(r.mul(-3.6)).mul(fan.mul(0.9).add(0.1)).mul(rays.add(0.24)).mul(smoothstep(1.55, 1, r)));
    const heart = f(exp(r.mul(r).mul(-70)));
    // The wet air round it takes some of its light.
    const halo = f(exp(r.mul(r).mul(-2.2)).mul(0.07));
    const tremble = f(bakedNoise(v3(vec3(t.mul(5.5), seed, 0.3))).mul(0.3).mul(flicker).add(1));
    const how = f(varying(strong).mul(tremble));
    const violet = v3(c.fire.mul(brush.mul(2.1).add(halo)).add(v3(mix(c.fire, vec3(1, 1, 1), 0.55)).mul(heart.mul(0.95))));
    const is2 = f(varying(lantern));
    const round = f(exp(r.mul(r).mul(-3.2)).mul(0.13).add(exp(r.mul(-7)).mul(0.5)));
    const gold = v3(c.lamp.mul(round).mul(g.lantern));
    const fade = f(varying(exp(far.mul(g.thick).div(-900))));
    const color: V3 = v3(mix(violet.mul(how), gold, is2).mul(brightness).mul(fade).mul(presence));
    material.colorNode = vec4(color, 1);
    material.mrtNode = mrt({ emissive: vec4(color.mul(0.42), 1) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(quads(), material);
    mesh.name = 'dutchman:particles';
    mesh.frustumCulled = false;
    mesh.renderOrder = 960;
    const group = new Group();
    group.add(mesh);

    return {
      object: group,
      reactive: { brightness, flicker },
      update(frame) {
        tick(ctx, g, frame);
        mesh.visible = g.fire.value + g.lantern.value > 0.004 && presence.value > 1e-3;
      },
      onCall(call) {
        // An accent of the music: her fires leap up, as they do at a landing.
        if (call.action === 'show') g.flare.value = Math.max(g.flare.value, Number(call.params.power ?? 0.7) * Math.min(1, call.strength) * ctx.uniforms.worldEvents.value);
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        releaseGale(ctx);
      },
    };
  },
};
