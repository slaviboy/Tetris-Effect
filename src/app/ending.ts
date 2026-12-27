import type { Engine } from '../game/core/engine';
import type { GameOverReason } from '../game/core/types';
import { getVariant, type ModeDefinition } from '../game/modes/modes';
import type { RuleConfig } from '../game/rules/rules';
import type { Ending } from './stores';

/** Whether a finished game is judged by its time: a race that was won, or lasting long, whatever the end. */
export function timeCounts(mode: Pick<ModeDefinition, 'metric' | 'lowerIsBetter'>, won: boolean): boolean {
  return mode.metric === 'time' && (won || !mode.lowerIsBetter);
}

/** How a game ended, as the title of its results. */
export function verdictOf(mode: ModeDefinition, variantId: string, rules: Pick<RuleConfig, 'goal' | 'mods'>, reason: GameOverReason | null): string {
  if (reason !== null) return reason === 'infected' ? 'The infection won' : reason === 'misses' ? 'No chances left' : 'The stack reached the top';
  if (rules.goal.kind === 'time' || rules.mods?.list.some((m) => m.id === 'clock')) return 'Time is up';
  if (rules.goal.kind === 'pieces') return 'Every piece is placed';
  return mode.id === 'sprint' ? `${getVariant(mode, variantId).label} cleared` : 'Goal reached';
}

/** The words over the well when a game is over. */
export function describeEnding(engine: Engine, mode: ModeDefinition, reason: GameOverReason | null, best: number | null, formatTime: (ms: number) => string): Ending {
  const won = engine.phase === 'complete';
  const value = mode.metric === 'time' ? engine.tick : engine.score;
  const counts = mode.metric !== 'none' && (won || !mode.lowerIsBetter);
  const better = counts && best !== null && (mode.lowerIsBetter ? value < best : value > best);
  const record = better ? (mode.metric === 'time' ? 'New best time' : 'New best score') : '';
  if (!won) {
    const title = reason === 'infected' ? 'Infected' : reason === 'misses' ? 'No chances left' : 'Game over';
    // Where lasting long is the point, that is what there is to say.
    const detail = mode.metric === 'time' && !mode.lowerIsBetter ? `You lasted ${formatTime(engine.tick)}` : reason === 'infected' ? 'Too much of the stack was infected' : '';
    return { title, detail: record || detail, tone: better ? 'record' : 'lost' };
  }
  const { goal } = engine.rules;
  const title = engine.mods?.clock || goal.kind === 'time' ? 'Time’s up' : goal.kind === 'pieces' ? 'Last piece' : 'Complete';
  return { title, detail: record || (mode.metric === 'time' ? formatTime(engine.tick) : ''), tone: better ? 'record' : 'won' };
}
