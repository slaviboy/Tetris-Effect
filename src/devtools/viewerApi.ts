/**
 * What `scripts/view-world.ts` asks of the page it opens (`worldViewer.ts`). Types only, apart from
 * the page itself, so that the script is checked without the browser's code.
 */

export interface ViewerState {
  /** Progress of the run, 0..1; null shows the world as the menus do (full light, no game). */
  readonly progress: number | null;
  /** The board, its blocks and its effects are drawn. */
  readonly board: boolean;
  /** Rows of blocks already standing. */
  readonly stack: number;
  readonly section?: string;
}

/** A review camera: parked beside one object of a layer, moving with it, or at a fixed place. */
export interface CloseUp {
  readonly layer?: string;
  /** Which object of the layer (its children in order). */
  readonly child?: number;
  /** From the object: to its right, up, and ahead of it (its heading is the way it travels). */
  readonly offset?: readonly [number, number, number];
  readonly look?: readonly [number, number, number];
  /** Measure from the middle of its body (as it is when the camera arrives) instead of its feet. */
  readonly centre?: boolean;
  readonly position?: readonly [number, number, number];
  readonly target?: readonly [number, number, number];
  readonly fov: number;
}

export interface Viewer {
  /** Another game: a mode as it is played, with the bot at the keys, one piece every `pace` seconds. */
  mode(id: string, variantId: string | undefined, seed: number, pace: number, progress: number): void;
  /** The well and the pieces of a mode for the shots that are no game: hexagons and triangles. */
  well(id: string): void;
  /**
   * Plays on until an event of this type (and, for modifiers, bonuses and abilities, of this id) was
   * just drawn. False when `seconds` of the game went by without one.
   */
  until(type: string, id: string | undefined, seconds: number): Promise<boolean>;
  /** Draws the blocks in this design (a BLOCK_DESIGNS id), or in the world's own (''). */
  blocks(design: string): void;
  /** A tidy pile with every piece in it, one that comes down on it now, and one in the air. */
  sample(): Promise<void>;
  /** Presses a key of the game, as the player would. */
  press(action: string): void;
  camera(close: CloseUp | null): void;
  /** Where one object of a layer stands and how large its body is now (its skinned vertices), world units. */
  where(layer: string, child: number): { at: number[]; min: number[]; max: number[] } | null;
  open(id: string, options: { webgl2: boolean; detail?: 'low' | 'medium' | 'high' | 'ultra'; reducedMotion?: boolean; dots?: boolean; bare?: boolean }): Promise<{ backend: string; warnings: string[]; layers: number; buildMs: number }>;
  set(state: ViewerState): void;
  /** Lets `seconds` pass at `hz` frames a second. */
  advance(seconds: number, hz?: number, every?: boolean): Promise<void>;
  /** Calls something of a layer in, as the world's events do: an animal's pass, a clip. */
  call(layer: string, action: string, params: Readonly<Record<string, unknown>>): void;
  /** A piece over a gap of its own shape that lies under blocks, for a player whose drops go through them. */
  gap(): void;
  /**
   * Drops a piece: `clear` lines (1 to 4) with the longest piece into a prepared well, or 0 for a plain landing. Below
   * the lines that go are `under` rows with a hole in them, which stay.
   */
  drop(clear: number, under?: number): void;
  stats(): { drawCalls: number; triangles: number; geometries: number; textures: number; frameMs: number };
}
