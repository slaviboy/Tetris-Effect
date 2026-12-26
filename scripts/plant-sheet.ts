/**
 * Pictures of whole plants side by side in one file (`tree-cards.ts` draws each of them): their colour with how
 * much of a point they cover, and which way they face with how much of it is leaf. For Enchanted Wilderness'
 * oaks and ferns (`build-wilderness.ts`) and the poplars of Dawn Patrol (`build-bosque.ts`).
 */
import sharp from 'sharp';
import type { Bark, DrawnCard } from './tree-cards.ts';

/** The pictures of a scan whose leaves are cut out of theirs, none larger than `most` points. */
export const cutOut = (files: readonly string[], most: number): Promise<Bark[]> =>
  Promise.all(
    files.map(async (name) => {
      const { data, info } = await sharp(name, { limitInputPixels: false }).ensureAlpha().resize(most, most, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
      const n = info.width * info.height;
      const [rgb, there] = [new Uint8Array(n * 3), new Uint8Array(n)];
      let holes = 0;
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = data[i * 4 + c]!;
        there[i] = data[i * 4 + 3]!;
        if (there[i]! < 128) holes++;
      }
      return { data: rgb, wide: info.width, high: info.height, ...(holes > n * 0.02 ? { there } : {}) };
    }),
  );

/** How much of a drawn plant is leaf at every point, 0..1: leaves have a colour, wood is grey. */
export function leafOf(card: DrawnCard, from = 0.42, over = 0.2): Float32Array {
  const leaf = new Float32Array(card.cover.length);
  for (let i = 0; i < leaf.length; i++) {
    const [r, g, b] = [card.colour[i * 3]!, card.colour[i * 3 + 1]!, card.colour[i * 3 + 2]!];
    leaf[i] = Math.min(1, Math.max(0, ((Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(0.02, Math.max(r, g, b)) - from) / over));
  }
  return leaf;
}

/** A plant in its place on the sheet (points from the left and from the top). */
export interface Cell {
  readonly card: DrawnCard;
  readonly x: number;
  readonly y: number;
  /** Whether a point is a leaf (light shines through it) or wood, 0..1. */
  readonly leaf?: Float32Array;
}

/** The two pictures of a sheet: `paint` in four channels (colour, cover), `facing` in three (right, up, leaf). */
export function sheetOfCells(cells: readonly Cell[], wide: number, high: number): { readonly paint: Buffer; readonly facing: Buffer } {
  const [paint, facing] = [Buffer.alloc(wide * high * 4), Buffer.alloc(wide * high * 3)];
  for (const { card, x, y, leaf } of cells)
    for (let v = 0; v < card.high; v++)
      for (let u = 0; u < card.wide; u++) {
        const [from, to] = [v * card.wide + u, (y + v) * wide + x + u];
        for (let c = 0; c < 3; c++) paint[to * 4 + c] = Math.round(255 * Math.min(1, card.colour[from * 3 + c]!));
        // Never quite nothing: a picture forgets the colour of what cannot be seen, and the rim would go black.
        paint[to * 4 + 3] = Math.max(1, Math.round(255 * card.cover[from]!));
        for (let c = 0; c < 2; c++) facing[to * 3 + c] = Math.round(127.5 + 127.5 * card.facing[from * 3 + c]!);
        facing[to * 3 + 2] = Math.round(255 * (leaf ? leaf[from]! : 1));
      }
  return { paint, facing };
}
