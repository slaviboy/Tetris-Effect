import type { GridKind } from '../grid/lattice';
import { STRIP_BAG } from '../grid/latticePieces';
import type { RuleConfig } from '../rules/rules';
import { length, speed } from './options';
import type { ModeDefinition, ModeVariant } from './types';

/** The world these modes are tried out in. Others offer them once `blocks.shapes` in their files says so. */
const PILOT = 'frozen-kingdom';

/** How that is done: it is new to most players, and here they need it. */
const HALF_TURN = 'A, Y (Triangle) on a controller, or a tap with two fingers';

type Given = Pick<ModeDefinition, 'id' | 'name' | 'tagline' | 'description' | 'difficulty' | 'minutes' | 'tips'> & {
  readonly grid: GridKind;
  readonly rules?: Partial<RuleConfig>;
  /** The first one is what a new player gets. */
  readonly variants: readonly [ModeVariant, ...ModeVariant[]];
  /** Lines to clear against those of other modes: longer rows take more pieces. */
  readonly lines?: number;
};

function shapeMode({ grid, rules, variants, lines, ...rest }: Given): ModeDefinition {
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
    options: [length('full', lines), speed('calm')],
    look: { stage: PILOT },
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
    tips: ['The floor has steps: bends of three lie flat in it.', `Half a turn in one go: ${HALF_TURN}.`],
  }),
  shapeMode({
    id: 'triangles',
    name: 'Triangles',
    tagline: 'Blocks with three sides',
    description: 'Every block is a triangle, and pieces turn by a sixth at a time. A row runs across the well in a zigzag: fill it from wall to wall and it clears.',
    grid: 'triangle',
    lines: 0.75,
    variants: [
      {
        id: 'strips',
        label: 'Short pieces',
        description: 'Straight strips of one to five triangles in a narrow well. The easier way to play.',
        // A row is half as high again as a square: at two thirds of the speed pieces fall as fast on the screen.
        rules: { pieceSet: 'strips', randomizer: { kind: 'bag', pieces: STRIP_BAG }, boardWidth: 12, visibleRows: 13, spawnRow: 13, linesPerLevel: 10, gravity: { kind: 'guideline', percent: 67 }, lockDelayMs: 800 },
      },
      {
        // The only rules on the first day: games from then have this id.
        id: 'standard',
        label: 'Long pieces',
        description: 'Three to six triangles, some of them bent, in a wide well. For experts.',
        rules: { boardWidth: 16, visibleRows: 14, spawnRow: 14, linesPerLevel: 8 },
      },
    ],
    difficulty: 3,
    minutes: [4, 10],
    tips: [
      'A piece fits where the ground slopes like its lower end: there its ghost is filled.',
      `Turn it over to put the other end down: ${HALF_TURN}.`,
      'Hold a short one for a small gap.',
    ],
  }),
];
