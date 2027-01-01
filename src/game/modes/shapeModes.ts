import type { GridKind } from '../grid/lattice';
import type { RuleConfig } from '../rules/rules';
import { length, speed } from './options';
import type { ModeDefinition } from './types';

/** The world these modes are tried out in. Others offer them once `blocks.shapes` in their files says so. */
const PILOT = 'frozen-kingdom';

type Given = Pick<ModeDefinition, 'id' | 'name' | 'tagline' | 'description' | 'difficulty' | 'minutes' | 'tips'> & {
  readonly grid: GridKind;
  readonly rules: Partial<RuleConfig>;
  readonly variant: string;
  /** Lines to clear against those of other modes: longer rows take more pieces. */
  readonly lines?: number;
};

function shapeMode({ grid, rules, variant, lines, ...rest }: Given): ModeDefinition {
  return {
    ...rest,
    metric: 'score',
    lowerIsBetter: false,
    variants: [{ id: 'standard', label: rest.name, description: variant, rules: {} }],
    defaultVariant: 'standard',
    stageSelectable: true,
    showTimer: true,
    baseRules: { grid, lineClearDelayMs: 220, maxLevel: 15, ...rules },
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
    variant: 'Seven pieces of three or four hexagons.',
    difficulty: 3,
    minutes: [4, 10],
    tips: ['The floor has steps: bends of three lie flat in it.', 'A piece that stands the wrong way round needs three turns, not two.'],
  }),
  shapeMode({
    id: 'triangles',
    name: 'Triangles',
    tagline: 'Blocks with three sides',
    description: 'Every block is a triangle, and pieces turn by a sixth at a time. They fall in upright strips, and a row runs across all of them in a zigzag: fill it from wall to wall and it clears.',
    grid: 'triangle',
    rules: { boardWidth: 16, visibleRows: 14, spawnRow: 14, linesPerLevel: 8 },
    lines: 0.75,
    variant: 'Seven pieces of three to six triangles.',
    difficulty: 4,
    minutes: [4, 10],
    tips: ['The bowl of four lies flat in every dip of the floor.', 'Two triangles fit only side to side: a tip over a gap closes it.'],
  }),
];
