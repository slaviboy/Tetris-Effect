import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Group, Mesh, Object3D, Scene, Sprite, type Vector4 } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo, type StageGameEvent } from '@prismfall/sdk';
import { BREAK_UP } from './breakup';
import { comet } from './comet';
import { ferns } from './ferns';
import { fragments } from './fragments';
import { herds, placesOf } from './herds';
import { land } from './land';
import { mist } from './mist';
import { plume } from './plume';
import { GROUND_WAVE, MAX_WALKERS, WAVE_OVER, giants, type Giants } from './shared';
import { sky } from './sky';
import { spores } from './spores';
import { CALM_CONE, DEG, azimuthOf, distanceOf } from './valley';
import living from './living.json';
import stage from './stage.json';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([land, sky, plume, comet, fragments, herds, ferns, mist, spores] as unknown as ComponentFactory[]).map((c) => [c.type, c]));

interface Heard {
  readonly x: number;
  readonly z: number;
  readonly gain: number;
  readonly at: number;
}
interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly g: Giants;
  readonly steps: Heard[];
  readonly shakes: { readonly strength: number; readonly at: number }[];
  readonly thunder: { readonly distance: number; readonly energy: number; readonly at: number }[];
  now(): number;
  run(seconds: number, game?: Record<string, number>, each?: (time: number) => void): void;
  all(event: StageGameEvent): void;
  dispose(): void;
}
interface Options {
  readonly quality?: Partial<QualityInfo>;
  /** Only these layers. */
  readonly only?: readonly string[];
  /** Changes to a layer's parameters. */
  readonly params?: Readonly<Record<string, Record<string, unknown>>>;
  readonly others?: Readonly<Record<string, Object3D>>;
}

async function build(o: Options = {}): Promise<Built> {
  let height: ((x: number, z: number) => number) | null = null;
  let water: number | null = null;
  let time = 50;
  const steps: Heard[] = [];
  const shakes: Built['shakes'] = [];
  const thunder: Built['thunder'] = [];
  const ctx = {
    stageId: 'valley-of-giants',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...o.quality },
    uniforms: frameUniforms,
    ground: { height: (x: number, z: number) => height?.(x, z) ?? -14, provide: (fn: typeof height) => (height = fn), surface: () => -14, setWaterLevel: (y: number | null) => (water = y) },
    sounds: {
      emit: (_: string, x: number, __: number, z: number, gain = 1) => steps.push({ x, z, gain, at: time }),
      storm: (s: { distance: number; energy: number }) => thunder.push({ ...s, at: time }),
    },
    shakeWorld: (strength: number) => shakes.push({ strength, at: time }),
    layer: (id: string) => o.others?.[id] ?? null,
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of stage.environment.layers) {
    const c = FACTORIES.get(l.type);
    if (c && (!o.only || o.only.includes(l.id))) layers.set(l.id, await c.create(ctx, c.schema.parse({ ...l.params, ...o.params?.[l.id] })));
  }
  frameUniforms.time.value = time;
  return {
    layers,
    g: giants(ctx),
    steps,
    shakes,
    thunder,
    now: () => time,
    run(seconds, game = {}, each) {
      for (let i = 0; i < Math.round(seconds * 30); i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = { time, dt: 1 / 30, presence: 1, game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0, ...game } } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
        each?.(time);
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    dispose() {
      for (const l of layers.values()) l.dispose();
      expect(height).toBeNull();
      expect(water).toBeNull();
    },
  };
}

const drawn = (b: Built): (Mesh | Sprite)[] => {
  const out: (Mesh | Sprite)[] = [];
  const visit = (o: Object3D): void => {
    if (!o.visible) return;
    if (o instanceof Mesh || o instanceof Sprite) out.push(o);
    o.children.forEach(visit);
  };
  for (const l of b.layers.values()) visit(l.object);
  return out;
};
const counts = (b: Built): Record<string, number> => Object.fromEntries(drawn(b).flatMap((o) => (o instanceof Sprite ? [[o.name, o.count]] : [])));
const dots = (b: Built): number => Object.values(counts(b)).reduce((sum, n) => sum + n, 0);

const QUAD: StageGameEvent = { kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false };
const newest = (slots: readonly Vector4[]): Vector4 => slots.reduce((a, b) => (b.z > a.z ? b : a));
const glow = (b: Built): number => b.g.glowValues.reduce((sum, v) => sum + v.y, 0);
/** The most sounds within one second. */
const busiest = (heard: readonly Heard[]): number => {
  let most = 0;
  for (let i = 0, j = 0; i < heard.length; i++) {
    while ((heard[i] as Heard).at - (heard[j] as Heard).at >= 1) j++;
    most = Math.max(most, i - j + 1);
  }
  return most;
};

afterEach(() => {
  frameUniforms.worldEvents.value = 1;
});

describe('Valley of Giants, built', () => {
  let high: Built;
  beforeAll(async () => {
    high = await build();
  });
  afterAll(() => high.dispose());

  it('has its layers in the order they need: the land first, the herds before what moves for them', () => {
    const order = stage.environment.layers.map((l) => l.id);
    expect(order[0]).toBe('land');
    expect([...high.layers.keys()]).toEqual(['land', 'sky', 'plume', 'comet', 'fragments', 'herds', 'ferns', 'mist', 'spores']);
    for (const [before, after] of [['herds', 'ferns'], ['herds', 'mist'], ['ferns', 'spores']] as const) expect(order.indexOf(before)).toBeLessThan(order.indexOf(after));
  });

  it('keeps to its share of the machine at High', () => {
    expect(drawn(high).length).toBeLessThanOrEqual(12);
    const all = dots(high);
    expect(all, JSON.stringify(counts(high))).toBeLessThanOrEqual(160_000);
    expect(all).toBeGreaterThan(120_000);
    // At most four buffers of four numbers for a dot, and the two meshes.
    let bytes = 0;
    for (const o of drawn(high)) {
      if (o instanceof Sprite) bytes += o.count * 64;
      else bytes += Object.values(o.geometry.attributes).reduce((sum, a) => sum + a.array.byteLength, o.geometry.index?.array.byteLength ?? 0);
    }
    expect(bytes).toBeLessThan(30e6);
  });

  it('draws the sky before the land, and the board after both', () => {
    const order = (name: string): number => drawn(high).find((o) => o.name.startsWith(name))!.renderOrder;
    expect(order('valley:sky')).toBeLessThan(order('stars'));
    expect(order('stars')).toBeLessThan(order('dust'));
    expect(order('ions')).toBeLessThan(order('valley:land'));
    expect(order('valley:land')).toBeLessThan(order('valley:river'));
    expect(order('valley:river')).toBeLessThan(order('ferns'));
  });

  it('answers a landing with one heavy step near the player, on its side', () => {
    const p = herds.schema.parse(stage.environment.layers.find((l) => l.id === 'herds')?.params);
    high.run(1);
    for (const [column, side] of [[1, -1], [9.5, 1]] as const) {
      const [shakes, heard] = [high.shakes.length, high.steps.length];
      high.all({ kind: 'lock', column });
      const step = newest(high.g.stepValues);
      expect(step.z).toBe(high.now());
      const bearing = azimuthOf(step.x, step.y) * side;
      expect(bearing).toBeGreaterThanOrEqual(p.step.azimuth[0] - 1e-6);
      expect(bearing).toBeLessThanOrEqual(p.step.azimuth[1] + 1e-6);
      expect(distanceOf(step.x, step.y)).toBeGreaterThanOrEqual(p.step.distance[0] - 1e-6);
      expect(distanceOf(step.x, step.y)).toBeLessThanOrEqual(p.step.distance[1] + 1e-6);
      expect(high.steps.length).toBe(heard + 1);
      // By a hair.
      expect(high.shakes.length).toBe(shakes + 1);
      expect(high.shakes.at(-1)!.strength).toBeGreaterThan(0);
      expect(high.shakes.at(-1)!.strength).toBeLessThan(0.2);
      // The next piece within a blink gets none.
      high.run(0.1);
      const before = high.now();
      high.all({ kind: 'lock', column: 5 });
      expect(newest(high.g.stepValues).z).toBeLessThan(before);
      high.run(1.5);
    }
  });

  it('answers a QUAD in its order: the pieces, the light on the horizon, the wave through the ground', () => {
    high.run(1);
    const from = high.now();
    expect(glow(high)).toBe(0);
    high.all(QUAD);
    const wave = (high.g.u.wave.value as Vector4).clone();
    let lit = Number.NaN;
    let last = 0;
    let most = 0;
    let steepest = 0;
    high.run(22, {}, (time) => {
      const light = glow(high);
      if (light > 0 && Number.isNaN(lit)) lit = time;
      steepest = Math.max(steepest, Math.abs(light - last));
      most = Math.max(most, light);
      last = light;
    });
    // Nothing glows before the first piece can be down.
    expect(lit - from).toBeGreaterThan(BREAK_UP.first + BREAK_UP.fall[0]);
    expect(wave.x).toBeGreaterThan(lit - 0.05);
    expect(wave.x - from).toBeGreaterThan(3);
    expect(wave.y).toBeGreaterThan(0.5);
    expect(wave.z).toBeCloseTo(BREAK_UP.waveTravel, 6);
    expect(GROUND_WAVE.from).toBeGreaterThan(GROUND_WAVE.to);
    // A swell, never a flash; and then it is night again.
    expect(most).toBeGreaterThan(0.2);
    expect(steepest / most).toBeLessThan(0.06);
    expect(last).toBe(0);
    // A far rumble with it, and a tremble as it arrives.
    expect(high.thunder.length).toBe(1);
    expect(high.thunder[0]!.at).toBeGreaterThanOrEqual(wave.x - 0.05);
    expect(high.shakes.at(-1)!.at).toBeGreaterThan(wave.x + wave.z * 0.7);
    expect(high.shakes.at(-1)!.strength).toBeLessThan(0.25);
  });

  it('holds its breath meanwhile: nobody walks while the pieces fall, and then they go on', () => {
    // By day, when all the herds have come: somebody is always walking then.
    const day = { progress: 0.6, daylight: 0.6 };
    high.run(15, day);
    const count = (seconds: number): number => {
      const heard = high.steps.length;
      high.run(seconds, day);
      return high.steps.length - heard;
    };
    expect(count(4)).toBeGreaterThan(5);
    high.all(QUAD);
    high.run(3.5, day);
    expect(count(3.5)).toBe(0);
    high.run(4, day);
    expect(count(20)).toBeGreaterThan(20);
  });

  it('sends no pieces and no tremble when world events are switched off', () => {
    frameUniforms.worldEvents.value = 0;
    const wave = (high.g.u.wave.value as Vector4).clone();
    const shakes = high.shakes.length;
    high.all(QUAD);
    high.all({ kind: 'lock', column: 2 });
    high.run(6, {}, () => expect(glow(high)).toBe(0));
    expect((high.g.u.wave.value as Vector4).equals(wave)).toBe(true);
    expect(high.shakes.length).toBe(shakes);
  });

  it('has giants on the plain: on dry ground, beside the board', () => {
    let near = 90;
    high.run(30, { progress: 0.6, daylight: 0.6 }, () => {
      for (let i = 0; i < MAX_WALKERS - 1; i++) {
        const b = high.g.bodyValues[i]!;
        const w = high.g.walkerValues[i]!;
        if (b.y < 0.05) continue;
        expect(high.g.valley.shore(w.x, w.y)).toBeGreaterThan(0);
        near = Math.min(near, Math.abs(azimuthOf(w.x, w.y)));
      }
    });
    expect(near).toBeGreaterThan(CALM_CONE);
    // The mist stirs around them, and does not open as wide as their bodies: they are to be seen, not guessed.
    expect(high.g.bodyValues.slice(0, MAX_WALKERS - 1).filter((b) => b.y > 0.3 && b.y < 0.5).length).toBeGreaterThan(8);
    expect(Math.max(...high.steps.map((s) => s.gain))).toBeLessThanOrEqual(1);
  });

  it('answers a perfect clear as it does a QUAD, and three lines with a shooting star only', () => {
    high.run(30);
    const wave = high.g.u.wave.value as Vector4;
    const before = wave.clone();
    high.all({ ...QUAD, lines: 3 } as StageGameEvent);
    high.run(3);
    expect(wave.equals(before)).toBe(true);
    high.all({ ...QUAD, lines: 1, perfectClear: true } as StageGameEvent);
    expect(wave.x).toBeGreaterThan(high.now());
    let most = 0;
    high.run(20, {}, () => (most = Math.max(most, glow(high))));
    expect(most).toBeGreaterThan(0.2);
  });

  it('lets one QUAD after another run its course: no wave is cut off, no light jumps along the horizon', () => {
    high.run(12);
    const wave = high.g.u.wave.value as Vector4;
    const started: number[] = [];
    let last = wave.clone();
    const lights = high.g.glowValues.map((v) => v.clone());
    let leaps = 0;
    const watch = (time: number): void => {
      if (!wave.equals(last)) {
        // The one before is over, or had not left yet.
        expect(time > last.x + WAVE_OVER * last.z - 0.05 || last.x > time).toBe(true);
        started.push(wave.x);
        last = wave.clone();
      }
      high.g.glowValues.forEach((v, i) => {
        const was = lights[i] as Vector4;
        if (was.y > 0.02 && v.y > 0.02) leaps = Math.max(leaps, Math.abs(v.x - was.x) / DEG);
        was.copy(v);
      });
    };
    high.all(QUAD);
    watch(high.now());
    // The second one comes while the first one's wave is rolling in.
    high.run(6.5, {}, watch);
    expect(high.now()).toBeGreaterThan(wave.x);
    high.all(QUAD);
    watch(high.now());
    high.run(30, {}, watch);
    expect(started.length).toBe(2);
    expect((started[1] as number) - (started[0] as number)).toBeGreaterThan(BREAK_UP.waveTravel * WAVE_OVER * 0.99);
    // Degrees from one frame to the next.
    expect(leaps).toBeLessThan(1);
  });
});

describe('what is heard', () => {
  const calm = { progress: 0.6, daylight: 0.6 };

  it('is one giant at a time, although a dozen are walking', async () => {
    const all = await build({ quality: { detail: 'low' }, only: ['land', 'herds'], params: { herds: { voices: MAX_WALKERS } } });
    const one = await build({ quality: { detail: 'low' }, only: ['land', 'herds'] });
    all.run(35, calm);
    one.run(35, calm);
    // Four feet each, one herd louder than another: far more than anybody could follow.
    expect(all.steps.length).toBeGreaterThan(400);
    expect(one.steps.length).toBeGreaterThan(50);
    expect(one.steps.length).toBeLessThan(120);
    // The nearest one: steps in a row come from the same place, a stride or two apart.
    let far = 0;
    for (let i = 1; i < one.steps.length; i++) {
      const [a, b] = [one.steps[i - 1] as Heard, one.steps[i] as Heard];
      if (Math.hypot(a.x - b.x, a.z - b.z) > 20) far++;
    }
    expect(far).toBeLessThan(6);
    all.dispose();
    one.dispose();
  });

  it('leaves room for the landings, even while the hunter comes past', async () => {
    const [layer, hunter] = [new Group(), new Object3D()];
    layer.add(hunter);
    hunter.visible = false;
    const b = await build({ quality: { detail: 'low' }, only: ['land', 'herds'], others: { hunter: layer } });
    b.run(4, calm);
    let next = b.now();
    let landings = 0;
    let answered = 0;
    const from = b.now();
    b.run(60, calm, (time) => {
      hunter.visible = time - from < 25;
      hunter.position.set(-95 + 5 * (time - from), -12, -90 + 7.5 * (time - from));
      if (time < next) return;
      next = time + 0.9;
      const before = b.steps.length;
      b.all({ kind: 'lock', column: landings++ % 10 });
      answered += b.steps.length - before;
    });
    expect(landings).toBeGreaterThan(60);
    expect(answered).toBe(landings);
    // The game plays at most six steps a second.
    expect(busiest(b.steps)).toBeLessThanOrEqual(6);
    b.dispose();
  });
});

describe('what the manifest asks for', () => {
  it('is there: every parameter that the music, the run and the track’s sections move', async () => {
    const b = await build({ quality: { detail: 'low' } });
    // The two layers of the game's own that this world uses. Its models are the game's as well: worlds.test.ts builds those.
    const lent: Record<string, readonly string[]> = { fireflies: ['activity', 'brightness'], pollen: ['brightness', 'speed'] };
    const models = new Set<string>(stage.environment.layers.filter((l) => l.type === 'model').map((l) => l.id));
    const has = (layer: string, target: string): void => expect(lent[layer] ?? Object.keys(b.layers.get(layer)?.reactive ?? {}), `${layer}.${target}`).toContain(target);
    for (const r of [...living.music, ...stage.reactivity.bindings, ...stage.sectionStates.states]) has(r.layer, r.target);
    // A pulse of a parameter and a wave are the game's own; everything else the layer must know.
    const calls: readonly { readonly layer: string; readonly action: string; readonly params?: Readonly<Record<string, unknown>> }[] = [...living.events, ...stage.events];
    for (const e of calls) {
      if (models.has(e.layer)) continue;
      if (e.action === 'pulse') has(e.layer, e.params?.target as string);
      else if (e.action !== 'wave') expect(b.layers.get(e.layer)?.onCall, `${e.layer} ${e.action}`).toBeTypeOf('function');
    }
    b.dispose();
  });

  it('never beats: only the dew of the giants’ steps knows an accent', () => {
    const beats = living.music.filter((r) => ['beat', 'accent', 'downbeat', 'kick'].includes(r.drive));
    expect(beats.map((r) => `${r.layer}.${r.target}`)).toEqual(['herds.dew']);
  });

  it('has its pieces come from where the comet stands', () => {
    const params = (type: string): Record<string, unknown> => stage.environment.layers.find((l) => l.type === type)!.params as Record<string, unknown>;
    const place = comet.schema.parse(params('giantsComet'));
    expect(fragments.schema.parse(params('giantsFragments')).comet).toEqual({ azimuth: place.azimuth, elevation: place.elevation, tilt: place.tilt });
  });
});

describe('at other settings', () => {
  it('has far fewer dots at Low and not half as many again at Ultra', async () => {
    const low = await build({ quality: { detail: 'low' } });
    expect(dots(low), JSON.stringify(counts(low))).toBeLessThan(75_000);
    expect(dots(low)).toBeGreaterThan(30_000);
    low.run(0.5);
    low.dispose();
    const ultra = await build({ quality: { detail: 'ultra' } });
    expect(dots(ultra), JSON.stringify(counts(ultra))).toBeLessThan(160_000 * 1.4);
    expect(drawn(ultra).length).toBeLessThanOrEqual(12);
    ultra.dispose();
  });

  it('takes its time with reduced motion', async () => {
    const calm = await build({ quality: { detail: 'low', reducedMotion: true }, only: ['land', 'sky', 'fragments'] });
    calm.run(1);
    calm.all(QUAD);
    expect((calm.g.u.wave.value as Vector4).z).toBeCloseTo(BREAK_UP.waveTravel * 1.35, 6);
    calm.dispose();
  });

  it('works without a sun, a river of its own or any herd', async () => {
    const bare = await build({ quality: { detail: 'low' }, only: ['land', 'herds', 'ferns', 'mist', 'spores'], params: { herds: { herds: [] } } });
    bare.run(2);
    bare.all({ kind: 'lock' });
    bare.all(QUAD);
    bare.run(1);
    expect(bare.steps.length).toBe(1);
    bare.dispose();
  });
});

describe('the models and the ground', () => {
  it('until a herd’s model is there, it walks on its own all the same', async () => {
    const some = await build({ quality: { detail: 'low' }, only: ['land', 'herds'] });
    some.run(1);
    expect(some.g.bodyValues[0]!.y).toBeCloseTo(0.35, 2);
    const heard = some.steps.length;
    // Longer than they ever stand still.
    some.run(40);
    expect(some.steps.length).toBeGreaterThan(heard + 20);
    some.dispose();
  });

  it('every print and every breath has a place of its own', () => {
    for (const animals of [0, 3, MAX_WALKERS - 1]) {
      const places = placesOf(animals);
      const prints = [...Array.from({ length: animals }, (_, w) => [0, 1, 2, 3].map((foot) => places.foot(w, foot))).flat(), ...[0, 1, 2, 3, 4].map((k) => places.answer(k)), ...[0, 1, 2, 3].map((foot) => places.passer(foot))];
      const breaths = Array.from({ length: animals + 1 }, (_, who) => [places.breath(who, 0), places.breath(who, 1)]).flat();
      // The hunter's dew once went where the breaths hang.
      for (const at of prints) expect(at).toBeLessThan(places.firstBreath);
      for (const at of breaths) expect(at).toBeGreaterThanOrEqual(places.firstBreath);
      expect([...prints, ...breaths].sort((a, b) => a - b)).toEqual(Array.from({ length: places.count }, (_, i) => i));
      // The sixth landing takes the first one's place again, and the third breath too.
      expect(places.answer(5)).toBe(places.answer(0));
      expect(places.breath(animals, 2)).toBe(places.breath(animals, 0));
    }
  });

  it('a herd whose layer is there is followed wherever its animals go', async () => {
    const titans = new Group();
    titans.add(new Object3D(), new Object3D(), new Object3D());
    const b = await build({ quality: { detail: 'low' }, only: ['land', 'herds'], params: { herds: { voices: MAX_WALKERS } }, others: { titans } });
    let t = 0;
    const walk = (): void => {
      t += 1 / 30;
      titans.children.forEach((o, i) => o.position.set(90 + 12 * i, -12, -160 - 2.7 * t));
    };
    b.run(1, {}, walk);
    const heard = b.steps.length;
    b.run(10, {}, walk);
    for (const [i, o] of titans.children.entries()) {
      expect(b.g.walkerValues[i]!.x).toBeCloseTo(o.position.x, 3);
      expect(Math.abs(b.g.walkerValues[i]!.y - o.position.z)).toBeLessThan(0.2);
      // Along the way they go.
      expect(b.g.walkerValues[i]!.w).toBeLessThan(-6);
    }
    // Four feet, a stride of six units (the calf's is shorter) at 2.7 a second.
    expect(b.steps.length - heard).toBeGreaterThan(48);
    expect(b.steps.length - heard).toBeLessThan(76);
    // They stop: so do the feet.
    b.run(0.2);
    const still = b.steps.length;
    b.run(6);
    expect(b.steps.length).toBe(still);
    b.dispose();
  });

  it('its own feet tell where it treads, and its own mouth where it breathes', async () => {
    const horned = new Group();
    const animal = new Object3D();
    const names = ['lh', 'lf', 'rh', 'rf'];
    animal.add(...names.map((name) => Object.assign(new Object3D(), { name })), Object.assign(new Object3D(), { name: 'mouth' }));
    horned.add(animal);
    const mine = stage.environment.layers.find((l) => l.id === 'herds')!.params as { herds: { id: string; animals: object[]; breath: object }[] };
    const herd = mine.herds.find((h) => h.id === 'horned')!;
    const one = { ...herd, from: [0, 0], animals: [herd.animals[0]], feet: names, breath: { ...herd.breath, every: 1, from: 'mouth' } };
    const b = await build({ quality: { detail: 'low' }, only: ['land', 'herds'], params: { herds: { herds: [one], voices: MAX_WALKERS } }, others: { horned } });
    const [lh, lf, rh, rf, mouth] = animal.children as [Object3D, Object3D, Object3D, Object3D, Object3D];
    mouth.position.set(0.4, 3.3, 6);
    // It goes along +z at 3 units a second. Each foot takes its turn: a second in the air of every four.
    let t = 0;
    const prints: { x: number; z: number; at: number }[] = [];
    const start = b.now();
    const walk = (): void => {
      t += 1 / 30;
      animal.position.set(-60, -12, -80 + 3 * t);
      [lh, lf, rh, rf].forEach((foot, i) => {
        const turn = t - i;
        const n = Math.floor(turn / 4);
        const u = turn - n * 4;
        const at = (m: number): number => -80 + 12 * m + 3 * i;
        const s = Math.max(0, u - 3);
        const x = i < 2 ? 1.3 : -1.3;
        foot.position.set(x, 0, at(n) + 12 * s * s * (3 - 2 * s) - animal.position.z);
        if (u < 1 / 30) prints.push({ x: -60 + x, z: at(n), at: start + t });
      });
    };
    b.run(16, {}, walk);
    const same = (s: Heard, q: (typeof prints)[number]): boolean => Math.abs(s.at - q.at) < 0.25 && Math.hypot(q.x - s.x, q.z - s.z) < 0.6;
    const inside = <T extends { readonly at: number }>(all: readonly T[]): T[] => all.filter((o) => o.at > start + 1.5 && o.at < start + 15.5);
    expect(inside(prints).length).toBeGreaterThan(12);
    for (const q of inside(prints)) expect(b.steps.filter((s) => same(s, q))).toHaveLength(1);
    for (const s of inside(b.steps)) expect(prints.some((q) => same(s, q))).toBe(true);
    b.dispose();
  });

  it('the feet come down under the animal that another layer sends past', async () => {
    const hunters = new Group();
    const [waiting, running] = [new Object3D(), new Object3D()];
    waiting.visible = false;
    running.visible = false;
    hunters.add(waiting, running);
    const follow = { layer: 'hunter', gait: { legs: 2, stride: 9.2, gauge: 1.5, duty: 0.6 }, body: { length: 8, radius: 3.2, height: 11 }, weight: 1.1, sound: 0.6 };
    const b = await build({ quality: { detail: 'low' }, only: ['land', 'herds'], params: { herds: { herds: [], follow } }, others: { hunter: hunters } });
    const pass = b.g.bodyValues[MAX_WALKERS - 1]!;
    b.run(1);
    expect(pass.y).toBe(0);
    running.visible = true;
    let t = 0;
    b.run(4, {}, () => {
      t += 1 / 30;
      running.position.set(-60 + 6 * t, -12, -70 + 15 * t);
    });
    expect(pass.y).toBe(1);
    // Sixteen units a second, half a stride of nine between two feet.
    expect(b.steps.length).toBeGreaterThan(10);
    expect(b.steps.length).toBeLessThan(17);
    const last = b.steps.at(-1)!;
    expect(Math.hypot(last.x - running.position.x, last.z - running.position.z)).toBeLessThan(9);
    running.visible = false;
    b.run(1.5);
    expect(pass.y).toBe(0);
    b.dispose();
  });
});
