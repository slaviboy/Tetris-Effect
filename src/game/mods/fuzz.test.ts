import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import { GAME_ACTIONS, type GameAction, type GameEvent } from '../core/types';
import { Rng } from '../random/rng';
import { makeRules } from '../rules/rules';
import { simulateReplay, type ReplayEntry } from '../simulation/replay';
import { ENGINE_VERSION } from '../core/engine';
import { DEFAULT_HANDLING } from '../core/types';
import { playWithBot } from '../testing/play';
import { ABILITY_IDS } from './abilities';
import { MOD_IDS, type ModSpec, type ModsConfig } from './config';

/** What has to be true at any moment, whatever the modifiers do. */
function check(e: Engine): void {
  const falling = [e.active, e.companion].filter((p) => p !== null);
  for (const p of falling) {
    for (const c of e.cellsOf(p)) {
      if (c.x < 0 || c.x >= e.board.width || c.y < 0) throw new Error(`outside the well: ${c.x}, ${c.y}`);
      if (e.board.get(c.x, c.y) !== 0) throw new Error(`inside the stack: ${c.x}, ${c.y} at ${e.tick}`);
    }
  }
  if (falling.length === 2) {
    const [a, b] = falling.map((p) => new Set(e.cellsOf(p!).map((c) => c.y * 100 + c.x))) as [Set<number>, Set<number>];
    for (const c of a) if (b.has(c)) throw new Error(`two pieces in one place at ${e.tick}`);
  }
  for (let i = 0; i < e.board.cells.length; i++) if (e.board.marks[i] !== 0 && e.board.cells[i] === 0) throw new Error(`a mark without a block at ${e.tick}`);
}

/** Random keys, recorded like a real game. */
function record(mods: ModsConfig, seed: number, ms: number): { engine: Engine; entries: ReplayEntry[]; events: GameEvent[] } {
  const rules = makeRules({ mods, startLevel: 5, rotation180: true, lineClearDelayMs: 150 });
  const engine = new Engine({ rules, seed });
  const rng = new Rng(seed ^ 99);
  const entries: ReplayEntry[] = [];
  const events: GameEvent[] = [];
  const held = new Set<GameAction>();
  engine.start();
  while (!engine.isOver && engine.tick < ms) {
    const target = engine.tick + 1 + rng.nextInt(70);
    while (engine.tick < target && !engine.isOver) {
      engine.step();
      check(engine);
    }
    if (engine.isOver) break;
    const index = rng.nextInt(GAME_ACTIONS.length);
    const action = GAME_ACTIONS[index] as GameAction;
    const down = !held.delete(action);
    if (down) held.add(action);
    if (down) engine.press(action);
    else engine.release(action);
    entries.push({ t: engine.tick, k: 'i', a: index, d: down ? 1 : 0 });
    check(engine);
    events.push(...engine.drainEvents());
  }
  return { engine, entries, events };
}

function replayed(engine: Engine, entries: ReplayEntry[]): Engine {
  return simulateReplay({
    format: 1, engineVersion: ENGINE_VERSION, seed: engine.seed, rules: JSON.parse(JSON.stringify(engine.rules)), handling: DEFAULT_HANDLING, entries,
    finalTick: engine.tick, finalHash: 0, modeId: 'test', variantId: 'test', recordedAt: '',
  });
}

describe('every modifier', () => {
  it.each(MOD_IDS)('%s survives random keys, and a replay ends in the same state', (id) => {
    const mods: ModsConfig = { list: [{ id } as ModSpec], abilities: ['bomb', 'gravity', 'freeze'] };
    for (const seed of [1, 2, 3]) {
      const { engine, entries } = record(mods, seed, 60_000);
      expect(replayed(engine, entries).stateHash()).toBe(engine.stateHash());
    }
  });

  it.each(MOD_IDS)('%s can be played by the bot', (id) => {
    const engine = new Engine({ rules: makeRules({ mods: { list: [{ id } as ModSpec] }, startLevel: 2, lineClearDelayMs: 150 }), seed: 11 });
    const { pieces } = playWithBot(engine, 60, 500);
    check(engine);
    expect(engine.isOver || pieces >= 60).toBe(true);
    expect(pieces).toBeGreaterThan(id === 'comboWell' ? 3 : 8);
  });
});

describe('modifiers together', () => {
  it('any three of them survive random keys with any power-ups', () => {
    const rng = new Rng(4242);
    for (let round = 0; round < 60; round++) {
      const list = Array.from({ length: 3 }, () => ({ id: MOD_IDS[rng.nextInt(MOD_IDS.length)] }) as ModSpec);
      const abilities = Array.from({ length: 3 }, () => ABILITY_IDS[rng.nextInt(ABILITY_IDS.length)]!);
      const atOnce = rng.nextInt(3);
      const { engine, entries } = record({ list, abilities, atOnce, controls: round % 2 === 0 ? 'screen' : 'board' }, round, 25_000);
      expect(replayed(engine, entries).stateHash(), JSON.stringify({ list, abilities, atOnce })).toBe(engine.stateHash());
    }
  });
});
