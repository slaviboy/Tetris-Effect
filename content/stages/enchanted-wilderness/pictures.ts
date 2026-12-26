import { LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import type { EnvironmentContext } from '@prismfall/sdk';

const loader = new TextureLoader();

/** A picture of the level: `color` ones are colours, the others say which way something faces. `turned`: for models, whose pictures start at their upper edge. */
export async function picture(ctx: EnvironmentContext, name: string, o: { readonly color?: boolean; readonly again?: boolean; readonly turned?: boolean; readonly fine?: number } = {}): Promise<Texture> {
  const file = `textures/${name}.webp`;
  const url = ctx.assets.url(file);
  if (!url) throw new Error(`${file} is missing`);
  const map = await loader.loadAsync(url);
  map.colorSpace = o.color ? SRGBColorSpace : NoColorSpace;
  if (o.again) map.wrapS = map.wrapT = RepeatWrapping;
  if (o.turned) map.flipY = false;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = o.fine ?? 4;
  map.needsUpdate = true;
  return map;
}
