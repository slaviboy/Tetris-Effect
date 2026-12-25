import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InstancedBufferAttribute, Mesh, Scene, Sprite, type Object3D } from 'three/webgpu';
import { frameUniforms, type ComponentFactory, type EnvFrame, type EnvironmentComponent, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import stage from './stage.json';
import living from './living.json';
import { springsCascade } from './cascade';
import { springsGeysers } from './geysers';
import { springsGround } from './ground';
import { springsHeat } from './heat';
import { springsPools } from './pools';
import { joinSprings, leaveSprings, REDUCED, type Springs } from './shared';
import { springsSky } from './sky';
import { springsSteam } from './steam';
import { springsWoods } from './woods';

/** The world's own layers built together, in the manifest's order, as the game builds them. */
const FACTORIES = new Map(([springsGround, springsSky, springsWoods, springsPools, springsCascade, springsHeat, springsSteam, springsGeysers] as unknown as ComponentFactory[]).map((c) => [c.type, c]));

interface Built {
  readonly layers: Map<string, EnvironmentComponent>;
  readonly springs: Springs;
  run(seconds: number, game?: Record<string, number>): void;
  all(event: Parameters<NonNullable<EnvironmentComponent['onGameEvent']>>[0]): void;
  dispose(): void;
}

async function build(quality: Partial<QualityInfo> = {}): Promise<Built> {
  let height: ((x: number, z: number) => number) | null = null;
  const ctx = {
    stageId: 'painted-springs',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, objects: 'dots', reflections: 'off', reducedMotion: false, ...quality },
    uniforms: frameUniforms,
    // No pictures here: the layers take a plain point instead.
    assets: { url: () => null },
    ground: { height: (x: number, z: number) => height?.(x, z) ?? -14, provide: (fn: typeof height) => (height = fn), surface: () => -14, setWaterLevel: () => undefined },
  } as unknown as EnvironmentContext;
  const layers = new Map<string, EnvironmentComponent>();
  for (const l of stage.environment.layers) {
    const c = FACTORIES.get(l.type);
    if (c) layers.set(l.id, await c.create(ctx, c.schema.parse(l.params)));
  }
  const springs = joinSprings(ctx);
  let time = 50;
  return {
    layers,
    springs,
    run(seconds, game = {}) {
      for (let i = 0; i < seconds * 30; i++) {
        time += 1 / 30;
        frameUniforms.time.value = time;
        const frame = { time, dt: 1 / 30, presence: 1, game: { danger: 0, combo: -1, backToBack: 0, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0, daylight: 0, ...game } } as unknown as EnvFrame;
        for (const l of layers.values()) l.update?.(frame);
      }
    },
    all(event) {
      for (const l of layers.values()) l.onGameEvent?.(event);
    },
    dispose() {
      leaveSprings(ctx);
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
const steam = (o: Object3D): boolean => o.name.startsWith('springs-steam');
/** Dots on the screen: every sprite but the banks of steam. */
const dots = (b: Built): number => drawn(b).reduce((n, o) => n + (o instanceof Sprite && !steam(o) ? o.count : 0), 0);

describe('Painted Springs, built', () => {
  let high: Built;
  beforeAll(async () => {
    high = await build();
  });
  afterAll(() => high.dispose());

  it('has all its layers', () => {
    expect([...high.layers.keys()]).toEqual(['ground', 'sky', 'woods', 'pools', 'cascade', 'steam', 'heat', 'geysers']);
  });

  it('keeps to its share of the machine at High', () => {
    high.run(0.2);
    expect(drawn(high).length).toBeLessThanOrEqual(13);
    expect(dots(high)).toBeLessThanOrEqual(160_000);
    expect(dots(high)).toBeGreaterThan(120_000);
    // Four buffers of four numbers for a dot, three for a bank of steam; the two meshes and the pictures.
    let bytes = 0;
    for (const o of drawn(high)) {
      if (o instanceof Sprite) bytes += o.count * 64;
      else {
        for (const a of Object.values(o.geometry.attributes)) if (!(a instanceof InstancedBufferAttribute)) bytes += a.array.byteLength;
        bytes += o.geometry.index?.array.byteLength ?? 0;
      }
    }
    const image = high.springs.noise.image as { data: Uint8Array };
    bytes += (image.data.byteLength * 4) / 3;
    expect(bytes).toBeLessThan(30e6);
  });

  it('is painted before the board and never over it', () => {
    for (const o of drawn(high)) expect(o.renderOrder, o.name).toBeLessThan(-1);
  });

  it('has stars and heat to show by night, and neither by day', () => {
    const names = (): string[] => drawn(high).map((o) => o.name);
    high.run(0.2, { daylight: 0 });
    for (const n of ['springs-stars:particles', 'springs-warmth', 'springs-steam-heat:particles']) expect(names()).toContain(n);
    high.run(0.2, { daylight: 1, progress: 0.95 });
    for (const n of ['springs-stars:particles', 'springs-warmth', 'springs-steam-heat:particles']) expect(names()).not.toContain(n);
    high.run(0.2, { daylight: 0 });
    expect(names()).toContain('springs-stars:particles');
  });

  it('answers a landing on the water, on its own side', () => {
    const rings = (high.springs.u.ripples as unknown as { array: { x: number; z: number; w: number }[] }).array;
    const now = (): { x: number; w: number }[] => rings.filter((r) => r.z === high.springs.now);
    high.run(0.1);
    high.all({ kind: 'lock', column: 1 });
    expect(now().length).toBe(1);
    expect(now()[0]!.x).toBeLessThan(0);
    high.run(0.1);
    high.all({ kind: 'hardDrop', rows: 15, column: 9 });
    expect(now()[0]!.x).toBeGreaterThan(0);
    // The further it fell the stronger, up to a limit.
    const strong = now()[0]!.w;
    high.run(0.1);
    high.all({ kind: 'hardDrop', rows: 2, column: 9 });
    expect(now()[0]!.w).toBeLessThan(strong);
  });

  it('answers a QUAD with the two great geysers, and a second one inside it makes the first last longer', () => {
    const { fountains } = high.springs;
    const quad = { kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false } as const;
    high.run(30, { progress: 0.5, daylight: 0.8 });
    high.all(quad);
    high.run(2.5, { progress: 0.5, daylight: 0.8 });
    const now = high.springs.now;
    expect(fountains.strength(0, now)).toBeGreaterThan(0.3);
    const over = fountains.until(0);
    const started = fountains.slots.map((s) => s.start);
    high.run(2, { progress: 0.5, daylight: 0.8 });
    expect(fountains.strength(1, high.springs.now)).toBeGreaterThan(0.3);
    high.all(quad);
    expect(fountains.until(0)).toBeGreaterThan(over + 2);
    // What is in the air stays as it was: no eruption has been started over.
    expect(fountains.slots.filter((s) => !started.includes(s.start)).every((s) => s.start > now)).toBe(true);
    high.run(14, { progress: 0.5, daylight: 0.8 });
    expect(fountains.strength(0, high.springs.now)).toBeLessThan(0.11);
  });

  it('goes on by itself when nobody plays', () => {
    const { fountains } = high.springs;
    let most = 0;
    let quiet = 0;
    for (let i = 0; i < 400; i++) {
      high.run(0.5);
      const s = [0, 1, 2, 3].map((g) => fountains.strength(g, high.springs.now));
      most = Math.max(most, ...s);
      if (Math.max(...s) < 0.05) quiet++;
    }
    expect(most).toBeGreaterThan(0.3);
    // Something small plays most of the time.
    expect(quiet / 400).toBeLessThan(0.45);
  });

  it('keeps every number it moves a number', () => {
    for (const [id, l] of high.layers) for (const [name, u] of Object.entries(l.reactive ?? {})) expect(Number.isFinite((u as { value: number }).value), `${id}.${name}`).toBe(true);
    for (const list of [high.springs.u.eruptions, high.springs.u.ripples]) for (const v of (list as unknown as { array: { x: number; y: number; z: number; w: number }[] }).array) expect([v.x, v.y, v.z, v.w].every(Number.isFinite)).toBe(true);
  });
});

describe('Painted Springs at other qualities', () => {
  it('holds its budget at Ultra and asks for much less at Low', async () => {
    const ultra = await build({ detail: 'ultra' });
    ultra.run(0.1);
    expect(dots(ultra)).toBeLessThanOrEqual(160_000 * 1.4);
    expect(drawn(ultra).length).toBeLessThanOrEqual(13);
    ultra.dispose();
    const low = await build({ detail: 'low' });
    low.run(0.1);
    expect(dots(low)).toBeLessThan(160_000 * 0.4);
    expect(dots(low)).toBeGreaterThan(20_000);
    low.dispose();
  });

  it('moves a third as much or less under reduced motion', async () => {
    const calm = await build({ reducedMotion: true });
    // Speed of a drop: the square root of its height, at the slower pace.
    expect(REDUCED.pace * Math.sqrt(REDUCED.height)).toBeLessThan(1 / 3);
    const clocks = (b: Built): number => (b.layers.get('heat') as unknown as { reactive: Record<string, { value: number }> }).reactive.rise!.value;
    expect(clocks(calm)).toBe(1);
    // The spray hangs in the air longer in slow motion, so its slot is kept longer.
    const { fountains } = calm.springs;
    calm.run(3);
    calm.all({ kind: 'clear', lines: 4, intensity: 1, spin: false, perfectClear: false, combo: 0, backToBack: false });
    calm.run(3);
    expect(fountains.strength(0, calm.springs.now)).toBeGreaterThan(0.3);
    calm.dispose();
  });
});

describe('its manifest', () => {
  const layers = stage.environment.layers as { id: string; type: string; params: Record<string, unknown> }[];

  it('is the world it was asked to be', () => {
    expect([stage.id, stage.name, stage.order]).toEqual(['painted-springs', 'Painted Springs', 37]);
    expect(stage.blocks.material).toBe('litGlass');
    expect(stage.palette.accent).toBe('#ffe23e');
    expect(new Set(Object.values(stage.blocks.palette)).size).toBe(7);
  });

  it('opens the land before anything that stands on it', () => {
    expect(layers[0]!.type).toBe('springsGround');
    expect(layers.findIndex((l) => l.type === 'model')).toBeGreaterThan(0);
  });

  it('has something new at each fifth of the run', () => {
    const habits = springsGeysers.schema.parse({}).habits.map((h) => h.from);
    const far = springsSteam.schema.parse({}).far.from;
    // The elk come one by one with the light, so they are there in the menus and in Zen as well. The engine's
    // light is full at 0.6 of a run and eases in and out until then.
    const elk = stage.environment.layers.find((l) => l.id === 'elk')!;
    const wait = elk.bind!.find((b) => b.target === 'visible')!;
    expect([wait.feature, wait.mode]).toEqual(['game.night', 'add']);
    const shown = (progress: number): number => {
      const t = Math.min(1, progress / 0.6);
      return Math.min(1, Math.max(0, 1 + wait.amount * (1 - t * t * (3 - 2 * t))));
    };
    const first = Array.from({ length: 100 }, (_, i) => i / 100).find((v) => shown(v) > 0)!;
    expect([shown(0), shown(0.3), shown(1)]).toEqual([0, 0, 1]);
    const arrivals = [...habits, far, first].filter((v) => v > 0).sort((a, b) => a - b);
    [0.2, 0.4, 0.6, 0.8].forEach((at, i) => expect(arrivals[i], `arrival ${i + 1}`).toBeCloseTo(at, 1));
    expect(arrivals.length).toBe(4);
    for (const at of ['progress>=0.2', 'progress>=0.6']) expect(stage.events.some((e) => e.on === at)).toBe(true);
  });

  it('hears the music through the drives only, the beat on nothing but the bubbles', () => {
    expect(living.music.length).toBeGreaterThanOrEqual(10);
    expect(living.music.length).toBeLessThanOrEqual(20);
    expect(living.events.length).toBeGreaterThanOrEqual(4);
    expect(living.events.length).toBeLessThanOrEqual(8);
    expect(living.description.length).toBeGreaterThan(40);
    const onBeat = living.music.filter((r) => ['beat', 'accent', 'downbeat'].includes(r.drive));
    expect(onBeat.map((r) => `${r.layer}.${r.target}`)).toEqual(['pools.boil']);
    // Every drive that moves something names a layer that is there.
    for (const r of [...living.music, ...living.events]) expect(layers.some((l) => l.id === r.layer), r.layer).toBe(true);
  });
});
