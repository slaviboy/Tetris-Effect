import { Vector4, type Sprite } from 'three/webgpu';
import { ceil, cos, cross, exp, float, floor, fract, int, max, min, mix, normalize, sin, smoothstep, step, uniform, uniformArray, vec3 } from 'three/tsl';
import { currents, dotCloud, floatUniform, frameUniforms, seeded, type DotCloud } from '@prismfall/sdk';
import { newStance, type Passage } from './pass';
import { cast, gilt, hash, type F, type Tones, type V3, type V4 } from './shared';

/**
 * The gold a beast loses as it passes the board. It is what shows its speed: the animal keeps its
 * place in the picture, and the air it runs through does not. Flakes are torn from its mane, its back
 * and its flanks, hang beside it for a moment and are left behind; and wherever its feet strike, dust
 * is thrown up, all at once, and stays where it was.
 *
 * Nothing is simulated. Each flake lives a few seconds, over and over; when it was last let go says
 * where the body was then, and its age how far it has fallen back. Between two runs the cloud is not
 * drawn at all.
 */

export interface StreamOptions {
  readonly count: number;
  /** Diameter of a flake, and how far it is flung aside, as shares of the animal's length. */
  readonly size: number;
  readonly fling: number;
  /** Seconds a flake lives at most. */
  readonly life: number;
  /** Body lengths a second at which it is left behind. */
  readonly pace: number;
  readonly light: number;
  readonly tones: Tones;
  readonly seed: number;
}

/** What the gold is torn from: the animal's build, and how it runs. */
export interface Runner {
  /** Height and half the width of its body, in lengths. */
  readonly tall: number;
  readonly wide: number;
  /** Seconds of a stride, and those after which its forefeet and its hind feet strike for the first time. */
  readonly stride: number;
  readonly fore: number;
  readonly hind: number;
  /** Share of the gold that its feet throw up (0: it has none, or never touches the ground). */
  readonly kick: number;
}

/** Moments of the run the shader is given, evenly spaced, and three entries for each: place and length, ahead, up. */
const MOMENTS = 24;

export class LeafStream {
  readonly cloud: DotCloud;
  readonly brightness = floatUniform(1);
  /** 0..1: the gold runs faster and brighter. */
  readonly surge = floatUniform(0);
  private readonly tables = [0, 1].map(() => Array.from({ length: MOMENTS * 3 }, () => new Vector4(0, -4000, 0, 1)));
  /** Of each side's run: its start, the seconds in which gold is lost, how much of it, seconds of a stride. */
  private readonly runs = [uniform(new Vector4(-1000, 6, 0, 1)), uniform(new Vector4(-1000, 6, 0, 1))] as const;
  /** Of each side's runner: first strike of the forefeet and of the hind feet, share they throw up; and the height of the body. */
  private readonly feet = [uniform(new Vector4()), uniform(new Vector4())] as const;
  private readonly builds = [uniform(new Vector4()), uniform(new Vector4())] as const;
  private readonly life: number;

  constructor(o: StreamOptions) {
    this.life = o.life;
    const random = seeded(o.seed);
    const n = Math.max(1, o.count);
    const home = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      home[i * 3] = (Math.floor(i / 2) + random()) / Math.ceil(n / 2);
      home[i * 3 + 1] = random() * Math.PI * 2;
      home[i * 3 + 2] = Math.sqrt(random());
      sizes[i] = o.size * (0.6 + 0.7 * random() + (random() > 0.96 ? 1.1 : 0));
      // Where along the body: most of it from the mane and the shoulders, for what is torn off there passes the whole of it.
      extra[i * 4] = 0.5 - 0.9 * random() ** 1.5;
      extra[i * 4 + 1] = 0.5 + 0.5 * random();
      extra[i * 4 + 2] = random();
      extra[i * 4 + 3] = i % 2;
    }
    const arrays = this.tables.map((w) => cast<{ element(i: unknown): V4 }>(uniformArray(w, 'vec4')));
    const time = frameUniforms.time;
    let age: F = cast<F>(float(0));
    let left: F = cast<F>(float(0));
    let long: F = cast<F>(float(1));
    let strength: F = cast<F>(float(0));
    let kicked: F = cast<F>(float(0));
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
        const of = (pair: readonly [unknown, unknown]): V4 => cast<V4>(mix(cast<V4>(pair[0]), cast<V4>(pair[1]), side));
        const run = of(this.runs);
        const feet = of(this.feet);
        const build = of(this.builds);
        // Which of its lives this is, and when it was let go; what the feet throw up waits for them to strike.
        const t = time.sub(run.x);
        const lives = t.div(o.life).add(dot.home.x);
        const turn = floor(lives);
        const torn = t.sub(fract(lives).mul(o.life));
        kicked = cast<F>(step(hash(dot.seed, 3), feet.z));
        const fore = step(0.5, hash(dot.seed, 4));
        const first = mix(feet.y, feet.x, fore);
        const struck = first.add(ceil(torn.sub(first).div(run.w)).mul(run.w));
        const born = mix(torn, struck, kicked);
        age = cast<F>(t.sub(born));
        const life = dot.extra.y.mul(mix(float(o.life), float(o.life).sub(run.w), kicked));
        left = cast<F>(float(1).sub(age.div(life)));
        strength = cast<F>(run.z.mul(smoothstep(0, 0.6, born)).mul(smoothstep(run.y, run.y.mul(0.85), born)));

        // The body at that moment.
        const x = min(born.div(run.y).clamp(0, 1).mul(MOMENTS - 1), MOMENTS - 1.001);
        const i = floor(x);
        const at = (k: number): V4 => {
          const row = (array: { element(i: unknown): V4 }): V4 => cast<V4>(mix(array.element(int(i.mul(3).add(k + 0.5))), array.element(int(i.mul(3).add(k + 3.5))), x.sub(i)));
          return cast<V4>(mix(row(arrays[0] as (typeof arrays)[number]), row(arrays[1] as (typeof arrays)[number]), side));
        };
        const place = at(0);
        const ahead = normalize(at(1).xyz);
        const up = normalize(at(2).xyz);
        const right = cross(ahead, up);
        long = cast<F>(place.w);

        const s = max(age, 0);
        const chance = fract(dot.extra.z.mul(7.31).add(turn.mul(0.618)));
        const other = fract(dot.extra.z.mul(3.77).add(turn.mul(0.414)));
        const pace = this.surge.mul(0.7).add(1).mul(o.pace);
        // Torn off: it comes away slowly, then the air takes it; spreading, tossed about, sinking.
        const shoulder = smoothstep(-0.45, 0.3, dot.extra.x).mul(0.3).add(0.7);
        const leafUp = chance.mul(0.72).add(0.32).mul(build.x).mul(shoulder);
        const wide = exp(s.mul(-1.6)).oneMinus().mul(dot.home.z).mul(o.fling);
        const leaf = vec3(dot.extra.x.sub(s.sub(exp(s.mul(-3)).oneMinus().div(3)).mul(pace)), leafUp.add(sin(dot.home.y).mul(wide)).sub(s.mul(s).mul(0.022)), other.mul(2).sub(1).mul(build.y).add(cos(dot.home.y).mul(wide)));
        // Thrown up: outward from the foot in an arc, and the ground carries it away.
        const jump = exp(s.mul(-2.6)).oneMinus();
        const dust = vec3(
          mix(float(-0.3), float(0.24), fore).add(chance.sub(0.5).mul(0.16)).sub(s.mul(pace).mul(other.mul(0.3).add(0.75))).sub(jump.mul(chance).mul(0.14)),
          jump.mul(chance.mul(chance).mul(0.4).add(0.04)).sub(s.mul(s).mul(0.07)).add(0.01),
          cos(dot.home.y).mul(jump.mul(0.16).add(0.05)).mul(dot.home.z),
        );
        const q = mix(leaf, dust, kicked);
        const air = currents(cast<V3>(q.mul(2.6).add(dot.seed.mul(1.3))), cast<F>(time.mul(0.6))).mul(smoothstep(0, 1.1, s)).mul(0.1);
        return cast<V3>(place.xyz.add(ahead.mul(q.x).add(up.mul(q.y)).add(right.mul(q.z)).add(air).mul(long)));
      },
      light: (dot) => {
        // A flake is a tiny mirror: mostly dim, and for a moment as bright as the light itself.
        const turn = sin(time.mul(hash(dot.seed, 1).mul(5).add(2.4)).add(dot.extra.z.mul(40))).abs();
        const flash = turn.pow(9).mul(mix(2.4, 1.2, kicked));
        const level = flash.add(mix(0.34, 0.5, kicked)).mul(smoothstep(0, 0.35, left)).mul(this.surge.mul(0.5).add(1)).mul(o.light).mul(strength).mul(this.brightness);
        return gilt(cast<F>(level), o.tones);
      },
      scale: () => cast<F>(long.mul(step(0, age)).mul(smoothstep(0, 0.1, age)).mul(smoothstep(0, 0.3, left)).mul(step(1e-3, strength)).mul(mix(1, 0.8, kicked))),
    });
  }

  get object(): Sprite {
    return this.cloud.object;
  }

  /** A run begins on this side: its course is laid out for the shader. `seconds` is the length of the run, `strength` how much gold it costs. */
  start(side: 0 | 1, passage: Passage, now: number, seconds: number, strength: number, by: Runner): void {
    const table = this.tables[side] as Vector4[];
    const at = newStance();
    for (let i = 0; i < MOMENTS; i++) {
      passage.at((i / (MOMENTS - 1)) * passage.end, at);
      (table[i * 3] as Vector4).set(at.x, at.y, at.z, at.length);
      (table[i * 3 + 1] as Vector4).set(at.fx, at.fy, at.fz, 0);
      (table[i * 3 + 2] as Vector4).set(at.ux, at.uy, at.uz, 0);
    }
    const stride = Math.min(this.life * 0.75, Math.max(0.2, by.stride));
    this.runs[side].value.set(now, seconds * passage.end, strength, stride);
    this.feet[side].value.set(by.fore, by.hind, by.kick, 0);
    this.builds[side].value.set(by.tall, by.wide, 0, 0);
  }

  /** Is there still gold in the air at `now`? */
  alive(now: number): boolean {
    return this.runs.some((r) => now - r.value.x < r.value.y + this.life + 0.5);
  }
}
