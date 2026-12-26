import { BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Mesh, type Texture } from 'three/webgpu';
import type { EnvironmentContext } from '@prismfall/sdk';

const loader = new TextureLoader();

/** A picture of the level, its first row at the top: `color` ones are colours, the others are numbers. `fine`: looked at from aslant. `tiled`: it goes on beyond its edges. */
export async function picture(ctx: EnvironmentContext, name: string, o: { readonly color?: boolean; readonly plain?: boolean; readonly tiled?: boolean; readonly fine?: number } = {}): Promise<Texture> {
  const file = `textures/${name}.webp`;
  const url = ctx.assets.url(file);
  if (!url) throw new Error(`${file} is missing: node scripts/build-giza.ts`);
  const map = await loader.loadAsync(url);
  map.colorSpace = o.color ? SRGBColorSpace : NoColorSpace;
  map.flipY = false;
  map.generateMipmaps = !o.plain;
  map.minFilter = o.plain ? LinearFilter : LinearMipmapLinearFilter;
  if (o.tiled) [map.wrapS, map.wrapT] = [RepeatWrapping, RepeatWrapping];
  map.anisotropy = o.fine ?? 1;
  map.needsUpdate = true;
  return map;
}

/** Numbers written small in the file, read as they are meant, and moved to where they lie in the model. */
export function shapeOf(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const own = new BufferGeometry();
  for (const [key, a] of Object.entries(mesh.geometry.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    own.setAttribute(key, new BufferAttribute(out, a.itemSize));
  }
  own.setIndex(mesh.geometry.getIndex());
  // Only its place and size: the ways it faces are not packed with them.
  (own.getAttribute('position') as BufferAttribute).applyMatrix4(mesh.matrixWorld);
  return own;
}
