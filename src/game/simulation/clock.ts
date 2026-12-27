import type { Engine } from '../core/engine';

/** ms until the time of a game is up, by the mode's clock or by its time goal; null where time does not run out. */
export function timeLeft(engine: Engine): number | null {
  if (engine.mods?.clock) return Math.max(0, engine.mods.clock.left);
  const { goal } = engine.rules;
  return goal.kind === 'time' ? Math.max(0, goal.ms - engine.tick) : null;
}
