import { describe, expect, it } from 'vitest';
import { BoxGeometry } from 'three/webgpu';
import { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { buildModeRules } from '../../game/modes/modes';
import type { StageGameEvent } from '../../sdk/types';
import type { BurstSystem } from '../particles/BurstSystem';
import type { CameraRig } from '../camera/CameraRig';
import { frameUniforms } from '../shaders/uniforms';
import { FeedbackDirector, columnOf } from './FeedbackDirector';

const bursts = { budget: (n: number) => Math.round(n), emit: () => undefined, flush: () => undefined } as unknown as BurstSystem;
const camera = { addTrauma: () => undefined, addPush: () => undefined } as unknown as CameraRig;

describe('feedback director: piece motion for the world (SDK 1.5)', () => {
  it('works out a piece column from its cells', () => {
    expect(columnOf([{ x: 3 }, { x: 4 }, { x: 5 }, { x: 6 }])).toBe(5);
    expect(columnOf([{ x: 0 }, { x: 0 }])).toBe(0.5);
    expect(columnOf([])).toBe(5);
  });

  it('forwards spawn, move, rotate, hold, hard drop and lock with the piece column', () => {
    const engine = new Engine({ rules: buildModeRules('zen', 'still', { gravity: { kind: 'fixed', gravity: 0 } }), seed: 7 });
    engine.start();
    const fd = new FeedbackDirector(bursts, camera, new BoxGeometry());
    const seen: StageGameEvent[] = [];
    fd.onStageEvent = (e) => seen.push(e);
    const run = (act?: () => void): void => {
      act?.();
      for (let i = 0; i < 400; i++) engine.step();
      fd.handle(engine.drainEvents(), engine, engine.tick / 1000);
    };
    run();
    const spawn = seen.find((e) => e.kind === 'spawn');
    expect(spawn).toBeDefined();
    run(() => {
      engine.press('moveLeft');
      engine.release('moveLeft');
    });
    const move = seen.find((e) => e.kind === 'move');
    expect(move).toMatchObject({ kind: 'move', dx: -1 });
    run(() => {
      engine.press('rotateCW');
      engine.release('rotateCW');
    });
    expect(seen.some((e) => e.kind === 'rotate')).toBe(true);
    run(() => {
      engine.press('hold');
      engine.release('hold');
    });
    expect(seen.some((e) => e.kind === 'hold')).toBe(true);
    run(() => {
      engine.press('hardDrop');
      engine.release('hardDrop');
    });
    const drop = seen.find((e) => e.kind === 'hardDrop');
    const lock = seen.find((e) => e.kind === 'lock');
    for (const e of [spawn, move, drop, lock]) {
      const column = (e as { column?: number }).column;
      expect(column).toBeGreaterThan(0);
      expect(column).toBeLessThan(10);
    }
    fd.dispose();
  });
});

describe('feedback director: the light of a clear', () => {
  /** A clear of `rows` (full rows of one colour) as the engine reports it. */
  const clear = (rows: number[], extra: Partial<Extract<GameEvent, { type: 'lineClear' }>> = {}): GameEvent => ({
    type: 'lineClear',
    tick: 0,
    rows,
    lines: rows.length,
    spin: 'none',
    kind: 'single',
    backToBack: false,
    backToBackCount: 0,
    combo: 0,
    perfectClear: false,
    score: { base: 0, combo: 0, backToBack: 0, perfectClear: 0, total: 0 } as unknown as Extract<GameEvent, { type: 'lineClear' }>['score'],
    clearedCells: rows.flatMap((y) => Array.from({ length: 10 }, (_, x) => ({ x, y, cell: 1 }))),
    ...extra,
  });
  const live = (fd: FeedbackDirector, now: number): Float32Array[] => {
    const data = (fd.beams as unknown as { data: Float32Array }).data;
    const out: Float32Array[] = [];
    for (let i = 0; i < data.length; i += 12) if ((data[i + 3] as number) > now - 5) out.push(data.subarray(i, i + 12));
    return out;
  };
  const kindOf = (b: Float32Array): number => b[10] as number;

  it('sends a beam along every cleared row with a flare at each wall, and a ripple into the stack', () => {
    const fd = new FeedbackDirector(bursts, camera, new BoxGeometry());
    fd.handle([clear([3])], null, 10);
    const one = live(fd, 10);
    expect(one.filter((b) => kindOf(b) === 0)).toHaveLength(1);
    expect(one.filter((b) => kindOf(b) === 2)).toHaveLength(2);
    expect(one.filter((b) => kindOf(b) === 1)).toHaveLength(0);
    // The beam lies on the cleared row and reaches past both walls of the ten-wide well.
    const beam = one.find((b) => kindOf(b) === 0)!;
    expect(beam[1]).toBeCloseTo(3 - 10 + 0.5);
    expect(beam[8]).toBeGreaterThan(10);
    expect(frameUniforms.clearRipple.value.y).toBe(10);
    expect(frameUniforms.clearRipple.value.z).toBeGreaterThan(0);
    fd.dispose();
  });

  it('grows with the clear: a QUAD adds a pillar on each side and wider, longer beams', () => {
    const single = new FeedbackDirector(bursts, camera, new BoxGeometry());
    single.handle([clear([0])], null, 20);
    const quad = new FeedbackDirector(bursts, camera, new BoxGeometry());
    quad.handle([clear([0, 1, 2, 3])], null, 20);
    const q = live(quad, 20);
    expect(q.filter((b) => kindOf(b) === 0)).toHaveLength(4);
    expect(q.filter((b) => kindOf(b) === 1)).toHaveLength(2);
    const width = (fd: FeedbackDirector): number => live(fd, 20).find((b) => kindOf(b) === 0)![8] as number;
    const length = (fd: FeedbackDirector): number => live(fd, 20).find((b) => kindOf(b) === 0)![7] as number;
    expect(width(quad)).toBeGreaterThan(width(single));
    expect(length(quad)).toBeGreaterThan(length(single));
    single.dispose();
    quad.dispose();
  });

  it('shows nothing when effects are turned right down', () => {
    const fd = new FeedbackDirector(bursts, camera, new BoxGeometry());
    fd.settings = { intensity: 0, reducedMotion: false, screenEffects: 1 };
    fd.handle([clear([5, 6])], null, 30);
    expect(live(fd, 30)).toHaveLength(0);
    fd.dispose();
  });

  it('keeps the light and drops the flying sparks under reduced motion', () => {
    let sparks = 0;
    const counting = { budget: (n: number) => Math.round(n), emit: (p: { shape?: string }) => (p.shape === 'spark' || p.shape === 'star' ? sparks++ : 0), flush: () => undefined } as unknown as BurstSystem;
    const fd = new FeedbackDirector(counting, camera, new BoxGeometry());
    fd.lineClearEffect = { effect: 'none-registered', params: {} };
    fd.settings = { intensity: 1, reducedMotion: true, screenEffects: 1 };
    fd.handle([clear([0, 1, 2, 3], { combo: 5, spin: 'full' })], null, 40);
    expect(sparks).toBe(0);
    expect(live(fd, 40).length).toBeGreaterThan(8);
    fd.dispose();
  });
});
