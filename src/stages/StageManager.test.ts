import { describe, expect, it, vi } from 'vitest';
import { registerBuiltinComponents } from '../rendering/environments/builtins';
import type { StageEnvironment } from '../rendering/environments/StageEnvironment';
import type { RenderSystem } from '../rendering/renderer/RenderSystem';
import type { QualityInfo } from '../sdk/types';
import { StageManager } from './StageManager';

registerBuiltinComponents();

function deferred<T>(): { promise: Promise<T>; resolve(v: T): void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const flush = () => new Promise((r) => setTimeout(r, 5));

function manager() {
  const activated: string[] = [];
  const render = {
    environments: { activate: (env: { id: string }) => activated.push(env.id), preparedIds: [] as string[] },
    feedback: {},
    setBlockDesign: () => undefined,
  } as unknown as RenderSystem;
  const sm = new StageManager(render);
  const loads = new Map<string, ReturnType<typeof deferred<StageEnvironment>>>();
  sm.prepare = (id: string) => {
    const d = deferred<StageEnvironment>();
    loads.set(id, d);
    return d.promise;
  };
  const finish = (id: string) => loads.get(id)!.resolve({ id } as unknown as StageEnvironment);
  return { sm, activated, finish };
}

describe('stage manager requests', () => {
  it('a game start supersedes the menu preview still loading (the started world stays)', async () => {
    const { sm, activated, finish } = manager();
    sm.preview('luminous-tide', 0);
    await flush();
    const started = sm.show('folded-sky');
    finish('folded-sky');
    expect(await started).toBe(true);
    // The slower preview finishes afterwards: it must not take the screen back.
    finish('luminous-tide');
    await flush();
    expect(activated).toEqual(['folded-sky']);
    expect(sm.activeId).toBe('folded-sky');
  });

  it('a preview waiting on its timer is cancelled by a direct show', async () => {
    const { sm, activated, finish } = manager();
    sm.preview('luminous-tide', 20);
    const started = sm.show('the-web');
    finish('the-web');
    expect(await started).toBe(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(activated).toEqual(['the-web']);
  });

  it('a newer request still wins over an older one that loads last', async () => {
    const { sm, activated, finish } = manager();
    const first = sm.show('the-web');
    const second = sm.show('folded-sky');
    finish('folded-sky');
    expect(await second).toBe(true);
    finish('the-web');
    expect(await first).toBe(false);
    expect(activated).toEqual(['folded-sky']);
  });

  it('a preview that loads last does not take the screen from the one focused after it', async () => {
    const { sm, activated, finish } = manager();
    sm.preview('luminous-tide', 0);
    await flush();
    sm.preview('folded-sky', 0);
    await flush();
    finish('folded-sky');
    await flush();
    finish('luminous-tide');
    await flush();
    expect(activated).toEqual(['folded-sky']);
    expect(sm.activeId).toBe('folded-sky');
  });
});

const HIGH: QualityInfo = { detail: 'high', particles: 1, reflections: 'low', reducedMotion: false, objects: 'dots' };
const ULTRA: QualityInfo = { detail: 'ultra', particles: 1.5, reflections: 'high', reducedMotion: false, objects: 'dots' };

interface FakeWorld {
  readonly id: string;
  readonly ctx: { readonly quality: QualityInfo };
  disposed: boolean;
}

/** A manager over a stand-in for EnvironmentHost whose builds finish when they are told to (worlds without a module of their own). */
function withQuality() {
  let quality = HIGH;
  const screen: string[] = [];
  const pending: { readonly label: string; finish(): void }[] = [];
  const environments = {
    current: null as FakeWorld | null,
    prepare: (manifest: { id: string }, _assets: unknown, builtFor: QualityInfo) => {
      const d = deferred<FakeWorld>();
      // As the host does: a build the settings changed under comes back disposed.
      pending.push({ label: `${manifest.id} ${builtFor.detail}`, finish: () => d.resolve({ id: manifest.id, ctx: { quality: builtFor }, disposed: builtFor !== quality }) });
      return d.promise;
    },
    activate: (env: FakeWorld) => {
      if (environments.current === env) return;
      environments.current = env;
      screen.push(`${env.id} ${env.ctx.quality.detail}`);
    },
    clearCache: () => undefined,
  };
  const sm = new StageManager({ environments, feedback: {}, setBlockDesign: () => undefined, quality: () => quality } as unknown as RenderSystem);
  return {
    sm,
    /** What came on screen, in order: "world detail". */
    screen,
    /** The builds that were started, in order. */
    built: () => pending.map((p) => p.label),
    finish: async (index: number) => {
      pending[index]!.finish();
      await flush();
    },
    setQuality: (next: QualityInfo) => (quality = next),
  };
}

describe('a change of the quality settings', () => {
  it('builds the world on screen again, which stays there until the new one is ready', async () => {
    const w = withQuality();
    void w.sm.show('mirror-flats');
    await flush();
    await w.finish(0);
    expect(w.sm.isShown('mirror-flats')).toBe(true);

    w.setQuality(ULTRA);
    expect(w.sm.isShown('mirror-flats')).toBe(false);
    void w.sm.rebuild();
    await flush();
    expect(w.built()).toEqual(['mirror-flats high', 'mirror-flats ultra']);
    expect(w.sm.activeId).toBe('mirror-flats');
    expect(w.screen).toEqual(['mirror-flats high']);
    await w.finish(1);
    expect(w.screen).toEqual(['mirror-flats high', 'mirror-flats ultra']);
    expect(w.sm.isShown('mirror-flats')).toBe(true);
  });

  it('does not send a game started right after it back to the world before', async () => {
    const w = withQuality();
    void w.sm.show('mirror-flats');
    await flush();
    await w.finish(0);

    // The settings change, a game starts at once, and only then the rebuild is due.
    w.setQuality(ULTRA);
    const started = w.sm.show('golden-steppe');
    await flush();
    void w.sm.rebuild();
    await flush();
    expect(w.built()).toEqual(['mirror-flats high', 'golden-steppe ultra']);
    await w.finish(1);
    expect(await started).toBe(true);
    expect(w.sm.activeId).toBe('golden-steppe');
    expect(w.screen).toEqual(['mirror-flats high', 'golden-steppe ultra']);
  });

  it('builds a world that was still on its way once more, and the game waits for that one', async () => {
    const w = withQuality();
    const started = w.sm.show('golden-steppe');
    await flush();
    w.setQuality(ULTRA);
    void w.sm.rebuild();
    await w.finish(0);
    // The first build came back disposed: it never reaches the screen.
    expect(w.screen).toEqual([]);
    expect(w.built()).toEqual(['golden-steppe high', 'golden-steppe ultra']);
    await w.finish(1);
    expect(await started).toBe(true);
    expect(w.screen).toEqual(['golden-steppe ultra']);
  });

  it('that is taken back before the rebuild is due builds nothing', async () => {
    const w = withQuality();
    void w.sm.show('mirror-flats');
    await flush();
    await w.finish(0);
    w.setQuality(ULTRA);
    w.setQuality(HIGH);
    await w.sm.rebuild();
    expect(w.built()).toEqual(['mirror-flats high']);
  });
});

/** A manager over a stand-in for EnvironmentHost that builds a world in three steps, pausing before each as the host does. */
function inSteps() {
  /** The steps taken, in order: "world step". */
  const steps: string[] = [];
  /** What happens while a step is being taken. */
  let during: ((step: number) => void) | null = null;
  const screen: string[] = [];
  const environments = {
    current: null as FakeWorld | null,
    prepare: async (manifest: { id: string }, _assets: unknown, quality: QualityInfo, onProgress: (f: number) => void, pause: () => Promise<void>) => {
      for (const step of [1, 2, 3]) {
        await pause();
        steps.push(`${manifest.id} ${step}`);
        onProgress(step / 3);
        during?.(step);
      }
      return { id: manifest.id, ctx: { quality }, disposed: false };
    },
    activate: (env: FakeWorld) => {
      environments.current = env;
      screen.push(env.id);
    },
  };
  const sm = new StageManager({ environments, feedback: {}, setBlockDesign: () => undefined, quality: () => HIGH } as unknown as RenderSystem);
  /** A picture comes over the world during this step. */
  const coverDuring = (step: number) => (during = (n) => void (n === step && sm.hold(true)));
  return { sm, steps, screen, coverDuring };
}

describe('builds under a still picture', () => {
  it('wait between two steps, and go on when the picture has gone', async () => {
    const { sm, steps, screen, coverDuring } = inSteps();
    coverDuring(1);
    const shown = sm.show('mirror-flats');
    await vi.waitFor(() => expect(steps).toEqual(['mirror-flats 1']));
    await new Promise((r) => setTimeout(r, 40));
    expect(steps).toEqual(['mirror-flats 1']);
    expect(screen).toEqual([]);

    sm.hold(false);
    expect(await shown).toBe(true);
    expect(steps).toEqual(['mirror-flats 1', 'mirror-flats 2', 'mirror-flats 3']);
    expect(screen).toEqual(['mirror-flats']);
  });

  it('do not go on when one menu gives way to another (the picture goes and comes in one go)', async () => {
    const { sm, steps } = inSteps();
    sm.hold(true);
    void sm.show('mirror-flats');
    await new Promise((r) => setTimeout(r, 20));
    sm.hold(false);
    sm.hold(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(steps).toEqual([]);
  });

  it('are given up when a game starts in another world, which does not have to share the machine with them', async () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { sm, steps, screen } = inSteps();
    sm.hold(true);
    const menuWorld = sm.show('mirror-flats');
    await new Promise((r) => setTimeout(r, 20));
    // As the shell does: the loading screen lets builds go on, and the game asks for its world.
    sm.hold(false);
    const game = sm.show('golden-steppe');
    expect(await game).toBe(true);
    expect(await menuWorld).toBe(false);
    expect(steps).toEqual(['golden-steppe 1', 'golden-steppe 2', 'golden-steppe 3']);
    expect(screen).toEqual(['golden-steppe']);
    expect(sm.activeId).toBe('golden-steppe');
    expect(complaint).not.toHaveBeenCalled();
    // It can be asked for again, and is built from the start.
    expect(await sm.show('mirror-flats')).toBe(true);
    expect(steps.slice(3)).toEqual(['mirror-flats 1', 'mirror-flats 2', 'mirror-flats 3']);
    complaint.mockRestore();
  });

  it('go on for a game in the same world, whose loading bar starts where the build stands', async () => {
    const { sm, steps, coverDuring } = inSteps();
    coverDuring(2);
    void sm.show('mirror-flats');
    await vi.waitFor(() => expect(steps).toEqual(['mirror-flats 1', 'mirror-flats 2']));
    await new Promise((r) => setTimeout(r, 40));
    expect(steps).toEqual(['mirror-flats 1', 'mirror-flats 2']);
    sm.hold(false);
    const seen: number[] = [];
    expect(await sm.show('mirror-flats', { onProgress: (f) => seen.push(f) })).toBe(true);
    expect(steps).toEqual(['mirror-flats 1', 'mirror-flats 2', 'mirror-flats 3']);
    expect(seen[0]).toBeCloseTo(0.08 + (2 / 3) * 0.92);
    expect(seen.at(-1)).toBeCloseTo(1);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  });
});
