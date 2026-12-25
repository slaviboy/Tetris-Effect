import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardNodeMaterial, Scene, Sprite, type BufferGeometry, type Object3D } from 'three/webgpu';
import { environmentUniforms, frameUniforms, Noise2, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import { EDGE, PERIOD, REGION_COUNT, VIEW } from './country';
import { expressLayer } from './express';
import { HOURS } from './hours';
import { TIMETABLE } from './journey';
import { journeyLayer } from './journeyLayer';
import { landLayer } from './land';
import { headlandHeight, lighthouseLayer } from './lighthouse';
import { lightsLayer } from './lights';
import track from './music/main';
import { lampDots, sceneryLayer, standing } from './scenery';
import { lineOf, releaseLine, type Line } from './shared';
import { skyLayer } from './sky';
import { snowLayer } from './snow';
import { tracksideLayer } from './trackside';
import { tunnelLayer } from './tunnel';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([journeyLayer, skyLayer, landLayer, lightsLayer, lighthouseLayer, expressLayer, tracksideLayer, snowLayer, tunnelLayer, sceneryLayer] as unknown as ComponentFactory[]).map((c) => [c.type, c]));
type GameEvent = Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0];
type Call = Parameters<NonNullable<EnvironmentComponent['onCall']>>[0];

/** Stands in for the files of the models: a block with a body is enough to count dots and to see who is drawn when. */
const block = (): { scene: Group; animations: never[] } => {
  const scene = new Group();
  scene.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardNodeMaterial()));
  return { scene, animations: [] };
};

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly line: Line;
  ground(): ((x: number, z: number) => number) | null;
  run(seconds: number, game?: Record<string, number>, each?: () => void): void;
  all(event: GameEvent): void;
  dispose(): void;
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  let height: ((x: number, z: number) => number) | null = null;
  const ctx = {
    stageId: 'night-train',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    ground: { height: (x: number, z: number) => height?.(x, z) ?? -14, provide: (fn: typeof height) => (height = fn), surface: () => -14, setWaterLevel: () => undefined },
    sounds: { emit: () => undefined },
    assets: { loadGLTF: async () => block(), release: () => undefined },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of stage.environment.layers) {
    const c = FACTORIES.get(l.type);
    if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  const line = await lineOf(ctx);
  let time = 50;
  return {
    layers,
    line,
    ground: () => height,
    run(seconds, game = {}, each) {
      for (let i = 0; i < seconds * 30; i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = {
          time,
          dt: 1 / 30,
          presence: 1,
          levels: { animation: 1 },
          music: { active: true, intensity: 0.55, calm: 0, motion: 0 },
          game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0, ...game },
        } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
        each?.();
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    dispose() {
      releaseLine(ctx, line);
      for (const l of layers.values()) l.dispose();
      expect(height).toBeNull();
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
/** What is drawn: the world's own, or its models (`scenery` their dots, `body` what is under them). */
const names = (b: Built, of: 'own' | 'models' = 'own'): string[] =>
  drawn(b)
    .map((o) => o.name.replace('night-train:', '').replace(':particles', ''))
    .filter((n) => (/^(scenery|body:(?!coaches))/.test(n) ? 'models' : 'own') === of)
    .sort();
const MODELS = ['engine', 'firs', 'church', 'station', 'lighthouse-tower'];
/** Every dot the world has, seen or not: its own, or those of its models. */
const dots = (b: Built, of: 'own' | 'models' = 'own'): number => {
  let n = 0;
  for (const [id, l] of b.layers) if (MODELS.includes(id) === (of === 'models')) l.object.traverse((o) => (n += o instanceof Sprite ? o.count : 0));
  return n;
};
const clear = (lines: number, perfectClear = false): GameEvent => ({ kind: 'clear', lines, intensity: lines / 4, spin: false, perfectClear, combo: 0, backToBack: false }) as GameEvent;
/** The seconds a passage through the tunnel takes, with a little more. */
const PASSAGE = 9.5;

describe('Night Train, built', () => {
  let high: Built;
  beforeAll(async () => {
    frameUniforms.worldEvents.value = 1;
    high = await build();
  }, 30_000);
  afterAll(() => high.dispose());

  it('has all its layers', () => {
    expect([...high.layers.keys()]).toEqual(['journey', 'sky', 'land', 'lights', 'lighthouse', 'express', 'trackside', 'snow', ...MODELS, 'tunnel']);
  });

  it('keeps to its share of the machine at High', () => {
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(120_000);
    let bytes = 0;
    for (const l of high.layers.values())
      l.object.traverse((o) => {
        if (o instanceof Sprite) bytes += o.count * 64;
        else if (o instanceof Mesh) {
          const g = o.geometry as BufferGeometry;
          for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
          bytes += g.index?.array.byteLength ?? 0;
        }
      });
    expect(bytes).toBeLessThan(40e6);
  });

  it('starts a run in the fields by night, and draws only what there is to see', () => {
    high.run(1);
    expect(high.line.journey.from).toBe(0);
    expect(high.line.u.hour.value).toBe(0);
    // Sky, stars, land, its ground, lights, wires, snow; the meteors, a layer of the engine's own, are one more.
    expect(names(high)).toEqual(['ground', 'land', 'lights', 'sky', 'snow', 'stars', 'trackside']);
    // Trees and stations are the shaders' to place; an engine, a church and a tower wait until there is one.
    expect(names(high, 'models')).toEqual(['body:land', 'body:land', 'scenery:land', 'scenery:land']);
  });

  it('gives the ground under a lamp as the land is drawn', () => {
    const at = high.ground()!;
    for (const [x, z] of [[-20, -30], [15, -70], [60, -200]] as const) {
      const h = at(x, z);
      expect(h).toBeCloseTo(high.line.country.height((high.line.journey.distance + x) % PERIOD, -z, 0), 1);
    }
  });

  it('answers a clear with a train, longer for more lines, that leaves again', () => {
    high.run(2);
    high.all(clear(1));
    const { trains } = high.line.traffic!;
    expect(trains.find((t) => t.active)!.coaches).toBe(3);
    high.run(0.2);
    expect(names(high)).toEqual(expect.arrayContaining(['express', 'body:coaches']));
    expect(names(high, 'models')).toEqual(expect.arrayContaining(['scenery:express', 'body:express']));
    high.run(14);
    expect(names(high)).not.toContain('express');
    expect(names(high, 'models')).not.toContain('scenery:express');
    high.all(clear(3));
    expect(trains.find((t) => t.active)!.coaches).toBe(8);
    high.run(20);
    expect(high.line.traffic!.busy).toBe(false);
  });

  it('runs into a tunnel for a QUAD and comes out in the next country under a clear sky', () => {
    const { journey } = high.line;
    const before = journey.from;
    high.all(clear(4));
    expect(high.line.traffic!.busy).toBe(false);
    let [dark, most, changedInTheDark] = [0, 0, false];
    let last = journey.from;
    high.run(PASSAGE, {}, () => {
      const now = names(high);
      most = Math.max(most, now.length);
      if (journey.from !== last) {
        last = journey.from;
        changedInTheDark = high.line.tunnel!.dark && high.line.tunnel!.cover === 1;
      }
      if (now.length === 2) {
        dark++;
        // The wall alone is drawn while it hides everything.
        expect(now).toEqual(['tunnel', 'tunnel']);
        expect(names(high, 'models')).toEqual([]);
      }
    });
    expect(journey.from).toBe(before + 1);
    expect(changedInTheDark).toBe(true);
    expect(dark / 30).toBeGreaterThan(3);
    expect(dark / 30).toBeLessThan(4);
    expect(high.line.tunnel!.running).toBe(false);
    expect(names(high)).not.toContain('tunnel');
    expect(most).toBeLessThanOrEqual(12);
    // It is still the same night, but it has stopped snowing.
    high.run(4);
    expect(high.line.u.hour.value).toBe(0);
    expect(high.line.u.clearing.value).toBeGreaterThan(0.85);
  });

  it('sends the longest train for a QUAD that comes too soon after another', () => {
    high.all(clear(4));
    expect(high.line.tunnel!.running).toBe(false);
    expect(high.line.traffic!.trains.find((t) => t.active)!.coaches).toBe(12);
    high.run(30);
  });

  it('begins again in the dark when a new run starts, and has a tunnel for its first QUAD', () => {
    high.run(30, { progress: 0.9, daylight: 1 });
    expect(high.line.journey.from).toBe(5);
    expect(high.line.u.hour.value).toBeGreaterThan(0.8);
    expect(names(high)).toEqual(expect.arrayContaining(['lighthouse', 'headland']));
    expect(names(high, 'models')).toEqual(expect.arrayContaining(['scenery:lighthouse', 'body:lighthouse']));
    // The new run: the train runs into a short tunnel by itself.
    let seen = high.line.u.hour.value;
    let jumps = 0;
    high.run(5, {}, () => {
      const now = high.line.u.hour.value;
      if (Math.abs(now - seen) > 0.2) {
        jumps++;
        expect(high.line.tunnel!.cover).toBe(1);
      }
      seen = now;
    });
    expect(jumps).toBe(1);
    expect(high.line.journey.from).toBe(0);
    expect(high.line.u.hour.value).toBe(0);
    expect(high.line.tunnel!.running).toBe(false);
    high.all(clear(4));
    expect(high.line.tunnel!.running).toBe(true);
    high.run(PASSAGE);
  });

  it('lets the music’s own tunnel last as long as the music does', () => {
    high.run(30);
    const call = living.events.find((e) => e.layer === 'tunnel')!;
    high.layers.get('tunnel')!.onCall!({ action: call.action, params: call.params, strength: 1 } as unknown as Call);
    let seconds = 0;
    high.run(20, {}, () => (seconds += high.line.tunnel!.running ? 1 / 30 : 0));
    // Its break is eight bars: the drop comes while the far mouth opens.
    const section = track.sections.find((s) => s.kind === 'break')!;
    const bars = (section.bars * track.beatsPerBar * 60) / track.bpm;
    expect(seconds).toBeGreaterThan(bars);
    expect(seconds - 2.3).toBeLessThan(bars);
  });

  it('stays quiet when the player has turned world events off', () => {
    frameUniforms.worldEvents.value = 0;
    high.run(30);
    high.all(clear(4));
    high.all(clear(2));
    expect(high.line.tunnel!.running).toBe(false);
    expect(high.line.traffic!.busy).toBe(false);
    frameUniforms.worldEvents.value = 1;
  });

  it('keeps its own hours: neither the host’s night nor a clear’s lift moves them', () => {
    const { u } = high.line;
    high.run(1);
    const before = u.hour.value;
    environmentUniforms.daylight.value = 0.3;
    high.run(0.1);
    expect(u.hour.value).toBeCloseTo(before, 2);
    // What additive layers lose by night is given back.
    environmentUniforms.daylight.value = 0;
    high.run(0.1);
    expect(u.gain.value * 0.72).toBeCloseTo(1, 6);
    environmentUniforms.daylight.value = 1;
    high.run(0.1);
    expect(u.gain.value).toBeCloseTo(1, 6);
  });

  it('keeps every number it moves a number', () => {
    for (const [id, l] of high.layers) for (const [name, x] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((x as { value: number }).value), `${id}.${name}`).toBe(true);
    const { u } = high.line;
    for (const x of [u.along, u.miles, u.speed, u.from, u.hour, u.moonlight, u.sunlight, u.snowfall, u.clearing, u.gain]) expect(Number.isFinite(x.value)).toBe(true);
    expect(u.along.value).toBeLessThan(PERIOD);
  });

  it('shows nothing between worlds', () => {
    for (const l of high.layers.values()) l.setPresence?.(0);
    high.run(0.1);
    expect(names(high)).toEqual([]);
    for (const l of high.layers.values()) l.setPresence?.(1);
    high.run(0.1);
    expect(names(high)).toContain('land');
  });
});

describe('Night Train at other qualities', () => {
  it('holds its budget at Ultra and asks for much less at Low', async () => {
    const ultra = await build({ detail: 'ultra' });
    expect(dots(ultra)).toBeLessThanOrEqual(160_000 * 1.4);
    ultra.dispose();
    const low = await build({ detail: 'low' });
    expect(dots(low)).toBeLessThan(160_000 * 0.5);
    expect(dots(low)).toBeGreaterThan(20_000);
    low.dispose();
  }, 60_000);

  it('travels at about a fifth of the speed under reduced motion', async () => {
    const [calm, full] = [await build({ detail: 'low', reducedMotion: true }), await build({ detail: 'low' })];
    for (const b of [calm, full]) b.run(20);
    const ratio = calm.line.journey.distance / full.line.journey.distance;
    expect(ratio).toBeGreaterThan(0.12);
    expect(ratio).toBeLessThan(0.28);
    calm.dispose();
    full.dispose();
  }, 60_000);
});

describe('its manifest', () => {
  const layers = stage.environment.layers as { id: string; type: string; params: Record<string, unknown> }[];

  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['night-train', 'Night Train', 61]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#ff3d5a');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
  });

  it('names the journey first and the tunnel last', () => {
    expect(layers[0]!.type).toBe('nightTrainJourney');
    // The others ask in the same frame whether they can be seen: the tunnel answers for the next one.
    expect(layers[layers.length - 1]!.type).toBe('nightTrainTunnel');
  });

  it('writes down the numbers the code was tuned with', () => {
    for (const l of layers) {
      const c = FACTORIES.get(l.type);
      if (c && c.type !== sceneryLayer.type) expect(c.schema.parse(l.params), l.id).toEqual(c.schema.parse({}));
    }
    expect(HOURS.map((h) => h.at)).toEqual([...HOURS.map((h) => h.at)].sort((a, b) => a - b));
    expect(TIMETABLE.arrivals.length).toBe(REGION_COUNT - 1);
  });

  it('works back from the grade the picture really has', () => {
    const journey = journeyLayer.schema.parse(layers[0]!.params);
    expect(journey.contrast).toBe(stage.grade.contrast);
  });

  it('names sections its track has', () => {
    const known = new Set<string>(track.sections.flatMap((s) => [s.name, s.kind]));
    for (const state of stage.sectionStates.states) for (const name of state.section) expect(known.has(name), name).toBe(true);
  });

  it('hears the music through the drives only, never on the beat', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.events.length).toBeGreaterThanOrEqual(4);
    expect(living.events.length).toBeLessThanOrEqual(8);
    expect(living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive))).toEqual([]);
    for (const r of [...living.music, ...living.events]) expect(layers.some((l) => l.id === r.layer), r.layer).toBe(true);
  });
});

describe('its models', () => {
  const layers = stage.environment.layers as { id: string; type: string; params: Record<string, unknown> }[];
  const models = layers.filter((l) => l.type === sceneryLayer.type).map((l) => ({ id: l.id, p: sceneryLayer.schema.parse(l.params) }));
  const model = (id: string) => models.find((m) => m.id === id)!.p;

  it('come after what they stand on and before the tunnel that hides them', () => {
    expect(models.map((m) => m.id)).toEqual(MODELS);
    const at = (id: string): number => layers.findIndex((l) => l.id === id);
    for (const [first, then] of [['land', 'firs'], ['lights', 'church'], ['express', 'engine'], ['lighthouse', 'lighthouse-tower']] as const) expect(at(then), then).toBeGreaterThan(at(first));
    for (const { id, p } of models) {
      expect(p.src).toMatch(/^\/content\/shared\/creatures\/[a-z-]+\.glb$/);
      expect(at('tunnel')).toBeGreaterThan(at(id));
    }
  });

  it('stand beside the line, more of them than the picture is wide', () => {
    for (const { id, p } of models) {
      if (p.at !== 'land') continue;
      // At the coast there would be the sea under it.
      expect(p.regions[5], id).toBe(0);
      const { count, gap, cells } = standing(p);
      const d = Math.max(...p.away) + VIEW;
      expect((count - 1) * gap, id).toBeGreaterThan(2 * EDGE * d);
      expect(Math.abs(PERIOD / gap - cells)).toBeLessThan(1e-6);
      expect(cells % count).toBe(0);
      // Never nearer than the telegraph wires are.
      expect(Math.min(...p.away)).toBeGreaterThan(20);
    }
  });

  it('puts a whole engine in front of the coaches, its light in its cab and its steam over its chimney', () => {
    const train = expressLayer.schema.parse(layers.find((l) => l.id === 'express')!.params);
    const engine = model('engine');
    // Measured on the file: 5.13 times as long as it is high, the chimney 0.1 and the cab 0.52 to 0.63 of its length behind the nose.
    const long = engine.height[0] * 5.13;
    expect(engine.height[0]).toBe(engine.height[1]);
    expect(engine.shift).toBeCloseTo(long / 2, 0);
    expect(train.engine).toBeGreaterThan(long);
    expect(train.engine).toBeLessThan(long + 25 - 23.2);
    expect(train.cab - 0.4).toBeGreaterThan(long * 0.52);
    expect(train.cab + 0.4).toBeLessThan(long * 0.63);
    expect(train.chimney[0] / long).toBeCloseTo(0.1, 1);
    expect(train.chimney[1]).toBeCloseTo(engine.height[0], 0);
  });

  it('lights windows that are on the walls, and leaves the villages’ own church light out', () => {
    expect(lightsLayer.schema.parse(layers.find((l) => l.id === 'lights')!.params).church).toBe(0);
    for (const [id, panes] of [['church', 5], ['station', 6]] as const) {
      const p = model(id);
      expect(p.lamps.length, id).toBe(panes);
      const { count, positions, lamp } = lampDots(p.lamps, p.seed);
      expect(count).toBe(p.lamps.reduce((n, l) => n + l.dots, 0));
      for (let i = 0; i < count; i++) {
        const { box } = p.lamps[lamp[i]! - 1]!;
        const [x, y, z] = [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
        // Between the foot and the top, and in its own pane but for a hair.
        expect(y).toBeGreaterThan(0.1);
        expect(y).toBeLessThan(0.9);
        for (const [v, a, b] of [[x, box[0], box[3]], [y, box[1], box[4]], [z, box[2], box[5]]] as const) {
          expect(v).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-6);
          expect(v).toBeLessThanOrEqual(Math.max(a, b) + 1e-6);
        }
      }
    }
  });

  it('fills a pane evenly, whichever way it looks', () => {
    for (const box of [[0, 0, 5, 3, 1, 5], [5, 0, 0, 5, 1, 3], [0, 5, 0, 3, 5, 1]] as const) {
      const { positions, count } = lampDots([{ box: [...box], dots: 27, color: '#ffffff', light: 1 }], 3);
      const across = [0, 1, 2].find((c) => Math.abs(box[c + 3]! - box[c]!) === 3)!;
      const [first, second] = [0, 0].map((_, half) => Array.from({ length: count }, (_x, i) => positions[i * 3 + across]!).filter((v) => (v < 1.5 ? 0 : 1) === half).length);
      expect(count).toBe(27);
      expect(Math.abs(first! - second!)).toBeLessThanOrEqual(3);
    }
  });

  it('holds the lamp of the lighthouse in its lantern', () => {
    const tower = model('lighthouse-tower');
    // Its lantern is at 0.87 of its height; the lamp of the coast is where `lift` is counted from.
    expect(-tower.lift / tower.height[0]).toBeCloseTo(0.87, 1);
    // Its foot is in the hill, not over it.
    const { lampY } = lighthouseLayer.schema.parse(layers.find((l) => l.id === 'lighthouse')!.params);
    expect(lampY + tower.lift).toBeLessThanOrEqual(headlandHeight(0, new Noise2(17)) + 1);
  });

  it('cost no more dots than half the land could spare', () => {
    let sum = 0;
    for (const { p } of models) sum += (p.dots + p.lamps.reduce((n, l) => n + l.dots, 0)) * (p.at === 'land' ? standing(p).count : p.at === 'express' ? 2 : p.at === 'church' ? 4 : 1);
    expect(sum).toBeLessThan(32_000);
  });
});
