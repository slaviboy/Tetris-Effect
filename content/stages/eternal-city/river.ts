import { Vector4, type Node } from 'three/webgpu';
import { Fn, Loop, dot, exp, float, inverseSqrt, length, max, min, mix, smoothstep, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { bakedNoise, floatUniform, pixelSize, stillLake, z, type ComponentFactory } from '@prismfall/sdk';
import { SIGNAL, TORCH, calm, cityOf, f, gainOf, releaseCity, signalNow, tick, v2, v3, v4, type F, type V2, type V3 } from './air';
import { EYE, FIRES, LANTERNS, METRE, SIGNALS, SIGNAL_FIRES, UP, WATER, aboard, signalPlace } from './place';
import { roughAt, wavesAt } from './waves';

const schema = z.object({
  brightness: z.number().min(0).max(3).default(1),
  /** How rough the water is. */
  stir: z.number().min(0).max(3).default(0.6),
  /** How strongly the fires stand in it. */
  streaks: z.number().min(0).max(3).default(0.42),
  /** Size of the mirrored picture, as a share of the screen's. */
  resolution: z.number().min(0.2).max(1).default(0.7),
  /** Share of its light the river keeps under the board. */
  calm: z.number().min(0).max(1).default(0.55),
});
type Params = z.infer<typeof schema>;

/** Light that comes out of a whole room is spread wider than a flame's, and columns and lattices keep some of it in. */
const ROOMS = { jove: { share: 0.35, wide: 0.03 }, vesta: { share: 0.12, wide: 0.035 } } as const;

/** The Tiber: it has the whole city a second time, and draws every fire out into a long streak. */
export const riverLayer: ComponentFactory<Params> = {
  type: 'romeRiver',
  version: 1,
  description: 'The Tiber before the city: it mirrors the temples and draws every fire out into a long streak; a landing sends a ring over it.',
  schema,
  create(ctx, p) {
    const g = cityOf(ctx);
    const brightness = floatUniform(p.brightness);
    const stir = floatUniform(p.stir);
    const streaks = floatUniform(p.streaks);
    const c = g.light.color;
    const place = (at: V3): V2 => v2(vec2(at.x.sub(EYE[0]), at.z.sub(EYE[2])).div(METRE));
    /** How rough the river is at a place: smoother and rougher water in long lanes, and the wind. */
    const roughOf = (q: V2): F => {
      const lanes = f(bakedNoise(v3(vec3(q.x.div(11), g.time.mul(0.013), q.y.div(26).sub(g.drift.mul(0.014))))));
      return f(stir.mul(lanes.mul(0.75).add(1)).mul(g.wind.mul(0.9).add(0.78)));
    };
    /** How many metres of the river one point of the picture covers along the line of sight. */
    const pointAt = (far: F): F => f(f(pixelSize(far)).div(METRE).mul(far.div(METRE).div(UP)));

    // Every fire of the city: where it is (metres) and how wide its light is; how strongly it burns just now.
    const signals = Array.from({ length: Math.ceil(SIGNAL_FIRES / 2) }, (_, k) => k * 2);
    const lamps = uniformArray([...FIRES.map((o) => new Vector4(...[o.at[0], o.at[1] + o.tall * 0.45, o.at[2]] as const, o.kind === 'jove' || o.kind === 'vesta' ? ROOMS[o.kind].wide ** 2 : (o.tall * 0.3) ** 2 / 400)), ...LANTERNS.map(([x, y, z0]) => new Vector4(...aboard(x, y, z0), 1e-5)), ...signals.map((k) => new Vector4(...signalPlace(k), 1e-5))], 'vec4');
    /** How strongly each burns, and how far it has moved. */
    const powers = [...FIRES, ...LANTERNS, ...signals].map(() => new Vector4());
    const always = FIRES.length + LANTERNS.length;
    const burning = uniformArray(powers, 'vec4');
    /** Those on the aqueduct are only asked while they burn. */
    const many = uniform(always, 'int');
    const glitter = Fn(([at, dir, slope, rough]: [V3, V3, V2, F]) => {
      const sum = float(0).toVar();
      Loop(many as unknown as Node<'int'>, ({ i }) => {
        const lamp = v4(lamps.element(i));
        const now = v4(burning.element(i));
        const way = v3(lamp.xyz.add(now.yzw).sub(at)).toVar();
        const near = f(dot(way, way)).toVar();
        // The way the water has to lean there to throw the lamp into the eye, and how often it does.
        const half = v3(way.mul(inverseSqrt(near)).sub(dir)).toVar();
        const off = v2(half.xz.div(half.y.max(0.01)).negate().sub(slope)).toVar();
        const wide = f(rough.add(lamp.w)).toVar();
        const often = exp(dot(off, off).div(wide.mul(-2))).div(wide.mul(2 * Math.PI));
        const thrown = f(length(half).mul(0.5).oneMinus().max(0).pow(5).mul(0.98).add(0.02));
        sum.addAssign(often.mul(thrown).mul(now.x).div(near));
      });
      return sum.mul((Math.PI * TORCH) / 4).div(max(dir.y.negate(), 0.1));
    }) as unknown as (at: V3, dir: V3, slope: V2, rough: F) => F;

    const lake = stillLake(ctx, {
      y: WATER,
      radius: 2200,
      resolution: p.resolution,
      lift: 1.5,
      soft: 1,
      cast: { never: g.notMirrored },
      stirred: (at) => f(roughOf(place(at)).mul(0.03)),
      lean: (at) => {
        const [q, far] = [place(at), f(length(at.sub(vec3(EYE[0], EYE[1], EYE[2]))))];
        return wavesAt(q, f(g.time), f(g.drift), roughOf(q), pointAt(far));
      },
      below: (q) => {
        const look = f(q.dir.y.negate().clamp(0, 1));
        return v3(c.water.mul(look.mul(1.3).add(0.5)));
      },
      over: (color, q) => {
        const far = f(q.far.div(METRE));
        const at = v3(vec3(place(q.at).x, 0, place(q.at).y));
        const fires = f(glitter(at, q.dir, q.slope, roughAt(roughOf(place(q.at)), pointAt(q.far))).mul(streaks));
        // The brightest glints go from gold to white, as the flames themselves do.
        const gold = v3(mix(vec3(1, 0.4, 0.09), vec3(1, 0.62, 0.25), smoothstep(0.1, 1.1, fires)).mul(min(fires, 1.25)));
        // Mist lies on the river where it is far away.
        const lies = f(smoothstep(30, 260, far).mul(g.mist).mul(0.55));
        const out = v3(mix(color, c.haze, lies).add(gold));
        return v3(out.mul(calm(q.dir, p.calm, 9, 29)).mul(brightness));
      },
    });
    const root = lake.object;
    root.name = 'river';

    return {
      object: root,
      reactive: { brightness, stir, streaks },
      update(frame) {
        tick(ctx, g, frame);
        FIRES.forEach((o, i) => (powers[i]!.x = gainOf(g, o, i) * o.power * (o.kind === 'jove' || o.kind === 'vesta' ? ROOMS[o.kind].share : 1)));
        const lit = g.signalAge.value < SIGNAL.lasts + 4 * SIGNAL.down + (SIGNAL_FIRES * SIGNALS.every) / SIGNAL.runs;
        LANTERNS.forEach(([, , , power], k) => powers[FIRES.length + k]!.set(g.stalls.value * power * (0.95 + 0.08 * Math.sin(g.time.value * 6.1 + k * 2)), g.galleyAt.value.x, g.galleyAt.value.y, g.galleyAt.value.z));
        many.value = lit ? powers.length : always;
        // Two of them stand for one in the water.
        if (lit) signals.forEach((k, i) => (powers[always + i]!.x = signalNow(g.signalAge.value, k * SIGNALS.every) * SIGNALS.power * 14));
        lake.update(Math.min(frame.dt, 0.1));
      },
      onGameEvent(e) {
        if (g.reduced) return;
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          const column = 'column' in e && e.column !== undefined ? e.column : 5;
          lake.rings.send(column - 5, 0, e.kind === 'hardDrop' ? 0.55 : 0.3);
        } else if (e.kind === 'clear') lake.rings.send(0, 2, Math.min(1.4, 0.5 + 0.22 * e.lines));
      },
      setPresence(v) {
        lake.setPresence(v);
        root.visible = v > 1e-3;
      },
      dispose() {
        lake.dispose();
        releaseCity(ctx);
      },
    };
  },
};
