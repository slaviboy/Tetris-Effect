/**
 * Moments that picture and sound share. The rules do everything at once; on the screen one bomb sets
 * off the next, and blocks that lost their footing take a while to come down.
 */

/** Seconds from the first bomb to the `order`-th one it set off. */
export function blastDelay(order: number): number {
  return order * 0.075;
}

/** Fastest free fall of blocks that lost their footing, cells per second squared. */
export const FREE_FALL = 130;

/** Seconds a block takes to fall `rows` freely (the block shader does the same). */
export function freeFallSeconds(rows: number): number {
  return Math.sqrt((2 * Math.max(0, rows)) / FREE_FALL);
}

/** Seconds from the moment a game is won until row `y` of a stack of `height` turns to light: from the bottom up. */
export function winDelay(y: number, height: number): number {
  return 0.14 + y * Math.min(0.11, 0.95 / Math.max(1, height));
}
