import { describe, expect, it } from 'vitest';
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

const HIGH: QualityInfo = { detail: 'high', particles: 1, reflections: 'low', reducedMotion: false };
const ULTRA: QualityInfo = { detail: 'ultra', particles: 1.5, reflections: 'high', reducedMotion: false };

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
