import { Group } from 'three/webgpu';
import { cameraPosition, cos, exp, float, fract, mix, pow, sin, smoothstep, step, uniform, vec3 } from 'three/tsl';
import { Noise2, clearFront, dotCloud, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { REGION_COUNT, SEA, regionAt, shares } from './country';
import { follow, mod, num, smooth, type Num } from './maths';
import { as, calm, inSight, lineOf, node, paint, real, regionNode, releaseLine, tick, type F, type V3 } from './shared';

const schema = z.object({
  /** Where it stands when the sea opens, and where it comes to rest as the line follows the bay: degrees to the left of straight ahead. */
  from: z.number().min(16).max(45).default(25),
  to: z.number().min(16).max(45).default(34),
  /** How far away it is, in units: its drift across the picture follows from that. */
  away: z.number().min(800).max(20_000).default(4000),
  /** Its lamp over the sea, and how far its beam can be followed through the haze. */
  lampY: z.number().positive().default(105),
  reach: z.number().positive().default(860),
  /** Seconds for a whole turn, and half the angle of the beam in degrees. */
  turn: z.number().min(6).default(13),
  width: z.number().positive().max(20).default(7),
  /** What shines backwards out of the lantern, as a share of the beam. */
  back: z.number().min(0).max(1).default(0.32),
  /** Dots of haze in the beam at High detail, and of the headland under it. */
  haze: z.number().int().min(0).max(20_000).default(3400),
  headland: z.number().int().min(0).max(10_000).default(5200),
  lamp: zColor.default('#ffedc4'),
  /** The keeper's windows. */
  windows: zColor.default('#ffb258'),
  brightness: z.number().min(0).default(1),
  /** Light of the lantern itself at rest, and what it gains while the beam looks this way. */
  lantern: z.tuple([z.number().min(0), z.number().min(0)]).default([0.85, 1.15]),
  /** Its light on the water. */
  water: z.number().min(0).default(0.6),
  size: z.number().positive().default(1),
});
type Params = z.infer<typeof schema>;

/** The distance it is drawn at: everything is brought nearer and made smaller by the same share, which looks the same. */
const DRAWN = 1250;
/** The haze a turning beam passes through comes round in this many equal slices of a turn. */
export const SLICES = 15;

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * How far to the left it is seen (as the picture is measured: x over distance) after `way` units
 * of travel along the shore. It begins to fall behind as anything at that distance would; the line
 * then bends round the bay with it.
 */
export function bearingAt(way: number, p: Pick<Params, 'from' | 'to' | 'away'>): number {
  const a = Math.tan(rad(p.from));
  const b = Math.tan(rad(p.to));
  const span = b - a;
  if (Math.abs(span) < 1e-6) return -a;
  return -(a + span * (1 - Math.exp(-Math.max(0, way) / (p.away * Math.abs(span)))));
}

/**
 * How bright the beam looks for the angle at which it is seen: `toward` is 1 when it points at the
 * eye, −1 when it points away. Haze throws light mostly onwards, so it is brighter coming than
 * going; and end on, where all of it lies in one spot, each part gives less, so that the turn is a
 * swell and never a flash.
 */
export function beamLook(toward: number): number {
  const g = 0.3;
  const scatter = Math.pow((1 + g * g) / (1 + g * g - 2 * g * toward), 1.5);
  return scatter * (0.13 + 0.87 * (1 - toward * toward));
}

/** The lantern, for the angle (radians) between the beam and the eye. */
export const lanternLook = (angle: number, rest: number, gain: number): number => rest + gain * Math.exp(-((angle / 0.3) ** 2));

/** The headland's outline: height over the sea at `x` units to the right of the lighthouse (its tip is there; the land runs back to the left). */
export function headlandHeight(x: number, noise: Noise2): number {
  const tip = smooth(190, 105, x);
  const back = smooth(-1500, -1100, x);
  const rough = noise.fbm(x / 210, 3.7, 4);
  const hill = 74 * Math.exp(-((x / 230) ** 2)) + 58 * smooth(-160, -620, x) + rough * 46;
  return Math.max(4, hill) * tip * back;
}

const BEAM = 0;
const LANTERN = 1;
const HALO = 2;
const GLADE = 3;
const HOUSE = 4;

/**
 * A lighthouse on the headland across the bay, by its light: a cone of haze that turns slowly and
 * is only ever seen far to the left, a lantern that swells as the beam looks this way, and its
 * path on the water. It belongs to the coast.
 */
export const lighthouseLayer: ComponentFactory<Params> = {
  type: 'nightTrainLighthouse',
  version: 1,
  description: 'The lighthouse of the coast: a slowly turning beam in the haze far to the left, on a dotted headland, with its light on the sea.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    const q = ctx.quality;
    const group = new Group();
    group.name = 'night-train:lighthouse';
    const near = DRAWN / p.away;
    /** One pixel at 1080 lines, at the distance it is drawn at. */
    const px = DRAWN / 1410;
    const bearing = uniform(bearingAt(0, p));
    const turned = uniform(0);
    const there = uniform(0);
    const rnd = seeded(1201);

    // ---- The light
    const beam = scaledCount(p.haze, q.detail, q.particles);
    const glade = Math.round(beam * 0.16);
    const n = beam + 2 + glade + 5;
    const positions = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    let at = 0;
    const put = (role: number, home: readonly [number, number, number], size: number, which = 0): void => {
      positions.set(home, at * 3);
      sizes[at] = size;
      extra.set([role, which, rnd(), rnd()], at * 4);
      at++;
    };
    const gauss = (): number => (rnd() + rnd() + rnd() - 1.5) / 0.75;
    for (let i = 0; i < beam; i++) put(BEAM, [p.reach * Math.pow(rnd(), 1.15), rnd(), gauss()], px * (1.2 + rnd() * rnd() * 1.5), i % 4 === 3 ? 1 : 0);
    put(LANTERN, [0, 0, 0], px * 5.5);
    put(HALO, [0, 0, 0], px * 46);
    for (let i = 0; i < glade; i++) put(GLADE, [70 * Math.pow(900 / 70, rnd()), gauss(), rnd()], 1);
    for (let i = 0; i < 5; i++) put(HOUSE, [-22 - i * 9 - (i > 2 ? 26 : 0), -p.lampY + 88 - (i % 2) * 5, 0], px * 1.9);

    const time = as<F>(frameUniforms.time);
    const lampColor = paint(p.lamp);
    const warm = paint(p.windows);
    const slice = (Math.PI * 2) / SLICES;
    const wide = rad(p.width);
    /** The direction from the lantern to the eye, level. */
    const level = as<F>(bearing.mul(bearing).add(1).sqrt());
    const toward = (az: F): F => as<F>(cos(az).mul(bearing.negate()).add(sin(az)).div(level));
    /** Twin of `lanternLook`, by the cosine (1 − angle² / 2 near the middle). */
    const looks = (az: F): F => as<F>(exp(float(1).sub(toward(az)).mul(-2 / (0.3 * 0.3))));
    const here = as<F>(looks(as<F>(turned)).add(looks(as<F>(turned.add(Math.PI))).mul(p.back)));
    let found = { color: vec3(0, 0, 0) as unknown as V3, size: float(1) as unknown as F };
    const light = dotCloud({
      positions,
      sizes,
      extra,
      seed: 1201,
      minPixels: 1.1,
      maxPixels: 140,
      haze: { color: '#000000', density: 1e-7 },
      bloom: 0.3,
      renderOrder: -11,
      name: 'night-train:lighthouse:particles',
      position: (dt) => {
        const role = as<F>(dt.extra.x);
        const is = (k: number): F => as<F>(float(1).sub(role.sub(k).abs().min(1)));
        const inBeam = is(BEAM);
        const onWater = is(GLADE);
        // The haze stands still and the beam turns through it: seen from the beam, each mote crosses from one side to the other.
        const across = fract(dt.home.y.sub(turned.div(slice))).sub(0.5).mul(slice);
        const az = as<F>(turned.add(dt.extra.y.mul(Math.PI)).add(across));
        const r = as<F>(dt.home.x);
        const lift = dt.home.z.mul(r.add(14)).mul(Math.tan(wide)).mul(0.62);
        const out = vec3(cos(az).mul(r), lift, sin(az).mul(r)).mul(inBeam).add(dt.home.mul(is(HOUSE)));
        const foot = vec3(bearing.mul(p.away), float(SEA + p.lampY).sub(cameraPosition.y), -p.away);
        const far = cameraPosition.add(foot.add(out).mul(near));
        // The path on the water lies where the eye looks at the light, nearer by.
        const d = as<F>(dt.home.x);
        const gx = as<F>(cameraPosition.x.add(bearing.mul(d)).add(dt.home.y.mul(d.mul(0.021).add(1.6))));
        const gz = cameraPosition.z.sub(d);
        const water = vec3(gx, SEA + 0.12, gz);

        const mu = toward(az);
        const g = 0.3;
        const scatter = pow(float(1 + g * g).div(float(1 + g * g).sub(mu.mul(2 * g))), 1.5);
        const look = scatter.mul(float(1).sub(mu.mul(mu)).mul(0.87).add(0.13));
        const profile = exp(across.div(wide).mul(across.div(wide)).mul(-1.1));
        const along = exp(r.div(-p.reach * 0.46)).mul(smoothstep(p.reach, p.reach * 0.6, r)).mul(smoothstep(0, 16, r).mul(0.6).add(0.4));
        const share = mix(float(1), float(p.back), dt.extra.y);
        const beamLight = profile.mul(look).mul(along).mul(share).mul(dt.extra.z.mul(0.7).add(0.5)).mul(1.8);
        const lantern = here.mul(p.lantern[1]).mul(frameUniforms.flashLimit).add(p.lantern[0]);
        const twinkle = pow(sin(time.mul(dt.extra.w.mul(1.5).add(0.8)).add(dt.home.z.mul(60))).mul(0.5).add(0.5), 3);
        const w = shares(real(regionNode(line, gx, d))).map((v) => node(v));
        const path = twinkle.mul(here.mul(0.8).add(0.35)).mul(exp(d.div(-520))).mul(smoothstep(60, 110, d)).mul(p.water).mul(w[5]!);
        found = {
          color: as<V3>(
            lampColor
              .mul(beamLight.mul(inBeam).add(lantern.mul(is(LANTERN))).add(lantern.mul(is(HALO)).mul(0.05)).add(path.mul(onWater)))
              .add(warm.mul(is(HOUSE)).mul(0.6)),
          ),
          size: as<F>(mix(float(1), d.mul(1.7 / 1410), onWater)),
        };
        return as<V3>(mix(far, water, onWater));
      },
      light: (_dt, where) => {
        // The morning takes over from it.
        const day = mix(float(1), float(0.75), smoothstep(0.62, 1, u.hour));
        return as<V3>(found.color.mul(there).mul(day).mul(clearFront(where).mul(0.4).add(1)).mul(calm(where, 0, 0.25, 0.37)).mul(u.gain));
      },
      scale: () => as<F>(found.size.mul(step(1e-4, there))),
    });
    light.reactive.brightness.value = p.brightness;
    light.reactive.size.value = p.size;
    group.add(light.object);

    // ---- The headland: rows of dots along its slopes, half lost in the haze
    const noise = new Noise2(17);
    const land = Math.max(1, Math.round(scaledCount(p.headland, q.detail, Math.max(0.5, Math.min(1, q.particles)))));
    const homes = new Float32Array(land * 3);
    const spots = new Float32Array(land);
    const about = new Float32Array(land * 4);
    for (let i = 0; i < land; i++) {
      const x = 185 - 1650 * Math.pow(rnd(), 1.15);
      const top = headlandHeight(x, noise);
      // Rows run with the outline and draw together towards the ridge.
      const row = Math.min(1, (Math.floor(rnd() * 9) + 0.3 + rnd() * 0.6) / 9);
      homes.set([x, top * row, 0], i * 3);
      spots[i] = px * (3 + 2 * rnd());
      // How near the ridge, and how much of the light its slope gets.
      about.set([row, Math.min(1, Math.max(0, 0.5 + (headlandHeight(x + 18, noise) - top) / 26)), rnd(), 0], i * 4);
    }
    const shore = dotCloud({
      positions: homes,
      sizes: spots,
      extra: about,
      seed: 1301,
      blend: 'normal',
      haze: { color: '#000000', density: 1e-7 },
      renderOrder: -13,
      name: 'night-train:headland:particles',
      position: (dt) => {
        const foot = vec3(bearing.mul(p.away), float(SEA).sub(cameraPosition.y), -p.away);
        return as<V3>(cameraPosition.add(foot.add(dt.home).mul(near)));
      },
      light: (dt) => {
        const ridge = smoothstep(0.7, 1, dt.extra.x);
        const body = mix(u.color.shade.mul(0.3), u.color.snow.mul(0.42), dt.extra.y.mul(0.6).mul(dt.extra.z.mul(0.5).add(0.5)).add(ridge.mul(0.25)));
        // Miles of air lie in front of it, more towards the water.
        return as<V3>(mix(body, u.color.haze, mix(float(0.72), float(0.38), dt.extra.x)));
      },
      opacity: (dt, where) => as<F>(there.mul(smoothstep(0, 0.35, dt.extra.x).mul(0.45).add(0.5)).mul(calm(where, 0, 0.25, 0.37))),
    });
    group.add(shore.object);

    const sight = inSight(line, group, () => there.value > 0.002);
    const beacon = { bearing: bearing.value, away: p.away, drawn: DRAWN, lamp: p.lampY, there: 0 };
    line.beacon = beacon;
    let way = 0;
    let turn = 0;
    let share = 0;
    let looked = Infinity;
    return {
      object: group,
      reactive: { ...light.reactive },
      update(frame) {
        tick(line, frame);
        looked += frame.dt;
        if (looked > 0.25) {
          looked = 0;
          share = coastOpen(line.journey.from, line.frontsInView);
        }
        there.value += (share - there.value) * follow(frame.dt, 2.8);
        // Out of sight it waits at the place where it will be seen first.
        way = there.value < 0.004 ? 0 : way + line.journey.speed * frame.dt;
        bearing.value = bearingAt(way, p);
        turn = mod(turn + ((Math.PI * 2) / p.turn) * (q.reducedMotion ? 0.35 : 1) * frame.dt, Math.PI * 2);
        turned.value = turn;
        beacon.bearing = bearing.value;
        beacon.there = there.value;
        sight.look();
      },
      setPresence(v) {
        light.setPresence(v);
        shore.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        if (line.beacon === beacon) line.beacon = null;
        light.dispose();
        shore.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};

/** How far the sea has opened to the left (0..1): what is left of the last hills then hides the light by standing in front of it. */
export function coastOpen(from: number, fronts: readonly number[]): number {
  const d = 210;
  return Math.min(1, (shares(regionAt(num(-0.55 * d), num(d), from, fronts)) as Num[])[REGION_COUNT - 1]!.value);
}
