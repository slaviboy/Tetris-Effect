import { assetCache } from '../rendering/assets/AssetCache';
import { sameQuality } from '../rendering/environments/quality';
import type { StageEnvironment } from '../rendering/environments/StageEnvironment';
import type { RenderSystem } from '../rendering/renderer/RenderSystem';
import { perfStore } from '../rendering/renderer/perfStore';
import type { QualityInfo, StageAssets } from '../sdk/types';
import { availableStages, getStage, loadStageModule, readDataFile, resolveAsset, type StageInfo } from './registry';

export interface ShowOptions {
  /** Crossfade length in seconds (0 = cut). */
  readonly transition?: number;
  readonly onProgress?: (fraction: number) => void;
}

/** How a build is getting on. */
interface Work {
  /** How far it is (0..1), and everyone who wants to know. */
  progress: number;
  readonly listeners: ((fraction: number) => void)[];
  /** It has been on hold (see StageManager.hold). */
  waited: boolean;
}

/** A world being built, or built already. */
interface Build {
  /** The quality settings it is made for. */
  readonly quality: QualityInfo;
  readonly work: Work;
  readonly task: Promise<StageEnvironment>;
  /** The finished world, null until then (to notice one disposed since). */
  env: StageEnvironment | null;
}

/** Why a build that was waiting stopped: by the time it could go on, another world was wanted. */
class GivenUp extends Error {}

/**
 * Loads stages on demand (module, assets, environment build, shader warm-up), switches between
 * them, preloads upcoming ones and unloads the rest. Rendering details live in EnvironmentHost.
 */
export class StageManager {
  /** The newest build of each world, by stage id. */
  private readonly builds = new Map<string, Build>();
  /** The world asked for last, by show or preview: the only one that may take the screen. */
  private wanted: string | null = null;
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set while builds have to wait (see hold). */
  private held: { readonly promise: Promise<void>; readonly open: () => void } | null = null;
  activeId: string | null = null;
  /** Called when a stage becomes active (music BPM, palette, effects). */
  onActivate: ((info: StageInfo) => void) | null = null;
  lastError: string | null = null;

  constructor(private readonly render: RenderSystem) {}

  stages(): StageInfo[] {
    return availableStages();
  }

  private assetsFor(info: StageInfo, work: Work): StageAssets {
    const resolve = (rel: string): string | null => (rel.startsWith('/content/') ? resolveAsset('', rel) : resolveAsset(info.dir, rel));
    return {
      url: resolve,
      loadGLTF: async (rel) => {
        const url = resolve(rel);
        if (!url) throw new Error(`asset ${rel} not found in ${info.id}`);
        const gltf = await assetCache.load(url);
        // What a layer makes of its model is the longest part of many a build: that waits as well.
        await this.pause(work);
        return gltf;
      },
      release: (rel) => {
        const url = resolve(rel);
        if (url) assetCache.release(url);
      },
      json: (rel) => readDataFile(info.dir, rel),
    };
  }

  /**
   * Makes builds wait between their steps, or lets them go on. Building a world takes seconds and
   * holds the page up for tenths of a second at a time, so it does not go with a menu that has to
   * stay smooth: while a still picture covers the world, nothing is built under it.
   */
  hold(on: boolean): void {
    if (on === (this.held !== null)) return;
    if (on) {
      let open!: () => void;
      const promise = new Promise<void>((resolve) => (open = resolve));
      this.held = { promise, open };
    } else {
      this.held?.open();
      this.held = null;
    }
  }

  /** Between two steps of a build: the page answers input and draws, and a build on hold waits. */
  private async pause(work: Work): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    while (this.held) {
      work.waited = true;
      await this.held.promise;
    }
  }

  /** Builds (or returns the cached) environment for a stage, for the quality settings as they are now, without showing it. */
  prepare(id: string, onProgress?: (fraction: number) => void): Promise<StageEnvironment> {
    const quality = this.render.quality();
    const existing = this.builds.get(id);
    // One made for other quality settings, or evicted since (it is disposed then), is built again.
    if (existing && !existing.env?.disposed && sameQuality(existing.quality, quality)) {
      if (onProgress && !existing.env) {
        existing.work.listeners.push(onProgress);
        onProgress(existing.work.progress);
      }
      return existing.task;
    }
    this.builds.delete(id);
    const info = getStage(id);
    if (!info || !info.manifest || !info.available) return Promise.reject(new Error(info ? info.errors.join('; ') : `unknown stage ${id}`));
    const manifest = info.manifest;
    const started = performance.now();
    const work: Work = { progress: 0, listeners: onProgress ? [onProgress] : [], waited: false };
    const report = (fraction: number): void => {
      work.progress = fraction;
      for (const listener of work.listeners) listener(fraction);
    };
    const step = async (): Promise<void> => {
      await this.pause(work);
      // By the time it can go on, the player may have chosen another world: it does not slow that one down.
      if (work.waited && this.wanted !== id) throw new GivenUp(id);
    };
    const task = (async () => {
      await loadStageModule(info);
      report(0.08);
      const buildStart = performance.now();
      const env = await this.render.environments.prepare(manifest, this.assetsFor(info, work), quality, (f) => report(0.08 + f * 0.92), step);
      const total = performance.now() - started;
      perfStore.setState({ stageLoadMs: total, stageCompileMs: performance.now() - buildStart });
      return env;
    })();
    const build: Build = { quality, work, task, env: null };
    this.builds.set(id, build);
    task.then(
      (env) => (build.env = env),
      () => {
        if (this.builds.get(id) === build) this.builds.delete(id);
      },
    );
    return task;
  }

  /** Shows a stage (loading it first if needed). Falls back to the neutral backdrop on failure. */
  async show(id: string, options: ShowOptions = {}): Promise<boolean> {
    const info = getStage(id);
    if (!info?.manifest) return false;
    // This is now the newest request: it supersedes a preview still loading or still waiting on
    // its timer. (Otherwise a game started while the menu's preview loaded was dropped whenever
    // its own world loaded first, and the game ran in the previewed world.)
    this.wanted = id;
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    try {
      let env = await this.prepare(id, options.onProgress);
      // The quality settings changed while it was being built: once more, as they are now.
      while (env.disposed && this.wanted === id) env = await this.prepare(id, options.onProgress);
      // A newer request may have superseded this one while loading.
      if (this.wanted !== id) return false;
      this.render.environments.activate(env, options.transition ?? 2.5, (geometry) => void this.render.setBlockDesign(geometry));
      this.render.feedback.palette = info.manifest.palette;
      this.render.feedback.lineClearEffect = { effect: info.manifest.effects.lineClear.effect, params: info.manifest.effects.lineClear.params };
      this.activeId = id;
      this.lastError = null;
      this.onActivate?.(info);
      // Forget the worlds the cache has dropped since (it keeps the one on screen plus one).
      for (const [key, build] of this.builds) if (build.env?.disposed) this.builds.delete(key);
      return true;
    } catch (err) {
      if (err instanceof GivenUp) return false;
      // What is on screen stays there, and is the one a change of quality builds again.
      if (this.wanted === id) this.wanted = this.activeId;
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error(`[stages] failed to load "${id}"`, err);
      return false;
    }
  }

  /** Whether a stage is on screen, built for the quality settings as they are now. */
  isShown(id: string): boolean {
    const env = this.render.environments.current;
    return this.activeId === id && env !== null && sameQuality(env.ctx.quality, this.render.quality());
  }

  /** Debounced preview (stage select): only the last requested stage is shown. */
  preview(id: string, delayMs = 250, transition = 1.2): void {
    this.wanted = id;
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => {
      if (this.wanted === id) void this.show(id, { transition });
    }, delayMs);
  }

  /** Starts loading a stage in the background (e.g. the next Voyage leg). */
  preload(id: string): void {
    void this.prepare(id).catch(() => undefined);
  }

  /**
   * The quality settings changed: the world on screen is built again with them, off-scene, and
   * takes over when it is ready. A world still on its way there (a game started right after the
   * change) sees to that by itself, and must not be sent back to the one it is leaving.
   */
  async rebuild(): Promise<void> {
    this.render.environments.clearCache();
    const id = this.activeId;
    if (id !== null && this.wanted === id && !this.isShown(id)) await this.show(id, { transition: 0.6 });
  }
}
