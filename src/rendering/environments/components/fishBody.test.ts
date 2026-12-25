import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, Scene, type InstancedBufferGeometry, type MeshBasicNodeMaterial } from 'three/webgpu';
import type { EnvFrame, EnvironmentContext } from '../../../sdk/types';
import { frameUniforms } from '../../shaders/uniforms';
import { fishBody, shoalOf } from './fishBody';
import { fishSchoolComponent } from './fishSchool';
import { glowSchoolComponent } from './glowSchool';

/** A file as scripts/fish-model.ts writes it: packed in half its size, with three bodies. */
function file(): Group {
  const scene = new Group();
  for (const [name, along] of [['near', 6], ['middle', 3], ['far', 1]] as const) {
    const node = new Group();
    node.name = name;
    const g = new BoxGeometry(0.1, 0.2, 0.5, 1, 1, along);
    const at = g.getAttribute('position');
    const fish = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) fish.set([at.getZ(i) + 0.5, i % 5 === 0 ? 1 : 0, Math.sign(at.getY(i))], i * 3);
    g.setAttribute('_fish', new BufferAttribute(fish, 3));
    const mesh = new Mesh(g, new MeshStandardMaterial());
    mesh.scale.setScalar(2);
    node.add(mesh);
    scene.add(node);
  }
  return scene;
}

function context(objects: 'solid' | 'dots', detail: 'low' | 'high' = 'high') {
  const held: string[] = [];
  const ctx = {
    stageId: 'test',
    scene: new Scene(),
    quality: { detail, particles: 1, reflections: 'off', reducedMotion: false, objects },
    uniforms: frameUniforms,
    assets: { url: () => null, loadGLTF: (src: string) => (held.push(src), Promise.resolve({ scene: file() })), release: (src: string) => held.splice(held.indexOf(src), 1) },
  } as unknown as EnvironmentContext;
  return { ctx, held };
}
const frame = { time: 1, dt: 1 / 60, game: { progress: 1 } } as unknown as EnvFrame;

describe('the body of a scanned fish', () => {
  it('is taken out of its file in its own size, with what each corner belongs to', () => {
    const body = fishBody(file(), 'near');
    body.geometry.computeBoundingBox();
    expect(body.geometry.boundingBox!.max.z).toBeCloseTo(0.5);
    expect(body.geometry.getAttribute('fish').itemSize).toBe(4);
    expect(body.geometry.getIndex()!.count / 3).toBeGreaterThan(fishBody(file(), 'far').geometry.getIndex()!.count / 3);
    expect(() => fishBody(new Group())).toThrow(/fish-model/);
  });

  it('is shared by all of a shoal, each with numbers of its own', () => {
    const body = fishBody(file());
    const shoal = shoalOf(body, 3, { own: { data: Float32Array.of(1, 2, 3), size: 1 } });
    expect(shoal.instanceCount).toBe(3);
    expect(shoal.getAttribute('position')).toBe(body.geometry.getAttribute('position'));
    expect(shoal.getAttribute('own').getX(2)).toBe(3);
  });
});

describe('the shoals', () => {
  const school = { kind: 'school', center: [0, 0, -40] };

  it('of glowing fish are streaks in dots, and the scan of a fish where things are drawn solid', async () => {
    const params = glowSchoolComponent.schema.parse({ count: 40, motion: school, solid: { src: '/content/x.glb' } });
    const dots = context('dots');
    const streaks = await glowSchoolComponent.create(dots.ctx, params);
    expect(streaks.object.name).toBe('glow-school:particles');
    expect(dots.held).toHaveLength(0);
    const solid = context('solid');
    const fish = await glowSchoolComponent.create(solid.ctx, params);
    const mesh = fish.object as Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
    expect(mesh.name).toBe('glow-school');
    expect(mesh.geometry.instanceCount).toBe(40);
    expect(mesh.material.transparent).toBe(false);
    expect(mesh.material.depthWrite).toBe(true);
    fish.update!(frame);
    expect(mesh.visible).toBe(true);
    fish.dispose();
    expect(solid.held).toHaveLength(0);
    // Without a scan of its own a school keeps its streaks.
    const bare = await glowSchoolComponent.create(solid.ctx, glowSchoolComponent.schema.parse({ count: 40, motion: school }));
    expect(bare.object.name).toBe('glow-school:particles');
  });

  it('of silver fish take the scan in either setting, a lighter one at low detail', async () => {
    const params = fishSchoolComponent.schema.parse({ count: 30, src: '/content/x.glb', schools: [{ center: [0, 0, -40] }] });
    const high = context('dots');
    const a = await fishSchoolComponent.create(high.ctx, params);
    const b = await fishSchoolComponent.create(context('solid', 'low').ctx, params);
    const triangles = (o: unknown): number => (o as Mesh).geometry.getIndex()!.count / 3;
    expect(triangles(a.object)).toBeGreaterThan(triangles(b.object));
    a.update!(frame);
    a.dispose();
    expect(high.held).toHaveLength(0);
  });
});
