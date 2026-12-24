import { Group, PerspectiveCamera, Scene } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createAudioFeatures } from '../../audio/analysis/features';
import { registries } from '../../sdk/registry';
import type { ComponentFactory, GameSignals, QualityInfo, StageAssets } from '../../sdk/types';
import { stageManifestSchema } from '../../stages/schema';
import type { RenderSystem } from '../renderer/RenderSystem';
import { EnvironmentHost } from './EnvironmentHost';

const HIGH: QualityInfo = { detail: 'high', particles: 1, reflections: 'low', reducedMotion: false };
const ULTRA: QualityInfo = { detail: 'ultra', particles: 1.5, reflections: 'high', reducedMotion: false };

/** Lets a build wait until the test says so. */
let gate: Promise<void> = Promise.resolve();
const layer: ComponentFactory<Record<string, never>> = {
  type: 'hostProbe',
  version: 1,
  description: 'a layer that draws nothing',
  schema: z.object({}),
  async create() {
    await gate;
    return { object: new Group(), dispose: () => undefined };
  },
};
registries.components.register(layer as unknown as ComponentFactory);

const manifest = stageManifestSchema.parse({
  schemaVersion: 1,
  id: 'host-test',
  name: 'Test',
  description: '',
  palette: { accent: '#ffffff', secondary: '#ffffff', highlight: '#ffffff', fog: '#000000' },
  lighting: { key: { color: '#ffffff', intensity: 1, azimuth: 0, elevation: 30 }, rim: { color: '#ffffff', intensity: 1 }, ambient: { sky: '#ffffff', ground: '#000000', intensity: 1 }, accents: [] },
  environment: { layers: [{ id: 'a', type: 'hostProbe', params: {} }] },
  music: { bpm: 120 },
});
const assets = {} as StageAssets;
const game: GameSignals = { danger: 0, combo: -1, backToBack: -1, level: 1, clearPulse: 0, progress: 0, heat: 0, clearWave: 0, stackHeight: 0, pieceX: 0 };

/** A host over a renderer that draws nothing, and the quality settings it goes by. */
function setUp() {
  let quality = HIGH;
  const nothing = (): void => undefined;
  const worldRoot = new Group();
  const render = {
    scene: new Scene(),
    worldRoot,
    boardRoot: new Group(),
    backdrop: { group: new Group(), setColors: nothing },
    cameraRig: { camera: new PerspectiveCamera(), transitionTo: nothing },
    lights: { transitionTo: nothing, update: nothing },
    post: { setGrade: nothing },
    board: { setAccent: nothing, preparePreset: () => Promise.resolve() },
    feedback: { stageTransition: nothing },
    worldSignals: { worldStrength: 1, musicFront: nothing },
    setToneMapping: nothing,
    setStageBlocks: nothing,
    precompile: () => Promise.resolve(),
    currentSettings: null,
    presenter: null,
    quality: () => quality,
  } as unknown as RenderSystem;
  const host = new EnvironmentHost(render);
  let time = 0;
  return {
    host,
    worldRoot,
    setQuality: (next: QualityInfo) => (quality = next),
    frame: (dt: number) => {
      time += dt;
      host.update(dt, time, createAudioFeatures(), [], game, false);
    },
  };
}

describe('environment host and the quality settings', () => {
  it('hands a built world out again only for the settings it was built for', async () => {
    const { host, setQuality } = setUp();
    const high = await host.prepare(manifest, assets, HIGH);
    expect(await host.prepare(manifest, assets, HIGH)).toBe(high);
    setQuality(ULTRA);
    const ultra = await host.prepare(manifest, assets, ULTRA);
    expect(ultra).not.toBe(high);
    expect(ultra.ctx.quality.detail).toBe('ultra');
    // The older one was not on screen: it is gone at once.
    expect(high.disposed).toBe(true);
    expect(host.preparedIds).toEqual(['host-test']);
  });

  it('keeps the world on screen until the one built again has taken over, then disposes of it', async () => {
    const { host, worldRoot, setQuality, frame } = setUp();
    const high = await host.prepare(manifest, assets, HIGH);
    host.activate(high, 0);
    frame(0.016);
    setQuality(ULTRA);
    const ultra = await host.prepare(manifest, assets, ULTRA);
    expect(high.disposed).toBe(false);
    expect(host.current).toBe(high);
    host.activate(ultra, 0.6);
    frame(0.3);
    expect(host.activeCount).toBe(2);
    expect(high.disposed).toBe(false);
    frame(0.4);
    expect(host.activeCount).toBe(1);
    expect(high.disposed).toBe(true);
    expect(ultra.disposed).toBe(false);
    expect(ultra.presence).toBe(1);
    expect(worldRoot.children).toEqual([ultra.group]);
  });

  it('gives a build back disposed when the settings changed under it, and keeps the newer one', async () => {
    const { host, worldRoot, setQuality } = setUp();
    let open!: () => void;
    gate = new Promise((resolve) => (open = resolve));
    const slow = host.prepare(manifest, assets, HIGH);
    gate = Promise.resolve();
    setQuality(ULTRA);
    const ultra = await host.prepare(manifest, assets, ULTRA);
    open();
    expect((await slow).disposed).toBe(true);
    expect(ultra.disposed).toBe(false);
    expect(await host.prepare(manifest, assets, ULTRA)).toBe(ultra);
    expect(worldRoot.children).toEqual([]);
  });
});
