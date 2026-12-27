/**
 * Makes the puzzles of the Perfect Clear mode (`src/game/mods/puzzles.ts`): random stacks that are
 * open from above, with random pieces, kept only when the solver finds a way to empty the well.
 *
 *   node scripts/build-puzzles.ts [seed]
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import type * as Solver from '../src/game/mods/puzzleSolver';
import type * as Pieces from '../src/game/pieces/pieces';
import type * as Random from '../src/game/random/rng';

const PER_LEVEL = 26;
const WIDTH = 10;
const LEVELS: readonly { pieces: number; rows: readonly number[]; ways: number }[] = [
  { pieces: 2, rows: [2, 2, 3], ways: 6 },
  { pieces: 3, rows: [2, 3, 3], ways: 6 },
  { pieces: 4, rows: [2, 3, 4], ways: 6 },
  { pieces: 5, rows: [3, 3, 4], ways: 8 },
  { pieces: 6, rows: [3, 4, 4], ways: 12 },
  { pieces: 7, rows: [4], ways: 16 },
];

const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { solvePuzzle } = (await server.ssrLoadModule('/src/game/mods/puzzleSolver.ts')) as typeof Solver;
  const { Rng } = (await server.ssrLoadModule('/src/game/random/rng.ts')) as typeof Random;
  const { PIECE_TYPES } = (await server.ssrLoadModule('/src/game/pieces/pieces.ts')) as typeof Pieces;
  const rng = new Rng(Number(process.argv[2] ?? 20261227));

  /** Column depths that add up to `cells`, side by side, with at least one that reaches the floor. */
  const open = (cells: number, rows: number): number[] | null => {
    const span = Math.min(WIDTH, Math.ceil(cells / rows) + rng.nextInt(3));
    const depths = new Array<number>(span).fill(0);
    for (let left = cells, tries = 0; left > 0; ) {
      const i = rng.nextInt(span);
      if ((depths[i] as number) < rows) {
        depths[i] = (depths[i] as number) + 1;
        left--;
      } else if (++tries > 200) return null;
    }
    if (!depths.includes(rows) || depths.includes(0)) return null;
    const at = rng.nextInt(WIDTH - span + 1);
    return Array.from({ length: WIDTH }, (_, x) => depths[x - at] ?? 0);
  };

  const lines: string[] = [];
  for (const level of LEVELS) {
    const seen = new Set<string>();
    let tries = 0;
    while (seen.size < PER_LEVEL) {
      if (++tries > 400_000) throw new Error(`Only ${seen.size} puzzles with ${level.pieces} pieces`);
      const height = level.rows[rng.nextInt(level.rows.length)] as number;
      const depths = open(level.pieces * 4, height);
      if (!depths) continue;
      const rows = Array.from({ length: height }, (_, fromTop) => depths.map((d) => (fromTop < d ? '.' : 'X')).join(''));
      const bag = [...PIECE_TYPES];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = rng.nextInt(i + 1);
        [bag[i], bag[j]] = [bag[j] as (typeof bag)[number], bag[i] as (typeof bag)[number]];
      }
      const pieces = bag.slice(0, level.pieces);
      // Two of the same solution differ only in the order of their drops as a rule: a few ways are fine, many are dull.
      const ways = solvePuzzle({ rows, pieces }, level.ways + 1).length;
      if (ways === 0 || ways > level.ways) continue;
      const key = `${rows.join('/')} ${pieces.join('')}`;
      const mirrored = `${rows.map((r) => [...r].reverse().join('')).join('/')}`;
      if ([...seen].some((s) => s.startsWith(rows.join('/')) || s.startsWith(mirrored))) continue;
      seen.add(key);
    }
    for (const key of seen) lines.push(`  '${key}',`);
    console.log(`${level.pieces} pieces: ${seen.size} puzzles out of ${tries} tries`);
  }

  writeFileSync(
    new URL('../src/game/mods/puzzles.ts', import.meta.url),
    `import type { PieceType } from '../pieces/pieces';

/** A puzzle of the Perfect Clear mode: rows from the top down ('.' is empty), and the pieces that empty the well, in order. */
export interface Puzzle {
  readonly rows: readonly string[];
  readonly pieces: readonly PieceType[];
}

/** Made by \`scripts/build-puzzles.ts\`: rows from the top down, then the pieces. Every one has a solution (see the test). */
const DATA = [
${lines.join('\n')}
] as const;

export const PUZZLES: readonly Puzzle[] = DATA.map((line) => {
  const [rows, pieces] = line.split(' ') as [string, string];
  return { rows: rows.split('/'), pieces: [...pieces] as PieceType[] };
});
`,
  );
} finally {
  await server.close();
}
