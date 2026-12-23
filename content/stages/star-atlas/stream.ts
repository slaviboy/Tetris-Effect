import { Vector4, type Sprite } from 'three/webgpu';
import { cos, cross, exp, float, floor, int, max, min, mix, normalize, sin, smoothstep, sqrt, step, uniform, uniformArray, vec3 } from 'three/tsl';
import { currents, dotCloud, floatUniform, frameUniforms, seeded, type DotCloud } from '@prismfall/sdk';
import { cast, gilt, hash, type F, type Tones, type V3, type V4 } from './shared';
import { SETTING_OFF, WAY_STEPS, type Way } from './way';

/**
 * The gold leaf a beast loses as it passes the board: flakes shaken off all along its way, each at
 * the moment the animal is there. They fly on after it for a while, spread, turn over and over in the
 * light, sink and go out. Nothing is simulated: a flake's place is worked out from its age, so a
 * thousand of them cost nothing between two runs.
 */

export interface StreamOptions {
  readonly count: number;
  /** Diameter of a flake, and how far it is flung aside, as shares of the animal's length. */
  readonly size: number;
  readonly fling: number;
  /** Seconds a flake lives. */
  readonly life: number;
  readonly light: number;
  readonly tones: Tones;
  readonly seed: number;
}

/** Places of the way the shader is given. */
const STATIONS = 16;

export class LeafStream {
  readonly cloud: DotCloud;
  readonly brightness = floatUniform(1);
  /** 0..1: the gold runs faster and brighter. */
  readonly surge = floatUniform(0);
  private readonly ways = [0, 1].map(() => Array.from({ length: STATIONS }, () => new Vector4(0, -4000, 0, 1)));
  /** When each side's run began, how long it takes, and how strong its stream is. */
  private readonly runs = [uniform(new Vector4(-1000, 6, 0, 1)), uniform(new Vector4(-1000, 6, 0, 1))] as const;
  private readonly life: number;

  constructor(o: StreamOptions) {
    this.life = o.life;
    const random = seeded(o.seed);
    const n = Math.max(1, o.count);
    const home = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      home[i * 3] = Math.min(1, Math.max(0, (Math.floor(i / 2) + random()) / Math.ceil(n / 2)));
      home[i * 3 + 1] = random() * Math.PI * 2;
      home[i * 3 + 2] = Math.sqrt(random());
      sizes[i] = o.size * (0.6 + 0.7 * random() + (random() > 0.96 ? 1.1 : 0));
      extra[i * 4] = -0.05 + 0.5 * random() ** 2;
      extra[i * 4 + 1] = 0.5 + 0.5 * random();
      extra[i * 4 + 2] = random();
      extra[i * 4 + 3] = i % 2;
    }
    const arrays = this.ways.map((w) => cast<{ element(i: unknown): V4 }>(uniformArray(w, 'vec4')));
    const time = frameUniforms.time;
    let age: F = cast<F>(float(0));
    let left: F = cast<F>(float(0));
    let long: F = cast<F>(float(1));
    let strength: F = cast<F>(float(0));
    this.cloud = dotCloud({
      name: 'starAtlasStream:particles',
      positions: home,
      sizes,
      extra,
      seed: o.seed,
      bloom: 0.35,
      minPixels: 1.2,
      maxPixels: 12,
      haze: { color: '#000000', density: 1e-4 },
      renderOrder: 4,
      position: (dot) => {
        const side = dot.extra.w;
        const run = cast<V4>(mix(this.runs[0], this.runs[1], side));
        const along = min(dot.home.x.mul(STATIONS - 1), STATIONS - 1.001);
        const i = floor(along);
        const at = (k: F): V4 => cast<V4>(mix((arrays[0] as (typeof arrays)[number]).element(int(k)), (arrays[1] as (typeof arrays)[number]).element(int(k)), side));
        const a = at(cast<F>(i));
        const b = at(cast<F>(i.add(1)));
        const place = mix(a, b, along.sub(i));
        const ahead = normalize(b.xyz.sub(a.xyz).add(vec3(1e-5, 0, 0)));
        const right = normalize(cross(ahead, vec3(0, 1, 0)));
        // `wayTime`: when the animal passes this place, as a share of its run.
        const y = dot.home.x.mul(1 - SETTING_OFF / 2);
        const passed = mix(y.add(SETTING_OFF / 2), sqrt(y.mul(2 * SETTING_OFF)), step(y, SETTING_OFF / 2));
        const life = dot.extra.y.mul(this.life);
        age = cast<F>(time.sub(run.x).sub(passed.mul(run.y)).sub(dot.extra.x));
        left = cast<F>(float(1).sub(age.div(life)));
        long = cast<F>(place.w);
        strength = cast<F>(run.z);
        const t = max(age, 0);
        const wide = t.mul(0.55).add(1).mul(dot.home.z).mul(o.fling);
        const off = right.mul(cos(dot.home.y).mul(wide)).add(vec3(0, 1, 0).mul(sin(dot.home.y).mul(wide).mul(0.8).add(0.3)));
        // Carried on after the animal, slower and slower; sinking, and tossed by the air it has stirred.
        const carried = float(1).sub(exp(t.mul(-1.2))).mul(0.42).mul(this.surge.mul(0.8).add(1));
        const air = currents(cast<V3>(place.xyz.div(long).mul(1.6).add(off.mul(2)).add(dot.seed.mul(1.7))), cast<F>(time.mul(0.55))).mul(smoothstep(0, 1.4, t)).mul(0.16);
        return cast<V3>(place.xyz.add(off.add(ahead.mul(carried)).add(air).sub(vec3(0, 1, 0).mul(t.mul(t).mul(0.012).add(t.mul(0.035)))).mul(long)));
      },
      light: (dot) => {
        // A flake is a tiny mirror: mostly dim, and for a moment as bright as the light itself.
        const turn = sin(time.mul(hash(dot.seed, 1).mul(5).add(2.4)).add(dot.extra.z.mul(40))).abs();
        const flash = turn.pow(9).mul(2.4);
        const level = flash.add(0.34).mul(smoothstep(0, 0.25, left)).mul(this.surge.mul(0.5).add(1)).mul(o.light).mul(strength).mul(this.brightness);
        return gilt(cast<F>(level), o.tones);
      },
      scale: () => cast<F>(long.mul(step(0, age)).mul(smoothstep(0, 0.12, age)).mul(smoothstep(0, 0.3, left))),
    });
  }

  get object(): Sprite {
    return this.cloud.object;
  }

  /** A run begins on this side: its way is laid out, and the flakes wait for the animal along it. */
  start(side: 0 | 1, way: Way, now: number, seconds: number, strength: number): void {
    const places = this.ways[side] as Vector4[];
    places.forEach((v, i) => {
      const x = (i / (STATIONS - 1)) * WAY_STEPS;
      const k = Math.min(WAY_STEPS - 1, Math.floor(x));
      const f = x - k;
      const at = (r: number): number => {
        const a = way.places[k * 4 + r] as number;
        return a + ((way.places[(k + 1) * 4 + r] as number) - a) * f;
      };
      v.set(at(0), at(1), at(2), at(3));
    });
    this.runs[side].value.set(now, seconds, strength, 1);
  }

  /** Is there still leaf in the air at `now`? */
  alive(now: number): boolean {
    return this.runs.some((r) => now - r.value.x < r.value.y + this.life + 1);
  }
}
