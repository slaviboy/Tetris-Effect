/** Where everything is: the plain numbers that shaders, layers and tests share. */

/** Where the game's camera stands; the board is 10 wide and 20 high around the origin. */
export const EYE = { x: 0, y: 1.5, z: 31 } as const;
/** Height of the plain. */
export const PLAIN = -14.5;
/** Height of the storm's wall over the plain. */
export const WALL = 300;
/** Where the wind goes: out of the storm on the right, past the board, to the left behind the viewer. Along the ground, one unit long. */
export const WIND = (() => {
  const [x, z] = [-0.8, 0.6];
  const l = Math.hypot(x, z);
  return { x: x / l, z: z / l } as const;
})();
