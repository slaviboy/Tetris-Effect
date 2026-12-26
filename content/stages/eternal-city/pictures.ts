import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import type { EnvironmentContext } from '@prismfall/sdk';

const loader = new TextureLoader();

/** A picture of the level, its first row at the top: `color` ones are colours, the others are numbers. `fine`: looked at from aslant. */
export async function picture(ctx: EnvironmentContext, name: string, o: { readonly color?: boolean; readonly plain?: boolean; readonly fine?: number } = {}): Promise<Texture> {
  const file = `textures/${name}.webp`;
  const url = ctx.assets.url(file);
  if (!url) throw new Error(`${file} is missing: node scripts/build-city.ts`);
  const map = await loader.loadAsync(url);
  map.colorSpace = o.color ? SRGBColorSpace : NoColorSpace;
  map.flipY = false;
  map.generateMipmaps = !o.plain;
  map.minFilter = o.plain ? LinearFilter : LinearMipmapLinearFilter;
  map.anisotropy = o.fine ?? 1;
  map.needsUpdate = true;
  return map;
}
