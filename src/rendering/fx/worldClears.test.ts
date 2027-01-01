import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clearSize, type GridKind } from '../../game/grid/lattice';
import { Rng } from '../../game/random/rng';
import { registries } from '../../sdk/registry';
import type { ClearInfo, EffectContext } from '../../sdk/types';
import { discoverStages, loadStageModule } from '../../stages/registry';
import { cellToWorld, getWell, setWell } from '../board/well';
import type { BurstParticle } from '../particles/BurstSystem';
import { frameUniforms } from '../shaders/uniforms';
import { registerBuiltinEffects } from './lineClearEffects';

/*
 * The clear effect of every world, in every kind of well. They were made for ten squares in a row;
 * one that counts on those would throw all its sparks to one side in a row of twelve triangles, or
 * start some of them outside the walls.
 */

interface Cells {
  readonly grid: GridKind;
  readonly cols: number;
  readonly rows: number;
}
const TEN: Cells = { grid: 'square', cols: 10, rows: 20 };
const OTHERS: readonly Cells[] = [
  { grid: 'square', cols: 6, rows: 20 },
  { grid: 'hexagon', cols: 11, rows: 20 },
  { grid: 'triangle', cols: 12, rows: 13 },
  { grid: 'triangle', cols: 16, rows: 14 },
];

registerBuiltinEffects();
const worlds = discoverStages().filter((s) => s.manifest);
const before = getWell();
beforeAll(async () => {
  for (const w of worlds) await loadStageModule(w);
}, 60_000);
afterAll(() => setWell(before));

/** Everything an effect throws when so many rows clear at once, the same every time, and many times as much of it: enough for an average. */
function thrown(id: string, params: Readonly<Record<string, unknown>>, well: Cells, lines: number, size: number): BurstParticle[] {
  setWell({ ...well, mirrored: false });
  const out: BurstParticle[] = [];
  const ctx: EffectContext = {
    bursts: { budget: (n: number) => Math.round((n * 40) / lines), emit: (p: BurstParticle) => void out.push(p), flush: () => undefined } as unknown as EffectContext['bursts'],
    uniforms: frameUniforms,
    palette: { accent: '#68d9f3', highlight: '#d9f6ff', fog: '#0b1830' } as unknown as EffectContext['palette'],
    cellToWorld: (x, y) => ({ ...cellToWorld(x, y) }),
    cols: well.cols,
    intensityScale: 1,
    reducedMotion: false,
  };
  const rows = Array.from({ length: lines }, (_, i) => i + 2);
  const clear: ClearInfo = {
    rows,
    cells: rows.flatMap((y) => Array.from({ length: well.cols }, (_, x) => ({ x, y, color: [0.3, 0.6, 1] as const }))),
    lines: size,
    intensity: size / 4,
    spin: false,
    perfectClear: false,
    combo: 0,
    backToBack: false,
    time: 0,
  };
  const effect = registries.lineClearEffects.get(id);
  expect(effect, id).toBeDefined();
  const [chance, rng] = [Math.random, new Rng(20270101)];
  Math.random = () => rng.nextUint32() / 2 ** 32;
  try {
    effect?.trigger(ctx, clear, params);
  } finally {
    Math.random = chance;
  }
  return out;
}

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
/** How far to one side it flies, from -1 (all to the left) to 1. */
const lean = (p: readonly BurstParticle[]): number => mean(p.map((s) => s.vx)) / Math.max(0.01, mean(p.map((s) => Math.abs(s.vx))));
/** Half the width of the well. */
const wallOf = (well: Cells): number => {
  setWell({ ...well, mirrored: false });
  return Math.abs(cellToWorld(-0.5, 3).x);
};

describe('the clear effects of the worlds', () => {
  it.each(worlds.map((w) => [w.id, w.manifest!.effects.lineClear] as const))('%s: the same in every well', (_id, { effect, params }) => {
    for (const well of OTHERS) {
      for (const rows of well.grid === 'triangle' ? [1, 2, 3] : [1, 2, 3, 4]) {
        // Three rows of triangles are as much as four of anything else.
        const size = clearSize(well.grid, rows);
        const usual = thrown(effect, params, TEN, rows, size);
        const sparks = thrown(effect, params, well, rows, size);
        const name = `${well.grid} ${well.cols}, ${rows} rows`;
        expect(Math.min(usual.length, sparks.length), name).toBeGreaterThan(50);
        expect(sparks.filter((s) => !Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v))), name).toEqual([]);
        // Beside the walls no more than in the usual well.
        const beyond = (p: readonly BurstParticle[], wall: number): number => Math.max(...p.map((s) => Math.abs(s.x))) - wall;
        expect(beyond(sparks, wallOf(well)), `${name}: where they start`).toBeLessThan(beyond(usual, 5) + 0.35);
        expect(Math.abs(mean(sparks.map((s) => s.x))), `${name}: the middle of where they start`).toBeLessThan(0.45);
        expect(Math.abs(lean(sparks) - lean(usual)), `${name}: which way they fly`).toBeLessThan(0.13);
        const waits = (p: readonly BurstParticle[]): readonly [number, number] => [Math.min(...p.map((s) => s.delay ?? 0)), Math.max(...p.map((s) => s.delay ?? 0))];
        expect(waits(sparks)[0], `${name}: none before its time`).toBeGreaterThanOrEqual(-0.01);
        expect(waits(sparks)[1], `${name}: none long after the others`).toBeLessThan(waits(usual)[1] * 1.15 + 0.03);
      }
    }
  });
});
