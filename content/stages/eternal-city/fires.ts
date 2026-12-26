import { AdditiveBlending, BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, exp, float, length, max, mix, mrt, normalize, positionGeometry, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { bakedNoise, floatUniform, z, type ComponentFactory } from '@prismfall/sdk';
import { cityOf, f, flicker, releaseCity, signalAt, tick, v3, v4, waveAt, type City, type F } from './air';
import { EYE, FIRES, LANTERNS, METRE, SIGNALS, SIGNAL_FIRES, UP, aboard, signalPlace, type Fires } from './place';

const schema = z.object({ brightness: z.number().min(0).max(3).default(1) });
type Params = z.infer<typeof schema>;

const KIND: Record<Fires, number> = { quay: 0, stalls: 1, altars: 2, jove: 3, vesta: 4 };
const [SIGNAL, ABOARD] = [5, 6];
/** Metres a signal fire is tall. */
const TALL = 3.4;

/** How strongly a fire of its kind burns. */
export function burning(g: City, kind: F, where: F, seed: F): F {
  const is = (k: number): F => f(smoothstep(0.5, 0.4, abs(kind.sub(k))));
  const quay = f(g.quay.mul(waveAt(g, where).mul(1.5).add(1)));
  return f(is(0).mul(quay).add(is(1).add(is(ABOARD)).mul(g.stalls)).add(is(2).mul(g.altars)).add(is(4).mul(g.vesta)).add(is(SIGNAL).mul(signalAt(g, where))).mul(flicker(g, seed)));
}

/** The flames themselves: every one a tongue of fire that turns to the eye. */
export const firesLayer: ComponentFactory<Params> = {
  type: 'romeFires',
  version: 1,
  description: 'The flames of the city: torches on every post of the quays, lamps in the stalls, great baskets of fire before both temples.',
  schema,
  create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const presence = floatUniform(1);
    const burn = FIRES.filter((o) => o.tall > 0);
    const geometry = new InstancedBufferGeometry();
    // A sheet with enough rows to lean in the wind: across -1..1, up 0..1.
    const [rows, corner, index]: [number, number[], number[]] = [6, [], []];
    for (let r = 0; r <= rows; r++) for (const x of [-1, 1]) corner.push(x, r / rows, 0);
    for (let r = 0; r < rows; r++) index.push(r * 2, r * 2 + 1, r * 2 + 2, r * 2 + 2, r * 2 + 1, r * 2 + 3);
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(corner), 3));
    geometry.setIndex(index);
    const signals = Array.from({ length: SIGNAL_FIRES }, (_, k) => k);
    geometry.instanceCount = burn.length + signals.length + LANTERNS.length;
    geometry.setAttribute('fireAt', new InstancedBufferAttribute(Float32Array.from([...burn.flatMap((o) => [...o.at, o.tall]), ...signals.flatMap((k) => [...signalPlace(k), TALL]), ...LANTERNS.flatMap(([x, y, z0]) => [...aboard(x, y, z0), 0.34])]), 4));
    geometry.setAttribute('fireIs', new InstancedBufferAttribute(Float32Array.from([...burn.flatMap((o, i) => [KIND[o.kind], o.along, i * 1.618, o.power]), ...signals.flatMap((k) => [SIGNAL, k * SIGNALS.every, k * 2.41, SIGNALS.power]), ...LANTERNS.flatMap(([, , , power], k) => [ABOARD, 0, k * 3.7, power])]), 4));

    const at = v4(attribute<'vec4'>('fireAt', 'vec4'));
    const is = v4(attribute<'vec4'>('fireIs', 'vec4'));
    const seed = f(is.z);
    const burns = f(burning(g, f(is.x), f(is.y), seed));
    // The galley's lanterns go with her.
    const place = v3(at.xyz.add(g.galleyAt.mul(smoothstep(ABOARD - 0.6, ABOARD - 0.4, is.x))));
    const foot = v3(vec3(EYE[0], EYE[1], EYE[2]).add(place.sub(vec3(0, UP, 0)).mul(METRE)));
    const toEye = v3(normalize(v3(cameraPosition).sub(foot).mul(vec3(1, 0, 1))));
    const right = v3(normalize(cross(vec3(0, 1, 0), toEye)));
    const [x, y] = [f(positionGeometry.x), f(positionGeometry.y)];
    // A stronger fire is taller, and a little wider.
    const tall = f(at.w.mul(burns.max(0).pow(0.6)).mul(METRE).mul(1.35));
    const wide = f(at.w.mul(burns.max(0).pow(0.35)).mul(METRE).mul(0.42));
    const lean = f(g.wind.mul(0.32).add(bakedNoise(v3(vec3(g.time.mul(0.9), seed, y.mul(0.8)))).mul(0.16)).mul(y.mul(y)));
    const material = new MeshBasicNodeMaterial();
    material.positionNode = foot.add(right.mul(x.mul(wide).add(lean.mul(tall)))).add(vec3(0, 1, 0).mul(y.sub(0.06).mul(tall)));

    const [u, v, vb, vs] = [varying(x), varying(y), varying(burns), varying(seed)] as [F, F, F, F];
    const t = f(g.time);
    const lick = f(bakedNoise(v3(vec3(u.mul(0.9).add(vs), v.mul(1.5).sub(t.mul(1.9)), vs.mul(2.3)))).mul(0.55).add(bakedNoise(v3(vec3(u.mul(2.1).add(vs.mul(3)), v.mul(3.1).sub(t.mul(3.3)), vs))).mul(0.35)));
    const off = f(u.add(lick.mul(v.mul(0.9).add(0.12))));
    const width = f(v.oneMinus().max(0).pow(0.75).mul(smoothstep(-0.05, 0.22, v)).mul(0.92).add(0.001));
    const d = f(abs(off).div(width));
    const body = f(smoothstep(1, 0.25, d).mul(smoothstep(1, 0.72, v.add(lick.mul(0.25)))).mul(smoothstep(-0.02, 0.1, v)));
    const core = f(smoothstep(0.8, 0.05, d).mul(smoothstep(0.85, 0.1, v)));
    const color = v3(mix(vec3(1, 0.3, 0.045), vec3(1, 0.74, 0.32), core).mul(core.mul(1.5).add(0.75)));
    // The air round a flame shines a little.
    const glow = f(exp(length(vec3(u.mul(0.9), v.sub(0.3).mul(1.3), 0)).mul(-3.2)).mul(smoothstep(1, 0.4, max(abs(u), abs(v.sub(0.5)).mul(2)))).mul(0.22));
    const light = v3(color.mul(body).add(vec3(1, 0.45, 0.13).mul(glow)).mul(smoothstep(0.02, 0.3, vb)).mul(brightness).mul(presence));
    material.colorNode = vec4(light, 1);
    material.mrtNode = mrt({ emissive: vec4(light.mul(0.55), float(1)) });
    material.blending = AdditiveBlending;
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.name = 'fires:particles';
    const group = new Group();
    group.name = 'fires';
    group.add(mesh);
    g.notMirrored.push(group);

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(value) {
        presence.value = value;
        group.visible = value > 1e-3;
      },
      dispose() {
        g.notMirrored.splice(g.notMirrored.indexOf(group), 1);
        geometry.dispose();
        material.dispose();
        releaseCity(ctx);
      },
    };
  },
};
