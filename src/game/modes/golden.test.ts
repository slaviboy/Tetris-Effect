import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import type { GameAction } from '../core/types';
import { Rng } from '../random/rng';
import { playWithBot } from '../testing/play';
import { MODES, buildModeRules, type ModeId } from './modes';

/** The ten actions there were when these results were recorded: new ones must not shift the random keys. */
const ACTIONS: readonly GameAction[] = ['moveLeft', 'moveRight', 'softDrop', 'hardDrop', 'rotateCW', 'rotateCCW', 'rotate180', 'hold', 'nudgeLeft', 'nudgeRight'];
const RECORDED: readonly ModeId[] = ['voyage', 'marathon', 'sprint', 'ultra', 'zen', 'practice'];

function hammer(engine: Engine, ms: number, seed: number): void {
  const rng = new Rng(seed);
  const held = new Set<GameAction>();
  engine.start();
  while (!engine.isOver && engine.tick < ms) {
    engine.advanceTo(engine.tick + 1 + rng.nextInt(90));
    const action = ACTIONS[rng.nextInt(ACTIONS.length)] as GameAction;
    if (held.delete(action)) engine.release(action);
    else {
      held.add(action);
      engine.press(action);
    }
    engine.drainEvents();
  }
}

/** One line for each game: how the bot and how random keys end, on the same seeds as ever. */
function results(): string[] {
  const lines: string[] = [];
  for (const id of RECORDED) {
    const mode = MODES.find((m) => m.id === id);
    for (const variant of mode?.variants ?? []) {
      const rules = buildModeRules(id, variant.id);
      const bot = new Engine({ rules, seed: 20261227 });
      playWithBot(bot, 260);
      const keys = new Engine({ rules, seed: 77 });
      hammer(keys, 90_000, 5);
      lines.push(`${id}:${variant.id} bot ${bot.stateHash().toString(16)} ${bot.score} ${bot.lines} keys ${keys.stateHash().toString(16)} ${keys.score} ${keys.tick}`);
    }
  }
  return lines;
}

describe('the modes the game had before modifiers', () => {
  it('play exactly as they were recorded', () => {
    expect(results()).toMatchInlineSnapshot(`
      [
        "voyage:relaxed bot 8a2fb10 21646 103 keys a259344e 546 20680",
        "voyage:standard bot 8a2fb10 21646 103 keys a259344e 546 20680",
        "voyage:intense bot 8a2fb10 21646 103 keys a259344e 546 20680",
        "marathon:150 bot 3c16e618 76946 103 keys a259344e 546 20680",
        "marathon:endless bot 3c16e618 76946 103 keys a259344e 546 20680",
        "sprint:20 bot bda9e00c 4440 20 keys a259344e 546 20680",
        "sprint:40 bot e4ac387c 8418 40 keys a259344e 546 20680",
        "sprint:100 bot 7473a0c5 21036 100 keys a259344e 546 20680",
        "ultra:120 bot 8a2fb10 21646 103 keys a259344e 546 20680",
        "ultra:180 bot 8a2fb10 21646 103 keys a259344e 546 20680",
        "ultra:300 bot 8a2fb10 21646 103 keys a259344e 546 20680",
        "zen:still bot 8a2fb10 21646 103 keys 98dfc276 1977 90006",
        "zen:flowing bot 6265bdfd 46508 103 keys 98dfc276 1977 90006",
        "practice:custom bot 8a2fb10 21646 103 keys 98dfc276 1977 90006",
      ]
    `);
  });
});
