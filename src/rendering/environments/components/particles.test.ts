import { describe, expect, it } from 'vitest';
import { Scene, type SpriteNodeMaterial, type Sprite } from 'three/webgpu';
import type { EnvironmentContext } from '../../../sdk/types';
import { frameUniforms } from '../../shaders/uniforms';
import { particlesComponent } from './particles';

const context = {
  stageId: 'test',
  scene: new Scene(),
  quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, objects: 'dots' },
  uniforms: frameUniforms,
  assets: {},
  bursts: {},
  palette: {},
  ground: { height: () => 0, provide: () => undefined, surface: () => 0, setWaterLevel: () => undefined },
  sounds: { emit: () => undefined },
} as unknown as EnvironmentContext;

async function material(params: object): Promise<SpriteNodeMaterial> {
  const component = await particlesComponent.create(context, particlesComponent.schema.parse({ count: 100, ...params }));
  let found: SpriteNodeMaterial | null = null;
  component.object.traverse((o) => {
    if ((o as Sprite).isSprite) found = (o as Sprite).material as unknown as SpriteNodeMaterial;
  });
  return found!;
}
/** Every node of a graph. */
const nodes = (root: unknown): number => {
  let n = 0;
  (root as { traverse(f: () => void): void } | null)?.traverse(() => n++);
  return n;
};

describe('plain particles carried by currents (SDK 1.10)', () => {
  it('drift as they always have unless asked', async () => {
    const plain = await material({});
    const still = await material({ flow: { strength: 0, scale: 5, streak: 1 } });
    expect(nodes(still.positionNode)).toBe(nodes(plain.positionNode));
    expect(still.rotationNode).toBeNull();
    expect(nodes(still.scaleNode)).toBe(nodes(plain.scaleNode));
  });

  it('follow the currents, and draw out along their way with a streak', async () => {
    const plain = await material({});
    const carried = await material({ flow: { strength: 3 } });
    expect(nodes(carried.positionNode)).toBeGreaterThan(nodes(plain.positionNode));
    expect(carried.rotationNode).toBeNull();
    const drawn = await material({ flow: { strength: 3, streak: 0.4 } });
    expect(drawn.rotationNode).not.toBeNull();
    expect(nodes(drawn.scaleNode)).toBeGreaterThan(nodes(carried.scaleNode));
    // Rain has a way of its own to be drawn out.
    expect((await material({ shape: 'streak', flow: { strength: 3, streak: 0.4 } })).rotationNode).toBeNull();
  });
});
