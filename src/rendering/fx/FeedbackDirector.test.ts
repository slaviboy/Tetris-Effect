import { describe, expect, it } from 'vitest';
import { BoxGeometry } from 'three/webgpu';
import { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { buildModeRules } from '../../game/modes/modes';
import { registries } from '../../sdk/registry';
import type { ClearInfo, StageGameEvent } from '../../sdk/types';
import type { BurstSystem } from '../particles/BurstSystem';
import type { CameraRig } from '../camera/CameraRig';
import type { BurstParticle } from '../particles/BurstSystem';
import { clearHold, clearSettle } from '../board/BoardView';
import { clearLandings, frameUniforms, liveLandings } from '../shaders/uniforms';
import { FeedbackDirector, GHOST_STRIDE, columnOf, landingStrength, toneStep } from './FeedbackDirector';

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

describe('feedback director: a clear', () => {
  /** A clear of `rows` (full rows) as the engine reports it. */
  const clear = (rows: number[], extra: Partial<Extract<GameEvent, { type: 'lineClear' }>> = {}): GameEvent => ({
    type: 'lineClear',
    tick: 0,
    rows,
    lines: rows.length,
    size: rows.length,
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
  /** A burst system that records what was emitted. */
  const recorder = (): { system: BurstSystem; out: BurstParticle[] } => {
    const out: BurstParticle[] = [];
    return { out, system: { budget: (n: number) => Math.round(n), emit: (p: BurstParticle) => out.push(p), flush: () => undefined } as unknown as BurstSystem };
  };
  const make = (system: BurstSystem): FeedbackDirector => {
    const fd = new FeedbackDirector(system, camera, new BoxGeometry());
    // No world effect registered under this name in the test: only the clear's own dust is emitted.
    fd.lineClearEffect = { effect: 'none-registered', params: {} };
    return fd;
  };
  /** The cleared blocks standing at `now`: [x y z t0] [r g b hold]. */
  const standing = (fd: FeedbackDirector, now: number): Float32Array[] => {
    const data = (fd as unknown as { ghostData: Float32Array }).ghostData;
    const out: Float32Array[] = [];
    for (let i = 0; i < data.length; i += GHOST_STRIDE) if ((data[i + 3] as number) > now - 1 && (data[i + 3] as number) <= now) out.push(data.subarray(i, i + GHOST_STRIDE));
    return out;
  };

  it('holds the cleared rows as white blocks for as long as the mode allows, the stack falling a beat later', () => {
    expect(clearHold(300)).toBeCloseTo(0.18);
    expect(clearHold(250)).toBeCloseTo(0.15);
    expect(clearHold(0)).toBeCloseTo(0.05);
    expect(clearHold(2000)).toBeCloseTo(0.2);
    for (const delay of [0, 200, 250, 300, 1000]) {
      expect(clearSettle(delay)).toBeGreaterThanOrEqual(clearHold(delay));
      expect(clearSettle(delay) - clearHold(delay)).toBeLessThanOrEqual(0.06 + 1e-9);
    }
    // Without a clear delay nothing waits on the dust: the stack falls as the rows break up.
    expect(clearSettle(0)).toBeCloseTo(clearHold(0));
  });

  it('tells the world how much a clear is in its well, and which rows they were', () => {
    const { system } = recorder();
    const fd = make(system);
    const seen: StageGameEvent[] = [];
    fd.onStageEvent = (e) => seen.push(e);
    const infos: ClearInfo[] = [];
    registries.lineClearEffects.register({ id: 'test-listener', description: '', trigger: (ctx, info) => void (infos.push(info), expect(ctx.cols).toBe(10)) });
    fd.lineClearEffect = { effect: 'test-listener', params: {} };
    fd.handle([clear([0, 1, 2]), clear([0, 1, 2], { size: 4 })], null, 1);
    expect(seen.map((e) => e.kind === 'clear' && e.lines)).toEqual([3, 4]);
    expect(infos.map((i) => [i.lines, i.rows.length])).toEqual([[3, 3], [4, 3]]);
    fd.dispose();
  });

  it('stands every cleared block up as light, then breaks it into fine dust once it stops standing', () => {
    const { system, out } = recorder();
    const fd = make(system);
    fd.handle([clear([3, 4])], null, 10);
    const blocks = standing(fd, 10);
    expect(blocks).toHaveLength(20);
    const hold = blocks[0]![7] as number;
    expect(hold).toBeCloseTo(clearHold(250));
    expect(blocks.every((b) => b[7] === hold && b[3] === 10)).toBe(true);
    // Dust only: small soft motes, nearly all of them released as the blocks break up.
    expect(out.length).toBeGreaterThan(20 * 15);
    expect(out.every((p) => (p.shape ?? 'soft') === 'soft' && p.size <= 0.4)).toBe(true);
    const late = out.filter((p) => (p.delay ?? 0) >= hold - 1e-6);
    expect(late.length).toBeGreaterThan(out.length * 0.9);
    // It starts where the blocks were.
    expect(late.every((p) => Math.abs(p.x) <= 5.6 && p.y >= 3 - 10 - 0.6 && p.y <= 4 - 10 + 1.6)).toBe(true);
    fd.dispose();
  });

  it('throws more dust for a bigger clear, and past the walls from three lines', () => {
    const single = recorder();
    make(single.system).handle([clear([0])], null, 20);
    const quad = recorder();
    make(quad.system).handle([clear([0, 1, 2, 3])], null, 20);
    expect(quad.out.length / 4).toBeGreaterThan(single.out.length);
    const escaping = (out: BurstParticle[]): number => out.filter((p) => Math.abs(p.x) >= 5 && Math.abs(p.vx) >= 2).length;
    expect(escaping(single.out)).toBe(0);
    expect(escaping(quad.out)).toBeGreaterThan(40);
    // No rings, stars or sparks: a clear is light and dust.
    expect(quad.out.some((p) => p.shape && p.shape !== 'soft')).toBe(false);
  });

  it('keeps the white rows and calms the dust under reduced motion; nothing flies with effects right down', () => {
    const lively = recorder();
    make(lively.system).handle([clear([5, 6])], null, 30);
    const calm = recorder();
    const fd = make(calm.system);
    fd.settings = { intensity: 1, reducedMotion: true, screenEffects: 1 };
    fd.handle([clear([5, 6])], null, 30);
    expect(standing(fd, 30)).toHaveLength(20);
    expect(calm.out.length).toBeLessThan(lively.out.length / 2);
    const fastest = (out: BurstParticle[]): number => Math.max(...out.map((p) => Math.hypot(p.vx, p.vy)));
    expect(fastest(calm.out)).toBeLessThan(fastest(lively.out) / 2);
    const off = recorder();
    const quiet = make(off.system);
    quiet.settings = { intensity: 0, reducedMotion: false, screenEffects: 1 };
    quiet.handle([clear([5, 6])], null, 30);
    expect(off.out).toHaveLength(0);
    expect(standing(quiet, 30)).toHaveLength(20);
    fd.dispose();
    quiet.dispose();
  });

  it('moves the tone of the stack on with every clear, starting from the cleared rows as they break up', () => {
    frameUniforms.stackTone.value.set(0, -1000, 0, 0);
    const fd = make(recorder().system);
    fd.handle([clear([2, 3])], null, 40);
    const tone = frameUniforms.stackTone.value;
    expect(tone.x).toBeCloseTo(2.5 - 10 + 0.5);
    expect(tone.y).toBeCloseTo(40 + clearHold(250));
    expect(tone.z).toBe(0);
    expect(tone.w).toBeCloseTo(toneStep(2));
    // The next clear carries on from where the last one left the stack; a bigger clear moves it further.
    fd.handle([clear([0, 1, 2, 3])], null, 45);
    expect(tone.z).toBeCloseTo(toneStep(2));
    expect(tone.w).toBeCloseTo(toneStep(2) + toneStep(4));
    expect(toneStep(4)).toBeGreaterThan(toneStep(1));
    fd.dispose();
  });

  it('tells a landing with light on blocks that hold it: it starts in the middle of the piece, brighter after a long drop, and nothing sparks', () => {
    // An S piece lying flat on the floor.
    const cells = [{ x: 3, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 5, y: 1 }];
    const drop = (rows: number): GameEvent => ({ type: 'hardDrop', tick: 0, rows, piece: 'S', cells });
    const lock: GameEvent = { type: 'lock', tick: 0, piece: 'S', cells, spin: 'none' };
    const spawn: GameEvent = { type: 'spawn', tick: 0, piece: 'T', x: 3, y: 18, rotation: 0, fromHold: false };
    clearLandings();
    const lit = recorder();
    const fd = make(lit.system);
    fd.landingLight = 1;
    fd.handle([drop(12), lock, spawn], null, 60);
    const landings = liveLandings(60.1);
    expect(landings).toHaveLength(1);
    expect(landings[0]!.x).toBeCloseTo(4 - 5 + 0.5);
    expect(landings[0]!.y).toBeCloseTo(0.5 - 10 + 0.5);
    expect(landings[0]!.strength).toBeCloseTo(landingStrength(12));
    expect(lit.out).toHaveLength(0);
    // A piece that settles on its own glows less; the drop before it is not counted twice.
    fd.handle([lock], null, 61);
    const settled = liveLandings(61.1).find((l) => l.age < 0.5);
    expect(settled!.strength).toBeCloseTo(landingStrength(0));
    expect(landingStrength(0)).toBeLessThan(landingStrength(3));
    expect(landingStrength(3)).toBeLessThan(landingStrength(12));
    expect(landingStrength(40)).toBe(1);
    // Only three landings are alight at once: the oldest gives way.
    for (let i = 0; i < 5; i++) fd.handle([lock], null, 62 + i * 0.1);
    expect(liveLandings(62.5)).toHaveLength(3);
    // With effects right down there is no light either.
    clearLandings();
    fd.settings = { intensity: 0, reducedMotion: false, screenEffects: 1 };
    fd.handle([drop(12), lock], null, 70);
    expect(liveLandings(70.1)).toHaveLength(0);
    fd.dispose();

    // Blocks that hold no light keep their sparks, and light nothing.
    clearLandings();
    const plain = recorder();
    const old = make(plain.system);
    old.handle([drop(12), lock, spawn], null, 80);
    expect(liveLandings(80.1)).toHaveLength(0);
    expect(plain.out.length).toBeGreaterThan(10);
    old.dispose();
  });

  it('leaves one soft beam behind a long hard drop, as wide as the piece, and none behind a short hop', () => {
    // An S piece lying flat: three columns wide.
    const cells = [{ x: 3, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 5, y: 1 }];
    const drop = (rows: number): GameEvent => ({ type: 'hardDrop', tick: 0, rows, piece: 'S', cells });
    const short = make(recorder().system);
    short.handle([drop(2)], null, 50);
    expect(short.beams.live(50.01)).toHaveLength(0);
    const long = make(recorder().system);
    long.handle([drop(12)], null, 50);
    const beams = long.beams.live(50.01);
    expect(beams).toHaveLength(1);
    const beam = beams[0]!;
    expect(beam.width).toBeGreaterThan(3);
    expect(beam.width).toBeLessThan(5);
    expect(beam.x).toBeCloseTo(4 - 5 + 0.5);
    // From the foot of the piece up to where it came from.
    expect(beam.y - beam.height / 2).toBeCloseTo(0 - 10);
    expect(beam.height).toBeGreaterThan(12);
    // A longer fall is brighter, and the light is gone in a moment.
    const mid = make(recorder().system);
    mid.handle([drop(4)], null, 50);
    expect(mid.beams.live(50.01)[0]!.light).toBeLessThan(beam.light);
    expect(long.beams.live(50.3)).toHaveLength(0);
    // It is a trail in the piece's own colour, far from white: a fall the whole height of the well
    // stays under half of full brightness in every channel (it used to be a white column).
    const tall = make(recorder().system);
    tall.piecePalette = { I: '#3db1f5', O: '#3db1f5', T: '#3db1f5', S: '#3db1f5', Z: '#3db1f5', J: '#3db1f5', L: '#3db1f5' };
    tall.handle([drop(19)], null, 50);
    expect(tall.beams.live(50.01)[0]!.light).toBeLessThan(1.5 * 0.5);
    for (const fd of [short, long, mid, tall]) fd.dispose();
  });
});
