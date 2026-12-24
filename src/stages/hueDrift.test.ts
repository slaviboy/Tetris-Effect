import { describe, expect, it } from 'vitest';
import { Color, Vector3 } from 'three/webgpu';
import { registerBuiltinComponents } from '../rendering/environments/builtins';
import { registerBuiltinEffects } from '../rendering/fx/lineClearEffects';
import { resolveBlockPreset, type BlockMaterialPreset } from '../rendering/materials/blockPresets';
import { discoverStages, resetStageCache } from './registry';

registerBuiltinComponents();
registerBuiltinEffects();
resetStageCache();

/**
 * A world that sets its own `hueDrift` has blocks of one colour, and they must stay in it.
 *
 * Every clear turns the hue of the standing blocks a little (`stackToneAt` in blockMaterial.ts), and
 * a block full of light is drawn in a hotter tone of its colour: the middle one of its three channels
 * is lifted most (`litglass` in blockSurfaces.ts). Near pure red, green or blue the two smaller
 * channels are almost equal, and a drift of one or two degrees decides which of them is the middle
 * one: a red block then lights up orange in one place of the well and pink in the next. So over the
 * whole drift the middle channel of a piece may only ever be one and the same.
 */
const GREY = new Vector3(1, 1, 1).normalize();
/** Mirrors the shader's piece colour, linear light in and out: `turnHue`, then the saturation. */
function toned(piece: Vector3, turn: number, saturation: number): Vector3 {
  const turned = piece
    .clone()
    .multiplyScalar(Math.cos(turn))
    .add(new Vector3().crossVectors(GREY, piece).multiplyScalar(Math.sin(turn)))
    .addScaledVector(GREY, GREY.dot(piece) * (1 - Math.cos(turn)))
    .clampScalar(0, 1);
  const luma = turned.dot(new Vector3(0.2126, 0.7152, 0.0722));
  return new Vector3(luma, luma, luma).lerp(turned, saturation).clampScalar(0, 1);
}
/** A piece's colour as the board writes it for the shader (`BoardView`: linearised once more than its hex asks for). */
function written(hex: string): Vector3 {
  const c = new Color(hex).convertSRGBToLinear();
  return new Vector3(c.r, c.g, c.b);
}
/** The middle one of the three channels, or null while it is no brighter than the lowest (a pure colour). */
function middle(c: Vector3): string | null {
  const [, mid, low] = (['x', 'y', 'z'] as const).map((k) => [k, c[k]] as const).sort((a, b) => b[1] - a[1]);
  return mid![1] - low![1] > 0.0005 ? mid![0] : null;
}
/** The channels that are the middle one somewhere in a drift of `degrees` to either side. */
function middles(hex: string, degrees: number, saturation: number): Set<string> {
  const piece = written(hex);
  const found = new Set<string>();
  for (let k = -40; k <= 40; k++) {
    const m = middle(toned(piece, ((degrees * Math.PI) / 180) * (k / 40), saturation));
    if (m) found.add(m);
  }
  return found;
}

const own = discoverStages().flatMap((s) => {
  const blocks = s.manifest?.blocks;
  if (blocks?.material !== 'litGlass' || !blocks.palette || (blocks.overrides as Partial<BlockMaterialPreset>).hueDrift === undefined) return [];
  return [{ id: s.id, preset: resolveBlockPreset(blocks.material, blocks.overrides as Partial<BlockMaterialPreset>), palette: blocks.palette }];
});

describe('the hue drift of worlds with one colour', () => {
  it('finds them', () => {
    expect(own.length).toBeGreaterThanOrEqual(10);
  });

  it('knows the trap: two degrees are too many for a red, eight are none for a gold', () => {
    expect(middles('#ff3d5a', 2, 1.1).size).toBe(2);
    expect(middles('#ff3d5a', 1.2, 1.1).size).toBe(1);
    expect(middles('#f6d38a', 8, 1.1).size).toBe(1);
  });

  for (const { id, preset, palette } of own) {
    it(`"${id}" keeps every block in its colour, however many lines are cleared`, () => {
      for (const [piece, hex] of Object.entries(palette)) expect([...middles(hex, preset.hueDrift ?? 0, preset.saturation)].length, `${piece} ${hex}`).toBeLessThanOrEqual(1);
    });
  }
});
