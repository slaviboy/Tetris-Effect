import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, TextureLoader, type Texture, type Wrapping } from 'three/webgpu';
import type { EnvironmentContext } from '@prismfall/sdk';

/** A picture from this world's folder, with mipmaps; one grey-green point where there is none (tests). The caller disposes it. */
export async function picture(ctx: EnvironmentContext, src: string, o: { readonly colour?: boolean; readonly wrap?: Wrapping } = {}): Promise<Texture> {
  const url = ctx.assets.url(src);
  const t = url ? await new TextureLoader().loadAsync(url) : new DataTexture(new Uint8Array([128, 140, 120, 255]), 1, 1);
  if (o.colour) t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = o.wrap ?? ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
