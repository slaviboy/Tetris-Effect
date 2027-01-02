import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import type { EnvironmentContext } from '@game/sdk';

const loader = new TextureLoader();

/** A picture of the level, its first row at the top: `color` ones are colours, the others are numbers. `plain`: without smaller copies. */
export async function picture(ctx: EnvironmentContext, name: string, o: { readonly color?: boolean; readonly plain?: boolean } = {}): Promise<Texture> {
  const file = `textures/${name}.webp`;
  const url = ctx.assets.url(file);
  if (!url) throw new Error(`${file} is missing: node scripts/build-skyline.ts`);
  const map = await loader.loadAsync(url);
  map.colorSpace = o.color ? SRGBColorSpace : NoColorSpace;
  map.flipY = false;
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  map.generateMipmaps = !o.plain;
  map.minFilter = o.plain ? LinearFilter : LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}
