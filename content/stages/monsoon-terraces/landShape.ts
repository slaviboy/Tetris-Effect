import { z } from '@prismfall/sdk';
import type { LandShape } from './terraces';

const pair = (l: number, r: number) => z.tuple([z.number(), z.number()]).default([l, r]);
const fold = (strength: number, degrees: number, reach: number) => z.tuple([z.number().min(0).max(0.4), z.number().positive(), z.number().positive()]).default([strength, degrees, reach]);

/** The form of the hills and of the stair cut into them. Pairs are [left hill, right hill] unless they say otherwise. */
export const landShape = z.object({
  seed: z.number().int().default(3),
  /** How many steps, the height of the lowest water, and how high a step is at the bottom and at the top of the stair. */
  steps: z.number().int().min(12).max(45).default(45),
  lowest: z.number().default(-31),
  rise: z.tuple([z.number().positive(), z.number().positive()]).default([0.78, 1.25]),
  /** `depth`: how far the hillside lies below the eye at `at` units away. */
  at: z.number().positive().default(60),
  depth: pair(24.4, 24),
  /** How soon the hillside comes up towards the eye with distance: low, broad mirrors and few steps; high, narrow mirrors and many. */
  climb: pair(0.58, 0.54),
  /** By what share the hills stand higher at the outer edges of the picture than beside the valley. */
  shoulder: pair(0.34, 0.3),
  /** Above the stair: from what distance the hills steepen to their ridges, and by how much (units per hundred, to the `power`). */
  upper: z.object({ from: pair(150, 170), rise: pair(10, 9), power: z.number().min(1).max(3).default(1.5) }).prefault({}),
  /**
   * The valley behind the board: its floor `depth` below the eye at `at` and `fall` deeper per unit
   * beyond; level across for `floor` to each side (units, plus a share of the distance), its flanks
   * reaching out to `flank`; and how far its axis wanders. A level floor makes banks run straight
   * across it with round corners, like the edge of a pool: without one they curve as contours do.
   */
  valley: z
    .object({ depth: z.number().default(21.5), fall: z.number().default(0.07), floor: pair(0, 0), flank: pair(20, 0.2), wander: z.number().default(18) })
    .prefault({}),
  /** Spurs and hollows, and the finer folds on them: how far they bend the hillside (share of its distance), degrees across, share of the distance along. */
  spurs: fold(0.1, 12.5, 0.4),
  folds: fold(0.018, 5.6, 0.2),
  /** Places where the hill is gentle and a step lies broad: degrees and units from the eye, degrees across and units deep, and how level. */
  shelves: z
    .array(z.object({ azimuth: z.number(), distance: z.number().positive(), span: z.number().positive().default(7), length: z.number().positive().default(9), gentle: z.number().min(0).max(1).default(0.6) }))
    .max(8)
    .default([
      { azimuth: -31, distance: 60, span: 7, length: 9, gentle: 0.6 },
      { azimuth: 27, distance: 66, span: 7, length: 10, gentle: 0.6 },
      { azimuth: -24, distance: 104, span: 6, length: 16, gentle: 0.55 },
      { azimuth: 36, distance: 92, span: 6, length: 14, gentle: 0.55 },
    ]),
  /** The low bank round every step: how wide its top is, how far it stands out of the water, and how much its width changes along it. */
  bank: z.object({ width: z.number().positive().default(0.8), height: z.number().min(0).default(0.26), uneven: z.number().min(0).max(1.5).default(0.85) }).prefault({}),
});

export const DEFAULT_LAND: LandShape = landShape.parse({});
