import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, ClampToEdgeWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import type { EnvironmentContext } from '@game/sdk';

const loader = new TextureLoader();

/** A picture of the level, its first row at the top: `color` ones are colours, the others are numbers. `plain`: without smaller copies. `round`: it goes once round the viewer. */
export async function picture(ctx: EnvironmentContext, name: string, o: { readonly color?: boolean; readonly plain?: boolean; readonly round?: boolean; readonly fine?: number } = {}): Promise<Texture> {
  const file = `textures/${name}.webp`;
  const url = ctx.assets.url(file);
  if (!url) throw new Error(`${file} is missing: node scripts/build-crater.ts`);
  const map = await loader.loadAsync(url);
  map.colorSpace = o.color ? SRGBColorSpace : NoColorSpace;
  map.flipY = false;
  map.wrapS = o.round ? RepeatWrapping : ClampToEdgeWrapping;
  map.generateMipmaps = !o.plain;
  map.minFilter = o.plain ? LinearFilter : LinearMipmapLinearFilter;
  map.anisotropy = o.fine ?? 1;
  map.needsUpdate = true;
  return map;
}
