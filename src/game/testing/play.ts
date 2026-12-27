import { choosePlacement } from '../ai/bot';
import type { Engine } from '../core/engine';
import { GAME_ACTIONS, type GameAction, type GameEvent } from '../core/types';
import { Rng } from '../random/rng';

/** Helpers that play a game for tests: a careful bot and a player who hammers on every key. */

export interface PlayResult {
  readonly events: GameEvent[];
  readonly pieces: number;
}

/** Lets the bot place up to `pieces` pieces, one every `msPerPiece` of game time. */
export function playWithBot(engine: Engine, pieces: number, msPerPiece = 400): PlayResult {
  const events: GameEvent[] = [];
  const from = engine.stats.pieces;
  if (engine.tick === 0) engine.start();
  let idle = 0;
  while (!engine.isOver && engine.stats.pieces - from < pieces && idle < 200) {
    const before = engine.stats.pieces;
    const next = engine.tick + msPerPiece;
    const choice = choosePlacement(engine);
    if (choice) {
      if (choice.useHold) tap(engine, 'hold');
      for (const action of choice.actions) tap(engine, action);
    }
    engine.advanceTo(next);
    events.push(...engine.drainEvents());
    idle = engine.stats.pieces === before ? idle + 1 : 0;
  }
  return { events, pieces: engine.stats.pieces - from };
}

/** Presses and releases random actions for `ms` of game time: nothing a player does may break the engine. */
export function mash(engine: Engine, ms: number, seed: number, everyMs = 90): GameEvent[] {
  const rng = new Rng(seed);
  const events: GameEvent[] = [];
  const held = new Set<GameAction>();
  if (engine.tick === 0) engine.start();
  const end = engine.tick + ms;
  while (!engine.isOver && engine.tick < end) {
    engine.advanceTo(engine.tick + 1 + rng.nextInt(everyMs));
    const action = GAME_ACTIONS[rng.nextInt(GAME_ACTIONS.length)] as GameAction;
    if (held.delete(action)) engine.release(action);
    else {
      held.add(action);
      engine.press(action);
    }
    events.push(...engine.drainEvents());
  }
  for (const action of held) engine.release(action);
  return events;
}

export function tap(engine: Engine, action: GameAction): void {
  engine.press(action);
  engine.release(action);
}
