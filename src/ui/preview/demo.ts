import { choosePlacement } from '../../game/ai/bot';
import { Engine } from '../../game/core/engine';
import type { GameAction, GameEvent } from '../../game/core/types';
import { pieceCellId, type PieceType } from '../../game/pieces/pieces';
import type { RuleConfig } from '../../game/rules/rules';

/** How a mode shows itself: what it is known by, and how the bot plays it. */
export interface DemoScript {
  /** The moment a mode is about: the show begins shortly before the first one. */
  readonly moment: (e: GameEvent) => boolean;
  /** ms before that moment at which the show begins. */
  readonly lead?: number;
  /** Rows that stand in the well already, so that something is there to look at: so many of a tidy stack, or these, from the top down. */
  readonly stack?: number | readonly string[];
  /** How long the bot's fingers take; 1 is an unhurried player, less is faster. */
  readonly pace?: number;
  /** Lets pieces come down and settle by themselves instead of dropping them hard. */
  readonly soft?: boolean;
  readonly seed?: number;
}

/** ms from a new piece to the first key, between two keys, and before the drop. */
const THINK = 190;
const KEY = 62;
const AIM = 120;
/** The bot looks and acts this often, ms: the same game comes out however long a frame of the picture takes. */
const STEP = 5;
/** A show looks this far ahead for its moment, and begins here if there is none. */
const SEARCH_MS = 60_000;
const NO_MOMENT_MS = 6000;

/** A stack as a tidy player leaves it, from the top down: one column open for the long piece. */
const STACK = [
  'OO.....OO.',
  'OOSS...OO.',
  'TSSZZJJJI.',
  'TTZJZZSJI.',
  'TZZJJJSSI.',
  'LZIIIIJSI.',
  'LTTTSSJOO.',
  'LLTSSJJOO.',
] as const;

/** The same stack for a well of another width: a part of it, or some of it twice; every block four times for giants. */
function fit(rows: readonly string[], width: number, unit: number): readonly string[] {
  const columns = width / unit;
  const cut = rows.map((row) => (columns <= row.length ? row.slice(row.length - columns) : row.slice(0, columns - row.length) + row));
  if (unit === 1) return cut;
  return cut.slice(-Math.ceil(cut.length / unit)).flatMap((row) => Array.from({ length: unit }, () => [...row].map((c) => c.repeat(unit)).join('')));
}

/** The real game, played by the bot with fingers that need their time. */
export class Demo {
  readonly engine: Engine;
  private readonly pace: number;
  private readonly soft: boolean;
  private keys: GameAction[] = [];
  private aimed: unknown = null;
  private nextKey = 0;
  /** It goes below the other falling piece, which was in the way. */
  private ducking = false;
  private due = 0;

  constructor(rules: RuleConfig, { seed = 7, stack = 0, pace = 1, soft = false }: Pick<DemoScript, 'seed' | 'stack' | 'pace' | 'soft'> = {}) {
    this.engine = new Engine({ rules, seed });
    this.pace = pace;
    this.soft = soft;
    this.engine.start();
    const { board, mods } = this.engine;
    // Modes that begin with blocks of their own keep them.
    if (!board.isEmpty()) return;
    const tidy = typeof stack === 'number' ? STACK.slice(STACK.length - Math.min(stack, STACK.length, Math.floor(board.visibleRows * 0.4))) : stack;
    const rows = fit(tidy, board.width, mods?.unit ?? 1);
    rows.forEach((row, i) => {
      [...row].forEach((piece, x) => {
        if (piece !== '.') board.set(x, rows.length - 1 - i, pieceCellId(piece as PieceType));
      });
    });
  }

  /** Plays on for `ms` of game time, in whole steps. */
  advance(ms: number): GameEvent[] {
    const { engine } = this;
    const events: GameEvent[] = [];
    for (this.due += ms; this.due >= STEP && !engine.isOver; this.due -= STEP) {
      this.aim();
      engine.advanceTo(engine.tick + STEP);
      if (this.ducking && this.isBelow()) {
        engine.release('softDrop');
        this.ducking = false;
      }
      if (this.keys.length > 0 && !this.ducking && engine.active && engine.active === this.aimed && engine.tick >= this.nextKey) this.press();
      for (const e of engine.drainEvents()) {
        events.push(e);
        // The well or the piece is not what it was when the bot looked at it.
        if (e.type === 'orientation' || e.type === 'mutate' || e.type === 'swap' || e.type === 'rowShift' || e.type === 'garbage' || e.type === 'explosion') this.aimed = null;
      }
    }
    return events;
  }

  private isBelow(): boolean {
    const { active, companion } = this.engine;
    if (!active || !companion || active !== this.aimed) return true;
    const top = Math.max(...this.engine.cellsOf(active).map((c) => c.y));
    return top < Math.min(...this.engine.cellsOf(companion).map((c) => c.y));
  }

  private aim(): void {
    const { engine } = this;
    if (!engine.active || engine.active === this.aimed) return;
    const choice = choosePlacement(engine);
    const again = this.keys.length > 0;
    this.aimed = engine.active;
    this.keys = choice ? [...(choice.useHold ? (['hold'] as const) : []), ...choice.actions] : ['hardDrop'];
    this.nextKey = engine.tick + (again ? KEY : THINK) * this.pace;
    if (this.ducking) engine.release('softDrop');
    this.ducking = false;
  }

  private press(): void {
    const { engine } = this;
    const key = this.keys.shift() as GameAction;
    if (key === 'hardDrop' && this.soft) {
      engine.press('softDrop');
      return;
    }
    engine.release('softDrop');
    const { active } = engine;
    const from = active?.x;
    engine.press(key);
    engine.release(key);
    // The held piece is another one: the rest of the plan was made for it.
    if (key === 'hold') this.aimed = engine.active;
    else if ((key === 'moveLeft' || key === 'moveRight') && engine.companion && active && active.x === from) {
      this.keys.unshift(key);
      this.ducking = !this.isBelow();
      if (this.ducking) engine.press('softDrop');
      else this.keys.shift();
    }
    this.nextKey = engine.tick + (this.keys.length === 1 ? AIM : KEY) * this.pace;
  }
}

/** The tick of a game's moment; null if it does not come. */
export function findMoment(rules: RuleConfig, script: DemoScript): number | null {
  const demo = new Demo(rules, script);
  while (!demo.engine.isOver && demo.engine.tick < SEARCH_MS) {
    const hit = demo.advance(400).find((e) => e.tick > 400 && script.moment(e));
    if (hit) return hit.tick;
  }
  return null;
}

/** A game that has been played until shortly before its moment, and what has happened in it. */
export function openDemo(rules: RuleConfig, script: DemoScript): { readonly demo: Demo; readonly events: GameEvent[] } {
  const moment = findMoment(rules, script);
  const demo = new Demo(rules, script);
  const from = moment === null ? NO_MOMENT_MS : Math.max(0, moment - (script.lead ?? 2400));
  return { demo, events: from > 0 ? demo.advance(from) : [] };
}
