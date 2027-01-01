import { describe, expect, it } from 'vitest';
import { InstancedInterleavedBuffer } from 'three/webgpu';
import { BLOCK_STRIDE, LANDING, createBlockMaterial, landingLightAt } from './blockMaterial';
import { EXTRAS } from '../../progress/extras';
import { BLOCK_DESIGNS } from './blockDesigns';
import { BLOCK_PRESETS, resolveBlockPreset } from './blockPresets';

describe('the light of a landing', () => {
  it('is a swell, never a flash: nothing of it is there in the first frame, and it peaks a moment later', () => {
    expect(landingLightAt(0, 0)).toBe(0);
    const peak = Math.max(...Array.from({ length: 200 }, (_, i) => landingLightAt(0, i / 200)));
    // One frame in (60 Hz, and at 144 Hz) the piece holds only a sliver of what it will.
    expect(landingLightAt(0, 1 / 60)).toBeLessThan(peak * 0.1);
    expect(landingLightAt(0, 1 / 144)).toBeLessThan(peak * 0.02);
    const at = Array.from({ length: 200 }, (_, i) => landingLightAt(0, i / 200)).indexOf(peak) / 200;
    expect(at).toBeGreaterThan(0.06);
    expect(at).toBeLessThan(0.2);
    expect(peak).toBeGreaterThan(0.6);
    expect(peak).toBeLessThanOrEqual(1);
  });

  it('drains in about a second', () => {
    const peak = landingLightAt(0, LANDING.rise);
    expect(landingLightAt(0, 0.4)).toBeGreaterThan(peak * 0.35);
    expect(landingLightAt(0, 1.2)).toBeLessThan(peak * 0.08);
    expect(landingLightAt(0, 3)).toBeLessThan(0.001);
  });

  it('spills into the blocks around the piece and is gone a few cells away; it arrives there a little late', () => {
    const at = (d: number): number => landingLightAt(d, 0.25);
    expect(at(1)).toBeGreaterThan(at(0) * 0.7);
    expect(at(2)).toBeGreaterThan(at(0) * 0.4);
    expect(at(2)).toBeLessThan(at(1));
    expect(at(4)).toBeLessThan(at(0) * 0.2);
    expect(at(6)).toBeLessThan(at(0) * 0.02);
    expect(at(8)).toBeLessThan(0.001);
    // The light travels: three cells out it has not arrived when the piece already glows.
    expect(landingLightAt(3, 0.05)).toBe(0);
    expect(landingLightAt(0, 0.05)).toBeGreaterThan(0);
  });

  it('scales with the strength of the landing', () => {
    expect(landingLightAt(1, 0.2, 0.5)).toBeCloseTo(landingLightAt(1, 0.2, 1) / 2);
  });
});

describe('blocks that hold light', () => {
  const buffer = (): InstancedInterleavedBuffer => new InstancedInterleavedBuffer(new Float32Array(4 * BLOCK_STRIDE), BLOCK_STRIDE, 1);

  it('lit glass takes the light of a landing and stands in a well of light; the other designs keep their own ways', () => {
    // Designs that are earned hold the light of a landing too, each as its stuff does (earnedSurfaces.ts).
    const earned = BLOCK_DESIGNS.filter((d) => EXTRAS.some((e) => e.kind === 'blocks' && e.item === d.id)).map((d) => d.material);
    for (const id of earned) expect(resolveBlockPreset(id).landing, id).toBe(1);
    // The jelly is the same glass, only soft.
    for (const id of ['litGlass', 'litJelly'] as const) {
      expect(BLOCK_PRESETS[id].landing).toBe(1);
      expect(BLOCK_PRESETS[id].well).toBe('light');
    }
    for (const [id, preset] of Object.entries(BLOCK_PRESETS)) {
      if (id === 'litGlass' || id === 'litJelly' || (earned as readonly string[]).includes(id)) continue;
      expect((preset as { landing?: number }).landing ?? 0, id).toBe(0);
      expect((preset as { well?: string }).well, id).toBeUndefined();
    }
  });

  it('builds the block material for a surface that holds light and for ones that do not', () => {
    for (const id of ['litGlass', 'desertSandstone', 'prism']) {
      const handle = createBlockMaterial(buffer(), resolveBlockPreset(id));
      expect(handle.spill.value).toBe(1);
      handle.material.dispose();
    }
  });

  it('builds every surface for hexagons and triangles as well', () => {
    for (const grid of ['hexagon', 'triangle'] as const) {
      for (const id of Object.keys(BLOCK_PRESETS)) {
        const handle = createBlockMaterial(buffer(), resolveBlockPreset(id), grid);
        expect([handle.grid, handle.surface], id).toEqual([grid, resolveBlockPreset(id).surface]);
        handle.material.dispose();
      }
    }
  });
});
