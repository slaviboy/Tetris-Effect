import { Group, type MRTNode, type Renderer } from 'three/webgpu';
import type { reflector } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { mirrorWorldOnly } from './mirror';

type Mirror = ReturnType<typeof reflector>;

/** Stands in for the renderer: remembers which outputs it was told to draw. */
class Outputs {
  now: MRTNode | null;
  constructor(before: MRTNode | null) {
    this.now = before;
  }
  setMRT(m: MRTNode | null): this {
    this.now = m;
    return this;
  }
  getMRT(): MRTNode | null {
    return this.now;
  }
}

const playfield = (): { scene: Group; board: Group; fx: Group; world: Group } => {
  const scene = new Group();
  const [board, fx, world] = [new Group(), new Group(), new Group()];
  board.name = 'board';
  fx.name = 'fx';
  scene.add(board, fx, world);
  return { scene, board, fx, world };
};

/** three's mirror: no outputs, the mirrored view (`draw`), and the outputs back as they were. */
const mirror = (draw: (r: Outputs) => void): Mirror =>
  ({
    reflector: {
      updateBefore({ renderer }: { renderer: Outputs }): string {
        const before = renderer.getMRT();
        renderer.setMRT(null);
        draw(renderer);
        renderer.setMRT(before);
        return 'drawn';
      },
    },
  }) as unknown as Mirror;

const update = (node: Mirror, renderer: Outputs): unknown => (node.reflector as unknown as { updateBefore(f: { renderer: Renderer }): unknown }).updateBefore({ renderer: renderer as unknown as Renderer });

describe('a mirror of the world alone', () => {
  it('draws the mirrored view to the colour output, without the playfield', () => {
    const { scene, board, fx, world } = playfield();
    const before = {} as MRTNode;
    const renderer = new Outputs(before);
    let seen: { outputs: MRTNode | null; visible: boolean[] } | null = null;
    const node = mirror((r) => (seen = { outputs: r.getMRT(), visible: [board, fx, world].map((o) => o.visible) }));
    mirrorWorldOnly(node, scene);
    expect(update(node, renderer)).toBe('drawn');
    expect(seen!.visible).toEqual([false, false, true]);
    // Not none (a bloom mask would replace the colour), and not the main picture's outputs either.
    expect((seen!.outputs as unknown as { outputNodes: object }).outputNodes).toHaveProperty(['']);
    expect(renderer.now).toBe(before);
    expect([board, fx].map((o) => o.visible)).toEqual([true, true]);
  });

  it('shows what only the mirror has, and leaves out what it has not, also when the lists have grown since', () => {
    const { scene, world } = playfield();
    const [below, above] = [new Group(), new Group()];
    below.visible = false;
    scene.add(below, above);
    const seen: boolean[][] = [];
    const node = mirror(() => seen.push([world, below, above].map((o) => o.visible)));
    const cast = { only: [] as Group[], never: [] as Group[] };
    mirrorWorldOnly(node, scene, undefined, cast);
    update(node, new Outputs(null));
    cast.only.push(below);
    cast.never.push(above);
    update(node, new Outputs(null));
    expect(seen).toEqual([
      [true, false, true],
      [true, true, false],
    ]);
    expect([below.visible, above.visible]).toEqual([false, true]);
  });

  it('gives a pass inside the mirrored view what it asks for: the shadows of a world that is fading out', () => {
    const { scene } = playfield();
    const renderer = new Outputs(null);
    const seen: (MRTNode | null)[] = [];
    const node = mirror((r) => {
      const mirrored = r.getMRT();
      r.setMRT(null);
      seen.push(r.getMRT());
      r.setMRT(mirrored);
      seen.push(r.getMRT());
    });
    mirrorWorldOnly(node, scene);
    update(node, renderer);
    expect(seen[0]).toBeNull();
    expect(seen[1]).not.toBeNull();
  });

  it('leaves the renderer and the playfield as they were when the mirrored view fails', () => {
    const { scene, board } = playfield();
    board.visible = false;
    const renderer = new Outputs(null);
    const own = renderer.setMRT;
    const node = mirror(() => {
      throw new Error('no');
    });
    mirrorWorldOnly(node, scene);
    expect(() => update(node, renderer)).toThrow('no');
    expect(renderer.setMRT).toBe(own);
    expect(board.visible).toBe(false);
  });

  it('keeps the picture of the frame before when it is told to', () => {
    const { scene } = playfield();
    let drawn = 0;
    let frame = 0;
    const node = mirror(() => drawn++);
    mirrorWorldOnly(node, scene, () => frame++ % 2 === 1);
    for (let i = 0; i < 6; i++) update(node, new Outputs(null));
    expect(drawn).toBe(3);
  });
});
