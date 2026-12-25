import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Mesh, Scene, Sprite, type Object3D } from 'three/webgpu';
import { environmentUniforms, frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import { directorSchema } from './director';
import { monsoonFireflies } from './fireflies';
import { monsoonGlints } from './glints';
import { DEFAULT_LAND, landShape } from './landShape';
import { monsoonLand } from './land';
import { lanternSchema, monsoonLanterns } from './lanterns';
import { monsoonMist } from './mist';
import track from './music/main';
import { monsoonRain } from './rain';
import { monsoonRice } from './rice';
import { monsoonSky } from './sky';
import { monsoonSpill } from './spill';
import { hourNow, LAMPS, valley, type Valley } from './valley';
import { monsoonWeather } from './weather';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(
  ([monsoonSky, monsoonWeather, monsoonLand, monsoonRice, monsoonMist, monsoonGlints, monsoonSpill, monsoonRain, monsoonLanterns, monsoonFireflies] as unknown as ComponentFactory[]).map((c) => [c.type, c]),
);
type GameEvent = Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0];
type Weather = Parameters<NonNullable<EnvironmentContext['sounds']['weather']>>[0];

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly v: Valley;
  /** The last weather the world asked to be heard. */
  heard(): Weather;
  now(): number;
  run(seconds: number, game?: Record<string, number>): void;
  all(event: GameEvent): void;
  dispose(): void;
}

function context(quality: Partial<QualityInfo> = {}): { ctx: EnvironmentContext; heard: Weather[]; ground: () => ((x: number, z: number) => number) | null } {
  let height: ((x: number, z: number) => number) | null = null;
  const heard: Weather[] = [];
  const ctx = {
    stageId: 'monsoon-terraces',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    ground: { height: (x: number, z: number) => height?.(x, z) ?? -14, provide: (fn: typeof height) => (height = fn), surface: () => -14, setWaterLevel: () => undefined },
    sounds: { emit: () => undefined, weather: (w: Weather) => (heard[0] = w) },
  } as unknown as EnvironmentContext;
  return { ctx, heard, ground: () => height };
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  const { ctx, heard, ground } = context(quality);
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of stage.environment.layers) {
    const c = FACTORIES.get(l.type);
    if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  let time = 50;
  return {
    layers,
    v: valley(ctx),
    heard: () => heard[0]!,
    now: () => time,
    run(seconds, game = {}) {
      for (let i = 0; i < seconds * 30; i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = {
          time,
          dt: 1 / 30,
          presence: 1,
          music: { intensity: 0, motion: 0 },
          game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0, ...game },
        } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    dispose() {
      for (const l of layers.values()) l.dispose();
      expect(ground()).toBeNull();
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
const dots = (b: Built): number => drawn(b).reduce((n, o) => n + (o instanceof Sprite ? o.count : 0), 0);
const quad = { kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false } as GameEvent;

describe('Monsoon Terraces, built', () => {
  let high: Built;
  beforeAll(async () => {
    high = await build();
  }, 30_000);
  afterAll(() => high.dispose());

  it('has all its layers', () => {
    expect([...high.layers.keys()]).toEqual(['sky', 'weather', 'land', 'rice', 'mist', 'glints', 'spill', 'rain', 'lanterns', 'fireflies']);
  });

  it('keeps to its share of the machine at High', () => {
    // By day the rays of the sun, a layer of the engine's own, are one more.
    high.run(20, { progress: 1, daylight: 1 });
    expect(drawn(high).length + 1).toBeLessThanOrEqual(11);
    high.run(20);
    expect(drawn(high).length).toBeLessThanOrEqual(12);
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(90_000);
    // Four buffers of four numbers to a dot, and the two meshes of the land.
    let bytes = 0;
    for (const o of drawn(high)) {
      if (o instanceof Sprite) bytes += o.count * 64;
      else {
        for (const a of Object.values(o.geometry.attributes)) bytes += a.array.byteLength;
        bytes += o.geometry.index?.array.byteLength ?? 0;
      }
    }
    expect(bytes).toBeLessThan(40e6);
  });

  it('gives the land its height, and the drops their waters', () => {
    expect(high.v.land!.levels.length).toBe(DEFAULT_LAND.steps + 1);
    for (const side of [0, 1] as const) {
      expect(high.v.places[side].length).toBeGreaterThanOrEqual(5);
      for (const p of high.v.places[side]) expect(Math.sign(p.azimuth)).toBe(side === 0 ? -1 : 1);
    }
  });

  it('keeps the hour of the run, not of a clear’s lift', () => {
    environmentUniforms.daylight.value = 0.3;
    high.run(0.1, { daylight: 0 });
    expect(hourNow.value).toBe(0);
    high.run(0.1, { daylight: 0.7 });
    expect(hourNow.value).toBe(0.7);
    environmentUniforms.daylight.value = 1;
  });

  it('rains at night and is quiet at the end of the run', () => {
    high.run(20);
    const night = high.heard();
    expect(night.rain).toBeGreaterThan(0.5);
    high.run(20, { progress: 1, daylight: 1 });
    expect(high.heard().rain).toBeLessThan(0.05);
    for (const w of [night, high.heard()]) for (const n of [w.rain, w.wind, w.gust]) expect(n === undefined || (n >= 0 && n <= 1)).toBe(true);
    high.run(20);
    expect(high.heard().rain).toBeGreaterThan(0.5);
  });

  it('answers a landing with one drop on its own side', () => {
    const fresh = (): { x: number }[] => high.v.dropValues.filter((d) => d.w >= high.now() - 1e-6);
    high.run(0.3);
    high.all({ kind: 'lock', column: 1 } as GameEvent);
    high.run(1 / 30);
    let hits = high.v.dropValues.filter((d) => d.w > high.now() - 0.1);
    expect(hits.length).toBe(1);
    expect(hits[0]!.x).toBeLessThan(0);
    high.run(0.5);
    // A hard drop is told twice.
    high.all({ kind: 'hardDrop', rows: 15, column: 9 } as GameEvent);
    high.all({ kind: 'lock', column: 9 } as GameEvent);
    high.run(1 / 30);
    hits = high.v.dropValues.filter((d) => d.w > high.now() - 0.1);
    expect(hits.length).toBe(1);
    expect(hits[0]!.x).toBeGreaterThan(0);
    expect(fresh().length).toBeLessThanOrEqual(1);
  });

  it('stops the rain for a QUAD, lights the lanterns, and goes back to the rain', () => {
    const { u } = high.v;
    high.run(25);
    const before = u.rain.value;
    high.all(quad);
    high.run(2);
    expect(u.rain.value).toBeLessThan(before * 0.1);
    expect(high.v.spillValues.some((s) => Math.abs(s.x - (high.now() - 2 + high.v.director.p.spill.wait)) < 0.1)).toBe(true);
    // Those who carry lanterns stand still and look.
    const lamps = high.v.lampValues.map((l) => l.x);
    high.run(1);
    high.v.lampValues.forEach((l, i) => expect(Math.abs(l.x - lamps[i]!)).toBeLessThan(0.35));
    high.run(6);
    expect(u.glow.value).toBeGreaterThan(0.9);
    expect(u.hush.value).toBeGreaterThan(0.9);
    high.run(30);
    expect(u.glow.value).toBeLessThan(0.02);
    expect(u.hush.value).toBeLessThan(0.02);
    expect(u.rain.value).toBeGreaterThan(before * 0.9);
  });

  it('has no carried lantern left by day, and lights them again for a QUAD', () => {
    const names = (): string[] => drawn(high).map((o) => o.name);
    high.run(20, { progress: 0.35, daylight: 0.6 });
    expect(high.v.lampValues.filter((l) => l.w > 0.3).length).toBe(LAMPS);
    expect(names()).toContain('lanterns:particles');
    high.run(20, { progress: 1, daylight: 1 });
    for (const l of high.v.lampValues) expect(l.w).toBeLessThan(0.01);
    // What shows nothing is not drawn.
    expect(names()).not.toContain('lanterns:particles');
    expect(names()).not.toContain('fireflies:particles');
    high.all(quad);
    high.run(4, { progress: 1, daylight: 1 });
    expect(names()).toContain('lanterns:particles');
    high.run(25);
    expect(names()).toContain('fireflies:particles');
  });

  it('keeps every number it moves a number', () => {
    for (const [id, l] of high.layers) for (const [name, x] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((x as { value: number }).value), `${id}.${name}`).toBe(true);
    for (const list of [high.v.dropValues, high.v.forceValues, high.v.spillValues, high.v.lampValues]) for (const o of list) expect([o.x, o.y, o.z, o.w].every(Number.isFinite)).toBe(true);
  });
});

describe('Monsoon Terraces at other qualities', () => {
  it('holds its budget at Ultra and asks for much less at Low', async () => {
    const ultra = await build({ detail: 'ultra' });
    ultra.run(0.1);
    expect(dots(ultra)).toBeLessThanOrEqual(160_000 * 1.4);
    ultra.dispose();
    const low = await build({ detail: 'low' });
    low.run(0.1);
    expect(dots(low)).toBeLessThan(160_000 * 0.4);
    expect(dots(low)).toBeGreaterThan(20_000);
    low.dispose();
  }, 60_000);

  it('rains less, and is carried more slowly, under reduced motion', async () => {
    const [calm, full] = [await build({ detail: 'low', reducedMotion: true }), await build({ detail: 'low' })];
    const drops = (b: Built): number => drawn(b).find((o) => o.name.startsWith('rain'))!.count;
    expect(drops(calm)).toBeLessThan(drops(full) * 0.75);
    const way = (b: Built): number => {
      let sum = 0;
      b.run(12);
      for (let i = 0; i < 240; i++) {
        const before = b.v.lampValues.map((l) => l.clone());
        b.run(1 / 30);
        b.v.lampValues.forEach((l, k) => (sum += Math.hypot(l.x - before[k]!.x, l.z - before[k]!.z)));
      }
      return sum;
    };
    expect(way(calm)).toBeLessThan(way(full));
    calm.dispose();
    full.dispose();
  }, 60_000);
});

describe('its manifest', () => {
  const layers = stage.environment.layers as { id: string; type: string; params: Record<string, unknown> }[];
  const params = (type: string): unknown => layers.find((l) => l.type === type)!.params;

  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['monsoon-terraces', 'Monsoon Terraces', 26]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#3ddc84');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
  });

  it('names the sky and the weather before the land, and the land before all that stands on it', async () => {
    expect(layers.slice(0, 3).map((l) => l.type)).toEqual(['monsoonSky', 'monsoonWeather', 'monsoonLand']);
    // The land's own shaders take the times of a spill from the director: one that came later would leave them with another's.
    await expect((async () => monsoonRice.create(context().ctx, monsoonRice.schema.parse({})))()).rejects.toThrow(/before it in the manifest/);
    await expect((async () => monsoonLand.create(context().ctx, monsoonLand.schema.parse({})))()).rejects.toThrow(/before it in the manifest/);
  });

  it('builds the land the other tests look at', () => {
    expect(landShape.parse((params('monsoonLand') as { shape: unknown }).shape)).toEqual(DEFAULT_LAND);
  });

  it('sends out as many lanterns as the shaders have room for', () => {
    expect(lanternSchema.parse(params('monsoonLanterns')).walkers.each * 2).toBe(LAMPS);
  });

  it('writes down the numbers the code was tuned with', () => {
    for (const l of layers) {
      const c = FACTORIES.get(l.type);
      if (c && c !== (monsoonLand as unknown as ComponentFactory)) expect(c.schema.parse(l.params), l.id).toEqual(c.schema.parse({}));
    }
  });

  it('has something new at each fifth of the run', () => {
    const d = directorSchema.parse(params('monsoonWeather'));
    const rain = d.rain.run.map(([at]) => at);
    for (const at of [0.2, 0.4, 0.6, 0.8]) expect(rain).toContain(at);
    // Rain only ever eases, fields only ever fill, steam only ever rises.
    const falling = (l: readonly (readonly [number, number])[], sign: number): boolean => l.every((p, i) => i === 0 || (p[1] - l[i - 1]![1]) * sign >= 0);
    expect(falling(d.rain.run, -1) && falling(d.planted, 1) && falling(d.steam, 1)).toBe(true);
  });

  it('names sections its track has', () => {
    const known = new Set<string>(track.sections.flatMap((s) => [s.name, s.kind]));
    for (const state of stage.sectionStates.states) for (const name of state.section) expect(known.has(name), name).toBe(true);
    // The rain stops where the track says so.
    const stops = stage.sectionStates.states.find((s) => s.section.includes('the rain stops'))!;
    expect([stops.layer, stops.target]).toEqual(['weather', 'rain']);
    expect(stops.scale).toBeLessThan(0.1);
  });

  it('hears the music through the drives only, the beat on nothing but the lanterns', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.events.length).toBeGreaterThanOrEqual(4);
    // Eight of the world's own at most; the calls of its animals come on top.
    const alive = new Set(layers.filter((l) => l.type === 'model').map((l) => l.id));
    expect(living.events.filter((e) => !alive.has(e.layer)).length).toBeLessThanOrEqual(8);
    const onBeat = living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive));
    expect(onBeat.map((r) => `${r.layer}.${r.target}`)).toEqual(['lanterns.light']);
    expect(onBeat.every((r) => r.amount <= 0.15)).toBe(true);
    for (const r of [...living.music, ...living.events]) expect(layers.some((l) => l.id === r.layer), r.layer).toBe(true);
  });
});
