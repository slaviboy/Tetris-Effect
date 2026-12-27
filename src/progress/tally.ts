import type { Engine } from '../game/core/engine';
import type { GameEvent } from '../game/core/types';

/**
 * What is counted in a game, for achievements, for the goals of the day and for the statistics.
 *
 * Of most things the sum over all games says something, and so does the most of them in one game.
 * Of the peaks only the best game counts.
 */
export const SUMS = ['games', 'wins', 'timeMs', 'pieces', 'lines', 'quads', 'tSpins', 'perfectClears', 'bombs', 'purified', 'rounds', 'objectives', 'puzzles', 'flips', 'rows', 'power', 'surprises'] as const;
export const PEAKS = ['score', 'level', 'combo', 'streak', 'backToBack', 'blast', 'chain'] as const;

export type SumId = (typeof SUMS)[number];
export type PeakId = (typeof PEAKS)[number];
export type CounterId = SumId | PeakId;

/** The counts of one game. Keys like "power.bomb" say which one it was; they are sums as well. */
export type Tally = Readonly<Record<string, number>>;

const isPeak = (id: string): boolean => (PEAKS as readonly string[]).includes(id);

/** With so many pieces a game was played, and not only looked into. */
export const PLAYED = 10;

/** Counts what happens in a game while it is played. */
export class GameTally {
  private readonly counts: Record<string, number> = {};

  private add(id: string, by = 1): void {
    this.counts[id] = (this.counts[id] ?? 0) + by;
  }

  private reach(id: PeakId, value: number): void {
    this.counts[id] = Math.max(this.counts[id] ?? 0, value);
  }

  count(events: readonly GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'explosion':
          this.add('bombs');
          this.reach('blast', e.order + 1);
          break;
        case 'bonus':
          // The value of these says which one it is, not how many.
          if (e.id === 'purified') this.add('purified');
          else if (e.id === 'round') this.add('rounds');
          else if (e.id === 'objective') this.add('objectives');
          else if (e.id === 'puzzle') this.add('puzzles');
          else if (e.id === 'chain') this.reach('chain', e.value);
          else if (e.id === 'combo') this.reach('streak', e.value);
          break;
        case 'orientation':
          if (e.kind === 'flip') this.add('flips');
          break;
        case 'garbage':
          if (!e.blocked) this.add('rows', e.rows);
          break;
        case 'ability':
          if (e.state !== 'used') break;
          this.add('power');
          this.add(`power.${e.id}`);
          break;
        case 'modStart':
          if (e.surprise) this.add('surprises');
          break;
        default:
      }
    }
  }

  /** Everything about the game, at its end. */
  total(engine: Pick<Engine, 'stats' | 'score' | 'level' | 'lines' | 'tick'>, won: boolean): Tally {
    const { stats } = engine;
    return {
      ...this.counts,
      games: 1,
      wins: won ? 1 : 0,
      timeMs: engine.tick,
      pieces: stats.pieces,
      lines: engine.lines,
      quads: stats.quads,
      tSpins: stats.tSpins + stats.tSpinMinis,
      perfectClears: stats.perfectClears,
      score: engine.score,
      level: engine.level,
      // In the shaft of the Combo mode every piece can clear: that is counted apart.
      combo: this.counts.streak ? 0 : stats.maxCombo,
      backToBack: stats.maxBackToBack,
    };
  }
}

/** Counts over many games: the sums, and of everything the most in one game. */
export interface Counts {
  sum: Record<string, number>;
  best: Record<string, number>;
}

/** Adds a game to the counts. What is nothing leaves no trace. */
export function addTally(counts: Counts, game: Tally): void {
  for (const [id, n] of Object.entries(game)) {
    if (!(n > 0)) continue;
    if (!isPeak(id)) counts.sum[id] = (counts.sum[id] ?? 0) + n;
    counts.best[id] = Math.max(counts.best[id] ?? 0, n);
  }
}
