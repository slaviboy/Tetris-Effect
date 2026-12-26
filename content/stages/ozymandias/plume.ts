import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, float, mix, smoothstep, varying, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, noBloom } from '@prismfall/sdk';
import { calm, drawn, f, inAir, lightOn, seenFrom, v3, type F, type Sands, type U1 } from './air';
import { EDGE, LINE, WAY, ground } from './dunes';
import { WIND } from './place';
import { SAND } from './sand';

/** The spray flies so far over the lee (metres) in a breath of wind, and in a gust; in so many steps. */
const FLIES = { breath: 1.6, gust: 5.2, steps: 9 } as const;

/** A strip along the crest of the dune, out over its lee: x, z, how high the edge stands there by night, the ground under it; how far out (0 the edge .. 1), and how far along the crest (metres). */
export function stripOf(steps: number = FLIES.steps): BufferGeometry {
  const many = LINE.length / 3;
  const picked: number[] = [];
  for (let i = 0; i < many; i += 3) if (EDGE[i]! > 0.35) picked.push(i);
  const [place, way, index] = [new Float32Array(picked.length * (steps + 1) * 3), new Float32Array(picked.length * (steps + 1) * 3), [] as number[]];
  picked.forEach((i, k) => {
    const [x, z] = [LINE[i * 3]!, LINE[i * 3 + 1]!];
    for (let j = 0; j <= steps; j++) {
      const o = k * (steps + 1) + j;
      place.set([x, ground(x, z), z], o * 3);
      way.set([EDGE[i]!, j / steps, WAY[i]!], o * 3);
      if (k < picked.length - 1 && j < steps) index.push(o, o + 1, o + steps + 1, o + 1, o + steps + 2, o + steps + 1);
    }
  });
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(place, 3));
  out.setAttribute('way', new BufferAttribute(way, 3));
  out.setIndex(index);
  return out;
}

/** Sand that the wind carries over the crest of the dune: a thin veil in a breath of wind, a long one in a gust. */
export function plumeOf(g: Sands, o: { readonly presence: U1; readonly brightness: U1; readonly calm: number }): { readonly object: Mesh; dispose(): void } {
  const shape = stripOf();
  const way = v3(attribute<'vec3'>('way', 'vec3'));
  const foot = v3(attribute<'vec3'>('position', 'vec3'));
  const [high, out, along] = [f(way.x.mul(g.heaped)), way.y, way.z];
  const gust = f(smoothstep(0.25, 1.1, g.blow));
  const long = f(mix(float(FLIES.breath), FLIES.gust, gust));
  // It does not fly off alike everywhere: tufts of it wander along the crest.
  const tuft = f(bakedNoise(v3(vec3(along.div(5.5).sub(g.carried.mul(0.05)), 2.3, g.carried.mul(0.035)))));
  const lifts = f(out.mul(out.mul(-0.8).add(1.25)).mul(mix(float(0.22), 0.85, gust)).mul(tuft.mul(0.9).add(0.75)));
  const at = v3(foot.add(vec3(WIND[0], 0, WIND[1]).mul(out.mul(long))).add(vec3(0, high.add(lifts).add(0.02), 0)));

  const m = new MeshBasicNodeMaterial();
  m.name = 'crest-spray';
  m.positionNode = drawn(at);
  const seen = seenFrom(v3(varying(at)));
  const [u, d, l, h, t] = [f(varying(along)), f(varying(out)), f(varying(long)), f(varying(high)), f(varying(tuft))];
  const streak = (wide: number, far: number, pace: number, seed: number): F => f(bakedNoise(v3(vec3(u.div(wide), d.mul(l).sub(g.carried.mul(pace)).div(far), seed))));
  const body = f(streak(0.42, 2.6, 1.5, 3.1).mul(0.75).add(streak(0.13, 1.3, 1.9, 7.4).mul(0.45)).add(t.mul(0.6)));
  const cover = f(smoothstep(-0.25, 0.85, body).mul(smoothstep(0, 0.05, d)).mul(d.oneMinus().pow(1.5)).mul(smoothstep(0.25, 1.2, h)).mul(g.blow.mul(0.62).min(0.78)));
  const light = lightOn(g, { normal: v3(vec3(0, 1, 0)), seen, open: f(float(1)), low: f(float(0.3)), high: f(seen.at.y) });
  const color = v3(vec3(SAND[0] * 1.2, SAND[1] * 1.22, SAND[2] * 1.32).mul(light));
  m.colorNode = vec4(asShown(v3(inAir(g, color, seen).mul(o.brightness).mul(calm(seen.dir, o.calm))), 1.06).mul(o.presence), cover.mul(o.presence));
  m.transparent = true;
  m.depthWrite = false;
  m.side = DoubleSide;
  m.fog = false;
  m.userData.ownNight = true;
  noBloom(m);
  const object = new Mesh(shape, m);
  object.name = 'crest-spray';
  object.frustumCulled = false;
  object.renderOrder = 2;
  return {
    object,
    dispose() {
      shape.dispose();
      m.dispose();
    },
  };
}
