import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, Vector4 } from 'three/webgpu';
import { attribute, exp, float, int, mix, smoothstep, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, noBloom } from '@prismfall/sdk';
import { calm, drawn, f, inAir, lightOn, seenFrom, v2, v3, v4, type F, type Sands, type U1 } from './air';
import { ground, heap } from './dunes';
import { sandAbout, stands, standsAt, THE_KING } from './figures';
import { KING, WIND } from './place';
import { SAND } from './sand';

/**
 * Sand that runs off the king. At certain places of his the sand of three thousand years comes over an edge; with every
 * landing some of these begin to run, those on the side where the piece came down, and run dry again. Each is one
 * ribbon along the way the grains fall: what is so many seconds down the way has left the edge so many seconds ago.
 */

/** How fast falling sand gets at last (metres a second), and how long it takes to get there (seconds). */
const FALL = { last: 8.2, takes: 0.95 } as const;
/** How far it has fallen after so many seconds. */
export const fallen = (t: number): number => FALL.last * (t - FALL.takes * (1 - Math.exp(-t / FALL.takes)));
/** How long it falls so many metres. */
export function fallTime(metres: number): number {
  if (metres <= 0) return 0;
  let t = Math.sqrt((2 * metres * FALL.takes) / FALL.last);
  for (let i = 0; i < 6; i++) t += (metres - fallen(t)) / (FALL.last * (1 - Math.exp(-t / FALL.takes)));
  return t;
}

/** A place where sand comes over an edge: where (his own metres), and which way it leaves him. */
export interface Spout {
  readonly at: readonly [number, number, number];
  readonly out: readonly [number, number];
}
/** Looks for edges on a figure that the viewer sees: the stone turns from lying to standing there. None is nearer to another than `apart`. */
export function spoutsOf(position: ArrayLike<number>, normal: ArrayLike<number>, o: { readonly many: number; readonly apart: number; readonly above: number; readonly viewer: readonly [number, number]; readonly seed?: number }): Spout[] {
  let state = o.seed ?? 7;
  const rand = (): number => (state = (state * 16807) % 2147483647) / 2147483647;
  const fits: number[] = [];
  for (let i = 0; i < position.length / 3; i++) {
    const [nx, ny, nz] = [normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!];
    if (position[i * 3 + 1]! < o.above || ny < 0.36 || ny > 0.82) continue;
    const flat = Math.hypot(nx, nz);
    if ((nx * o.viewer[0] + nz * o.viewer[1]) / flat < 0.05) continue;
    fits.push(i);
  }
  const out: Spout[] = [];
  for (let tries = 0; tries < fits.length * 2 && out.length < o.many; tries++) {
    const i = fits[Math.floor(rand() * fits.length)]!;
    const at = [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!] as const;
    if (out.some((s) => Math.hypot(s.at[0] - at[0], (s.at[1] - at[1]) * 0.6, s.at[2] - at[2]) < o.apart)) continue;
    const flat = Math.hypot(normal[i * 3]!, normal[i * 3 + 2]!);
    out.push({ at, out: [normal[i * 3]! / flat, normal[i * 3 + 2]! / flat] });
  }
  return out;
}

/** The last landings are remembered: seconds ago, how strong, where on him (-1 his side at the viewer's left .. 1), how wide. */
const LANDINGS = 8;
const STEPS = 22;
const RAD = Math.PI / 180;

export interface FallingSand {
  readonly object: Group;
  /** `side`: -1 .. 1 across the king, as he is seen; `wide`: how much of him it shakes. */
  shake(side: number, power: number, wide: number): void;
  update(dt: number): void;
  dispose(): void;
}

export function fallingSand(g: Sands, king: BufferGeometry, o: { readonly many: number; readonly presence: U1; readonly brightness: U1; readonly calm: number }): FallingSand {
  const turn = KING.turn * RAD;
  // Towards the viewer, in his own axes, and what is right for the viewer.
  const [vx, vz] = [-KING.at[0] / Math.hypot(...KING.at), -KING.at[1] / Math.hypot(...KING.at)];
  const viewer = [vx * Math.cos(turn) - vz * Math.sin(turn), vx * Math.sin(turn) + vz * Math.cos(turn)] as const;
  const right = [vz, -vx] as const;
  const spouts = spoutsOf(king.getAttribute('position').array, king.getAttribute('normal').array, { many: o.many, apart: 0.3, above: 4.9, viewer });
  const across = spouts.map((s) => {
    const [x, , z] = standsAt(THE_KING, s.at, 0, false);
    return (x * right[0] + z * right[1]) / 1.55;
  });

  const landings = Array.from({ length: LANDINGS }, () => new Vector4(1e4, 0, 0, 1));
  const ends = spouts.map(() => 1);
  const heard = uniformArray(landings);
  const last = uniformArray(ends);
  let next = 0;

  // Two ribbons' edges a spout, and where the sand comes down a low puff of dust.
  const [place, way, own, spot, index] = [[] as number[], [] as number[], [] as number[], [] as number[], [] as number[]];
  spouts.forEach((s, k) => {
    const [ox, , oz] = standsAt(THE_KING, [s.out[0], 0, s.out[1]], 0, false);
    const seed = ((k * 0.618034) % 1) + 0.01;
    for (let j = 0; j <= STEPS; j++)
      for (const side of [0, 1]) {
        place.push(...s.at);
        way.push(ox, oz, across[k]!, seed);
        own.push(k, 0);
        spot.push(side, j / STEPS);
        if (j < STEPS && side === 0) {
          const q = place.length / 3 - 1;
          index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
        }
      }
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      place.push(...s.at);
      way.push(ox, oz, across[k]!, seed);
      own.push(k, 1);
      spot.push(u, v);
    }
    const q = place.length / 3 - 4;
    index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
  });
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(place), 3));
  shape.setAttribute('way', new BufferAttribute(Float32Array.from(way), 4));
  shape.setAttribute('own', new BufferAttribute(Float32Array.from(own), 2));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from(spot), 2));
  shape.setIndex(index);

  const out = v4(attribute<'vec4'>('way', 'vec4'));
  const kind = v2(attribute<'vec2'>('own', 'vec2'));
  const at = v2(uv());
  const puff = kind.y;
  const falls = f(last.element(int(kind.x.add(0.5))));
  // Seconds since what is here has left the edge.
  const t = f(mix(at.y, 1, puff).mul(falls));
  const eased = f(exp(t.div(-FALL.takes)).oneMinus().mul(FALL.takes));
  const down = f(t.sub(eased).mul(FALL.last));
  const from = stands(g, THE_KING, v3(attribute<'vec3'>('position', 'vec3')), true);
  const drift = f(t.mul(t).mul(g.blow).mul(0.5));
  const middle = v3(from.add(vec3(out.x, 0, out.y).mul(eased.mul(0.85).add(0.05))).add(vec3(WIND[0], 0, WIND[1]).mul(drift)).sub(vec3(0, down, 0)));
  const wide = f(mix(t.mul(0.24).add(0.12), 1.7, puff));
  const high = f(puff.mul(at.y.mul(0.75).sub(0.12)));
  const spread = v3(vec3(right[0], 0, right[1]).mul(at.x.sub(0.5).mul(wide)));
  const where = v3(middle.add(spread).add(vec3(0, high, 0)));

  // How much runs over this edge at the moment it left: every landing adds its own.
  let flow = f(float(0));
  for (let i = 0; i < LANDINGS; i++) {
    const l = v4(heard.element(i));
    const ago = f(l.x.sub(t));
    const near = f(exp(out.z.sub(l.z).div(l.w).pow(2).negate()));
    flow = f(flow.add(smoothstep(0, 0.16, ago).mul(exp(ago.max(0).div(l.y.mul(0.7).add(0.35)).negate())).mul(l.y).mul(near)));
  }
  // And the wind keeps a few of them trickling as long as sand lies on him.
  const seed = f(out.w);
  flow = f(flow.add(g.blow.mul(0.22).mul(g.heaped).mul(smoothstep(0.72, 0.74, seed))));
  // Not every edge has the same sand behind it.
  const runs = f(varying(flow.mul(seed.mul(7.3).fract().mul(0.9).add(0.45)).min(1.4)));

  const m = new MeshBasicNodeMaterial();
  m.name = 'falling-sand';
  m.positionNode = drawn(where);
  const seen = seenFrom(v3(varying(where)));
  const spots = v2(varying(at));
  const isPuff = f(varying(puff));
  const since = f(varying(t));
  const own1 = f(varying(seed));
  // Grains draw out into threads as they fall.
  const thread = (thin: number, long: number, s: number): F => f(bakedNoise(v3(vec3(spots.x.mul(thin).add(own1.mul(43)), g.time.sub(since).mul(long), own1.mul(17).add(s)))));
  const body = f(thread(2.6, 1.7, 0.3).add(thread(7, 4.6, 5.1).mul(0.55)));
  const edge = f(smoothstep(0, 0.4, spots.x).mul(smoothstep(1, 0.6, spots.x)));
  // While much runs it is one veil; as it runs dry it comes apart into threads.
  const stream = f(smoothstep(-0.1, 0.95, runs.mul(0.95).add(body.mul(1.15)).sub(0.08)).mul(edge).mul(smoothstep(0, 0.2, runs)).mul(smoothstep(0, 0.04, spots.y)).mul(smoothstep(1, 0.95, spots.y)).mul(mix(1, 0.62, spots.y)));
  const around = f(vec2(spots.x.sub(0.5).mul(2), spots.y.sub(0.25).mul(1.6)).length());
  const cloud = f(smoothstep(1, 0.1, around).mul(bakedNoise(v3(vec3(spots.x.mul(1.4).add(own1.mul(29)), spots.y.sub(g.time.mul(0.6)), g.time.mul(0.35)))).mul(0.9).add(0.55)).mul(runs.min(1)).mul(0.24));
  const light = lightOn(g, { normal: v3(vec3(vx * 0.5, 0.75, vz * 0.5)), seen, open: f(float(0.9)), low: f(float(0.4)), high: f(seen.at.y) });
  const color = v3(vec3(SAND[0] * 1.12, SAND[1] * 1.12, SAND[2] * 1.15).mul(light));
  m.colorNode = vec4(asShown(v3(inAir(g, color, seen).mul(o.brightness).mul(calm(seen.dir, o.calm))), 1.06).mul(o.presence), mix(stream.mul(0.74), cloud, isPuff).mul(o.presence));
  m.transparent = true;
  m.depthWrite = false;
  m.side = DoubleSide;
  m.fog = false;
  m.userData.ownNight = true;
  noBloom(m);
  const mesh = new Mesh(shape, m);
  mesh.name = 'falling-sand';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const object = new Group();
  object.name = 'falling';
  object.add(mesh);

  const { day, night } = sandAbout(KING, THE_KING.reach);
  let level = NaN;
  return {
    object,
    shake(side, power, wide) {
      if (g.reduced && power < 0.6) return;
      landings[next]!.set(0, power * (g.reduced ? 0.5 : 1), side, wide);
      next = (next + 1) % LANDINGS;
    },
    update(dt) {
      for (const l of landings) l.x += dt;
      // As the sand sinks it has further to fall.
      if (Math.abs(level - g.heaped.value) < 0.004) return;
      level = g.heaped.value;
      spouts.forEach((s, k) => {
        const [x, y, z] = standsAt(THE_KING, s.at, level);
        const [ex, ez] = [x + s.out[0] * 0.8, z + s.out[1] * 0.8];
        const near = Math.hypot(ex - KING.at[0], ez - KING.at[1]) < THE_KING.reach * 1.6;
        const plane = (p: readonly [number, number, number]): number => p[0] + p[1] * (ex - KING.at[0]) + p[2] * (ez - KING.at[1]);
        const sand = near ? plane(day) + plane(night) * level : ground(ex, ez) + heap(ex, ez) * level;
        ends[k] = fallTime(Math.max(0.2, y - sand));
      });
    },
    dispose() {
      shape.dispose();
      m.dispose();
    },
  };
}

/** Which side of the king a landing shakes, by where on the board the middle of the piece came down (0 its left edge .. 10). */
export const sideFor = (column: number | undefined): number => ((column ?? 5) / 10) * 2 - 1;
