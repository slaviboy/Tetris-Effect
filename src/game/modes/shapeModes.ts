import type { GridKind } from '../grid/lattice';
import { SHORT_BAG } from '../grid/latticePieces';
import type { RuleConfig } from '../rules/rules';
import { length, speed } from './options';
import type { ModeDefinition, ModeVariant } from './types';

/** How that is done: it is new to most players, and here they need it. */
const HALF_TURN = 'A, Y (Triangle) on a controller, or a tap with two fingers';
/** Here it is on from the start (`dropsThrough` in the settings). */
const THROUGH = 'A hard drop goes through blocks into a gap that the piece fits: its ghost stands there. The settings can switch that off.';

type Given = Pick<ModeDefinition, 'id' | 'name' | 'tagline' | 'description' | 'difficulty' | 'minutes' | 'tips'> & {
  readonly grid: GridKind;
  readonly rules?: Partial<RuleConfig>;
  /** The first one is what a new player gets. */
  readonly variants: readonly [ModeVariant, ...ModeVariant[]];
};

function shapeMode({ grid, rules, variants, ...rest }: Given): ModeDefinition {
  return {
    ...rest,
    metric: 'score',
    lowerIsBetter: false,
    variants,
    defaultVariant: variants[0].id,
    stageSelectable: true,
    showTimer: true,
    // Three turns are many where a piece stands the wrong way up: here the key for half a turn always works.
    baseRules: { grid, lineClearDelayMs: 220, maxLevel: 15, rotation180: true, ...rules },
    category: 'classic',
    options: [length('full'), speed('calm')],
    look: {},
  };
}

/**
 * The plain rules in wells whose cells are not squares (`src/game/grid`). Sizes and speeds make them as
 * large on the screen as a well of squares, and a line about as much work.
 */
export const SHAPE_MODES: readonly ModeDefinition[] = [
  shapeMode({
    id: 'hexagons',
    name: 'Hexagons',
    tagline: 'Blocks with six sides',
    description: 'Every block is a hexagon, and pieces turn by a sixth at a time. A row runs across the well in a zigzag: fill it from wall to wall and it clears.',
    grid: 'hexagon',
    rules: { boardWidth: 11, linesPerLevel: 10 },
    variants: [{ id: 'standard', label: 'Hexagons', description: 'Seven pieces of three or four hexagons.', rules: {} }],
    difficulty: 3,
    minutes: [4, 10],
    tips: ['The floor has steps: bends of three lie flat in it.', THROUGH, `Half a turn in one go: ${HALF_TURN}.`],
  }),
  shapeMode({
    id: 'triangles',
    name: 'Triangles',
    tagline: 'Blocks with three sides',
    description: 'Every block is a triangle, and pieces turn by a sixth at a time. Fill a row of eight and it clears. The floor then folds over, to fit what stood above.',
    grid: 'triangle',
    // Pieces fall by a whole triangle, which is higher than a square: at two thirds of the speed it looks a little slower than in other modes.
    rules: { boardWidth: 8, visibleRows: 28, spawnRow: 28, linesPerLevel: 10, gravity: { kind: 'guideline', percent: 67 }, lockDelayMs: 800 },
    // On the first day a row was twice as high. Its games have the ids "standard" and "strips", which no rules may use again.
    variants: [
      { id: 'short', label: 'Short pieces', description: 'Straight strips of one to five triangles. The easier way to play.', rules: { pieceSet: 'short', randomizer: { kind: 'bag', pieces: SHORT_BAG } } },
      { id: 'long', label: 'Long pieces', description: 'Three to six triangles, some of them bent. Much harder.', rules: { pieceSet: 'long' } },
    ],
    difficulty: 3,
    minutes: [4, 10],
    tips: [
      'A piece fits where the ground slopes like its lower end: there its ghost is filled.',
      `Turn a piece over to put its other end down: ${HALF_TURN}.`,
      THROUGH,
    ],
  }),
];
