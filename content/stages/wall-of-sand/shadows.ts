import type { DataTexture } from 'three/webgpu';
import type { EnvironmentContext, GroundField } from '@prismfall/sdk';
import { coverOf, shadeMap, shadeTexture, type Caster } from './shade';

/**
 * Who throws a shadow on this world's sand. The land asks for the picture when it is built; the palms
 * and the wreck come later and hand in their shapes, and the picture is drawn anew with each of them,
 * all of it while the world is being built.
 */
interface Shades {
  readonly map: DataTexture;
  readonly from: Map<string, readonly Float32Array[]>;
}

const shades = new WeakMap<GroundField, Shades>();

function shadesOf(ctx: EnvironmentContext): Shades {
  let s = shades.get(ctx.ground);
  if (!s) shades.set(ctx.ground, (s = { map: shadeTexture(), from: new Map() }));
  return s;
}

/** The picture of the shadows, for the land. */
export const shadePicture = (ctx: EnvironmentContext): DataTexture => shadesOf(ctx).map;

/** Hands in what throws a shadow, under a name. */
export function castShade(ctx: EnvironmentContext, name: string, casters: readonly Caster[]): void {
  const s = shadesOf(ctx);
  s.from.set(name, coverOf(casters));
  (s.map.image.data as Uint8Array).set(shadeMap([...s.from.values()]));
  s.map.needsUpdate = true;
}

export function dropShade(ctx: EnvironmentContext): void {
  shades.get(ctx.ground)?.map.dispose();
  shades.delete(ctx.ground);
}
