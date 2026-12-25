import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, Scene, Sprite, type InstancedBufferGeometry, type Object3D } from 'three/webgpu';
import { frameUniforms, type EnvFrame, type EnvironmentContext, type QualityInfo } from '@prismfall/sdk';
import { baitBall } from './baitBall';
import stage from './stage.json';

const params = baitBall.schema.parse((stage as unknown as { environment: { layers: { type: string; params: unknown }[] } }).environment.layers.find((l) => l.type === baitBall.type)!.params);

/** A fish as scripts/fish-model.ts writes one, of the simplest kind. */
function fish(): Group {
  const scene = new Group();
  for (const name of ['near', 'middle', 'far']) {
    const node = new Group();
    node.name = name;
    const g = new BoxGeometry(0.1, 0.2, 1);
    const at = g.getAttribute('position');
    g.setAttribute('_fish', new BufferAttribute(new Float32Array(at.count * 3).map((_, i) => (i % 3 === 0 ? at.getZ(Math.floor(i / 3)) + 0.5 : 0)), 3));
    node.add(new Mesh(g, new MeshStandardMaterial()));
    scene.add(node);
  }
  return scene;
}

async function build(quality: Partial<QualityInfo>) {
  let held = 0;
  const ctx = {
    stageId: 'blackwater',
    scene: new Scene(),
    quality: { detail: 'high', particles: 1, reflections: 'off', reducedMotion: false, objects: 'solid', ...quality },
    uniforms: frameUniforms,
    assets: { url: () => null, json: () => null, loadGLTF: () => (held++, Promise.resolve({ scene: fish(), animations: [] })), release: () => held-- },
    ground: { height: () => -20, provide: () => undefined, surface: () => 0, setWaterLevel: () => undefined },
  } as unknown as EnvironmentContext;
  const component = await baitBall.create(ctx, params);
  const drawn: (Mesh | Sprite)[] = [];
  component.object.traverse((o: Object3D) => {
    if (o instanceof Mesh || o instanceof Sprite) drawn.push(o);
  });
  return { component, drawn, held: () => held };
}
const frame = (time: number): EnvFrame => ({ time, dt: 1 / 30, presence: 1, game: { progress: 0.5, daylight: 0 }, music: { active: true, intensity: 0.5 }, levels: { animation: 1 } }) as unknown as EnvFrame;

describe('the bait ball, built', () => {
  it('is thousands of sardines where things are drawn solid: one draw call, no dots, and its file given back', async () => {
    const { component, drawn, held } = await build({});
    expect(drawn).toHaveLength(1);
    const [ball] = drawn as [Mesh<InstancedBufferGeometry>];
    expect(ball).toBeInstanceOf(Mesh);
    expect(ball.name).toBe('baitBall');
    expect(ball.geometry.instanceCount).toBe(Math.round(params.count * params.solid.share));
    expect(Object.keys(ball.geometry.attributes).length).toBeLessThanOrEqual(8);
    for (let i = 0; i < 30; i++) component.update!(frame(i / 30));
    component.setPresence?.(0);
    expect(ball.visible).toBe(false);
    component.dispose();
    expect(held()).toBe(0);
  });

  it('is strokes of light where they are drawn in dots, more of them, and needs no file', async () => {
    const { component, drawn, held } = await build({ objects: 'dots' });
    expect(held()).toBe(0);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toBeInstanceOf(Sprite);
    expect(drawn[0]!.name).toBe('baitBall:particles');
    expect((drawn[0] as Sprite).count).toBe(params.count);
    component.update!(frame(1));
    component.dispose();
  });

  it('is fewer fish on a smaller machine', async () => {
    const low = await build({ detail: 'low', particles: 0.5 });
    expect((low.drawn[0] as Mesh<InstancedBufferGeometry>).geometry.instanceCount).toBeLessThan(params.count * params.solid.share * 0.6);
    low.component.dispose();
  });
});
