import { Group, Quaternion, Vector3, type AnimationClip, type Object3D } from 'three/webgpu';
import { floatUniform, seeded, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir } from './air';
import { heldOn, aimed, type Way } from './flight';
import { carried, flipsOf } from './flips';
import { Flock, aroundOf, type Look } from './flock';
import { DRINKS, FISHES, MEADOWS, batWay, beats, butterflyAt, drinkingWay, kingfisherAt, quetzalWay } from './ways';

const schema = z.object({
  brightness: z.number().min(0).default(1),
  /** Blue butterflies that are about by day, on a good graphics card. */
  butterflies: z.number().int().min(0).max(MEADOWS.length).default(5),
  /** Bats that come out of the gate for a QUAD at night. */
  bats: z.number().int().min(0).max(18).default(15),
  /** How long they are (metres): the quetzal without its tail, the wings of bat and butterfly from tip to tip, the kingfisher. */
  size: z.object({ quetzal: z.number().positive().default(0.7), bat: z.number().positive().default(0.6), butterfly: z.number().positive().default(0.21), kingfisher: z.number().positive().default(0.5) }).prefault({}),
});
type Params = z.infer<typeof schema>;

const CREATURES = '/content/shared/creatures/';
/** The models: which way each looks in its own file (degrees), the point it is held at, how long that length of it is there, and how many moments its clip is cut into. */
const KINDS = {
  quetzal: { file: 'quetzal.glb', yaw: 0, middle: [1.07, 0.9, 0], long: 6.6, moments: 24 },
  bat: { file: 'small-bat.glb', yaw: -90, middle: [-0.05, 0.02, 0], long: 3.25, moments: 16 },
  butterfly: { file: 'blue-morpho.glb', yaw: -90, middle: [0.03, 0, 0], long: 0.59, moments: 20 },
  kingfisher: { file: 'belted-kingfisher.glb', yaw: 0, middle: [0, 0.18, 0.1], long: 2.76, moments: 60 },
} as const;
type Kind = keyof typeof KINDS;
/** How each of them takes the light. `dots`: to a metre, for who wants animals in dots; the small ones stay whole. */
const LOOKS: Record<Kind, Look> = {
  quetzal: { tint: [2.2, 1.85, 1.35], thin: 0.3, sheen: [0.0, 0.42, 0.2], body: 0.11 },
  bat: { tint: [0.95, 0.9, 0.9], thin: 0.5, body: 0.06 },
  butterfly: { tint: [0.9, 1, 1.12], thin: 0.45, sheen: [0.02, 0.26, 0.7], body: 0.02 },
  kingfisher: { tint: [0.95, 1.08, 1.3], thin: 0.2, body: 0.065 },
};

/** Somebody on its way: who flies, since when, on which way. */
interface Flight {
  readonly way: Way;
  readonly begins: number;
  /** Which of its flock it is, and chance of its own. */
  readonly who: number;
  readonly lot: number;
}

const [at, along, down] = [new Vector3(), new Vector3(), new Vector3()];
const turn = new Quaternion();
/** Comes and goes softly at the two ends of a way. */
const seenOn = (way: Way, t: number): number => Math.min(1, Math.max(0, (t - way.begins) / 0.12), Math.max(0, (way.ends - t) / 0.2));

/** Everything that flies: butterflies and a fishing kingfisher by day, bats at night, and quetzals or a stream of bats out of the gate for a QUAD. */
export const fliersLayer: ComponentFactory<Params> = {
  type: 'kingdomFliers',
  version: 1,
  description: 'Blue morphos wander over the banks by day; a kingfisher dives into the pool, at night a bat skims it and drinks; for a QUAD a pair of quetzals flies out of the gate and past the painted temple, or, at night, a stream of bats.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const turnedBy = { brightness: floatUniform(p.brightness), presence: floatUniform(1) };
    const shown = { brightness: f(turnedBy.brightness), presence: f(turnedBy.presence) };
    const group = new Group();
    group.name = 'fliers';
    const small = ctx.quality.detail === 'low';
    const calm = ctx.quality.reducedMotion;
    const count = { quetzal: 4, bat: Math.max(2, Math.round(p.bats * (small ? 0.6 : 1)) + 1), butterfly: Math.max(1, Math.min(p.butterflies, small ? 3 : MEADOWS.length)), kingfisher: 1 } satisfies Record<Kind, number>;
    const names = Object.keys(KINDS) as Kind[];
    const [around, ...files] = await Promise.all([aroundOf(ctx, air), ...names.map((name) => ctx.assets.loadGLTF(CREATURES + KINDS[name].file))]);
    const flocks = Object.fromEntries(
      names.map((name, k) => {
        const [kind, file] = [KINDS[name], files[k]!];
        const clip = (file.animations as AnimationClip[])[0];
        if (!clip) throw new Error(`${kind.file} has no clip`);
        const flips = flipsOf(file.scene as unknown as Object3D, clip, { moments: kind.moments, many: count[name], to: carried(kind.yaw, p.size[name] / kind.long, kind.middle) });
        const flock = new Flock(air, around, flips, count[name], LOOKS[name], shown, !small);
        group.add(flock.group);
        return [name, flock];
      }),
    ) as Record<Kind, Flock>;

    let seconds = 0;
    const rand = seeded(20121221);
    const flights: Record<'quetzal' | 'bat', Flight[]> = { quetzal: [], bat: [] };
    /** Since when the kingfisher fishes and the bat drinks; and whether each has touched the water. */
    let [fishes, drinks] = [-1e3, -1e3];
    let [plunged, risen, sipped] = [true, true, true];
    const drinking = drinkingWay();
    const day = (): boolean => air.u.hour.value > 0.4;
    const open = (): number => Math.min(1, ctx.uniforms.worldEvents.value);

    /** The place in a flock that nobody has. */
    const free = (name: 'quetzal' | 'bat', from: number): number => {
      for (let who = from; who < count[name]; who++) if (!flights[name].some((one) => one.who === who)) return who;
      return -1;
    };
    const send = (name: 'quetzal' | 'bat', many: number): void => {
      for (let k = 0; k < many; k++) {
        // The first bat is the one that drinks.
        const who = free(name, name === 'bat' ? 1 : 0);
        if (who < 0) return;
        flights[name].push({ way: name === 'quetzal' ? quetzalWay(k) : batWay([rand(), rand(), rand(), (k + 0.5 * rand()) / many]), begins: seconds, who, lot: rand() });
      }
    };
    /** By day the kingfisher, at night the bat; never twice at once. */
    const toTheWater = (): void => {
      if (day()) {
        if (seconds - fishes < FISHES.ends + 1) return;
        [fishes, plunged, risen] = [seconds, false, false];
      } else {
        if (seconds - drinks < drinking.ends + 1) return;
        [drinks, sipped] = [seconds, false];
      }
    };
    /** The one that is most worth a look, for the jaguar. */
    const watch = (strong: number): void => {
      if (strong <= air.watched.strong) return;
      air.watched.strong = strong;
      air.watched.at.copy(at);
    };

    const onWays = (name: 'quetzal' | 'bat'): void => {
      const flock = flocks[name];
      for (let i = flights[name].length - 1; i >= 0; i--) {
        const { way, begins, who, lot } = flights[name][i]!;
        const t = seconds - begins;
        if (t >= way.ends) {
          flights[name].splice(i, 1);
          flock.hide(who);
          continue;
        }
        if (t < way.begins) continue;
        const { lean } = heldOn((s, out) => way.at(s, out), t, name === 'bat' ? 1.2 : 0.9, along);
        way.at(t, at);
        const bird = name === 'quetzal';
        const wings = bird ? beats(t + lot * 2, { many: 5, each: 2.7, glide: 0.42, held: 0.84 }) : (t + lot) * 6.4;
        // A bat never flies straight on; every beat of its wings lifts a body.
        if (!bird) at.set(at.x + 0.16 * Math.sin(t * 7.1 + lot * 40), at.y + 0.13 * Math.sin(t * 8.7 + lot * 70), at.z);
        else at.y += 0.05 * Math.sin(2 * Math.PI * wings);
        flock.put(who, at, aimed(along, lean, bird ? 0.12 : 0.3, turn), wings, bird ? 1 : 0.85 + 0.3 * lot, seenOn(way, t));
        watch(bird ? 0.9 - 0.1 * who : 0.5);
      }
    };
    const kingfisher = (): void => {
      const flock = flocks.kingfisher;
      const t = seconds - fishes;
      if (t >= FISHES.ends || (t > FISHES.in + 0.06 && t < FISHES.out)) flock.hide(0);
      if (t >= FISHES.ends) return;
      const { speed, lean } = heldOn(kingfisherAt, t, 0.8, along);
      kingfisherAt(t, at);
      /** 1 while it stands in the air, 1 while it falls. */
      const stands = Math.min(1, Math.max(0, (t - FISHES.stands + 0.35) / 0.35)) * Math.min(1, Math.max(0, (FISHES.falls - t) / 0.16));
      const falls = t > FISHES.falls - 0.05 && t < FISHES.out ? Math.min(1, (t - FISHES.falls + 0.05) / 0.17) : 0;
      if (falls > 0) along.set(-0.16, -1, 0.02);
      else if (stands > 0 || speed < 1.5) {
        // Its beak stays on the water while its body stands up.
        along.lerp(down.set(-0.75, -0.12, -0.5).normalize(), Math.max(stands, 0.35)).normalize();
      }
      if (t < FISHES.in + 0.06 || t >= FISHES.out) {
        const wings = t * (2 + 1.9 * stands) * 0.4 + 0.1;
        flock.put(0, at, aimed(along, lean * (1 - stands), 0.1 + 0.75 * stands * (1 - falls), turn), wings, 1, Math.min(1, t / 0.1, (FISHES.ends - t) / 0.2), falls);
      }
      if (!plunged && t >= FISHES.in - 0.02) {
        plunged = true;
        air.splash(FISHES.x - 0.3, FISHES.z, 1);
      }
      if (!risen && t >= FISHES.out + 0.03) {
        risen = true;
        air.splash(FISHES.x - 0.36, FISHES.z, 0.55);
      }
      if (t < FISHES.in || t > FISHES.out) watch(1);
    };
    const drinker = (): void => {
      const t = seconds - drinks;
      if (t >= drinking.ends) {
        flocks.bat.hide(0);
        return;
      }
      const { lean } = heldOn((s, out) => drinking.at(s, out), t, 1, along);
      drinking.at(t, at);
      at.y += 0.05 * Math.sin(t * 8.7) * Math.min(1, Math.abs(t - DRINKS.at));
      // It holds its wings up for the moment at which it touches the water.
      const near = Math.max(0, 1 - Math.abs(t - DRINKS.at) / 0.12);
      flocks.bat.put(0, at, aimed(along, lean, 0.22, turn), near > 0 ? 0.06 : t * 6.1, 1.1, Math.min(1, t / 0.1, (drinking.ends - t) / 0.2));
      if (!sipped && t >= DRINKS.at) {
        sipped = true;
        air.splash(DRINKS.x, DRINKS.z, 0.28);
      }
      watch(0.8);
    };
    const butterflies = (): void => {
      const flock = flocks.butterfly;
      // They are about while it is warm.
      const about = Math.min(1, Math.max(0, (air.u.hour.value - 0.5) / 0.08));
      const slow = calm ? 0.5 : 1;
      for (let k = 0; k < count.butterfly; k++) {
        if (p.butterflies < 1 || about <= 0) {
          flock.hide(k);
          continue;
        }
        const t = (seconds + k * 31.7) * slow;
        const { lean } = heldOn((s, out) => butterflyAt(k, s, out), t, 0.6, along);
        butterflyAt(k, t, at);
        // Beats close together, and between them it glides on wings that stand a little up.
        const wings = beats(t + k * 0.7, { many: 4 + (k % 3), each: 5.2, glide: 0.35 + 0.12 * (k % 4), held: 0.19 });
        at.y += 0.03 * Math.cos(2 * Math.PI * wings);
        along.y *= 0.4;
        flock.put(k, at, aimed(along, lean, 0.28, turn), wings, 1, about);
        if (k === 0) watch(0.2);
      }
    };

    return {
      object: group,
      reactive: { brightness: turnedBy.brightness },
      update(frame) {
        seconds += Math.min(0.1, Math.max(0, frame.dt));
        air.watched.strong = 0;
        butterflies();
        onWays('quetzal');
        onWays('bat');
        kingfisher();
        drinker();
        const visible = turnedBy.presence.value > 1e-3;
        for (const name of names) flocks[name].show(visible);
      },
      onGameEvent(event) {
        if (event.kind !== 'clear' || open() < 0.02 || calm) return;
        const whole = event.lines >= 4 || event.perfectClear;
        if (!whole && event.lines < 3) return;
        if (day()) send('quetzal', whole ? 2 : 1);
        else send('bat', whole ? Math.round((count.bat - 1) * open()) : 4);
      },
      onCall(call) {
        if (call.action !== 'pass' || open() < 0.02 || calm) return;
        const who = String(call.params.who ?? 'water');
        if (who === 'gate') send(day() ? 'quetzal' : 'bat', day() ? 2 : 6);
        else toTheWater();
      },
      setPresence(v) {
        turnedBy.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const name of names) {
          flocks[name].dispose();
          ctx.assets.release(CREATURES + KINDS[name].file);
        }
        releaseAir(ctx, air);
      },
    };
  },
};
