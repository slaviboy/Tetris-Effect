import type { GameEvent } from '../game/core/types';
import type { AbilityId } from '../game/mods/abilities';
import { CLEAR_LABELS } from '../game/scoring/scoring';
import { ABILITY_INFO, modName, modText } from '../game/mods/catalog';
import { bonusText } from '../game/mods/words';
import type { Callout } from './stores';

/** What a power-up asks of the player, or what is different while it acts. */
const ABILITY_CALL: Partial<Record<AbilityId, string>> = {
  bomb: 'Steer it and drop it',
  gravity: 'Pieces climb',
  shield: 'Rows stay out',
  double: 'Everything counts twice',
};

/**
 * Translates engine events into HUD callouts (text feedback for notable moments). Where the chain is
 * counted beside the well (`chainShown`), it is not called out as well.
 */
export function describeEvents(events: readonly GameEvent[], chainShown = false): Omit<Callout, 'id'>[] {
  const out: Omit<Callout, 'id'>[] = [];
  for (const e of events) {
    switch (e.type) {
      case 'lineClear': {
        const spin = e.spin !== 'none';
        const intensity = Math.min(1.5, e.lines / 4 + (spin ? 0.35 : 0) + (e.backToBack ? 0.2 : 0) + (e.perfectClear ? 0.6 : 0));
        if (e.perfectClear) out.push({ title: 'Perfect Clear', detail: `+${e.score.perfectClearBonus.toLocaleString()}`, intensity: 1.5, tone: 'pc' });
        if (e.lines >= 2 || spin) {
          const detail = e.backToBack ? `Back-to-back${e.backToBackCount > 1 ? ` ×${e.backToBackCount}` : ''}` : `+${e.score.total.toLocaleString()}`;
          out.push({ title: CLEAR_LABELS[e.kind], detail, intensity, tone: spin ? 'spin' : e.backToBack ? 'b2b' : 'clear' });
        }
        if (e.combo >= 1 && !chainShown) out.push({ title: `Combo ×${e.combo}`, detail: '', intensity: Math.min(1.2, 0.3 + e.combo * 0.08), tone: 'combo' });
        break;
      }
      case 'spinNoLines':
        out.push({ title: CLEAR_LABELS[e.kind], detail: `+${e.points.toLocaleString()}`, intensity: 0.4, tone: 'spin' });
        break;
      case 'levelUp':
        out.push({ title: `Level ${e.level}`, detail: '', intensity: 0.7, tone: 'level' });
        break;
      case 'boardReset':
        out.push({ title: 'Fresh start', detail: 'The board has been cleared', intensity: 0.4, tone: 'info' });
        break;
      // ---- games with modifiers
      case 'modStart':
        out.push({ title: modName(e.spec), detail: e.surprise ? modText(e.spec) : '', intensity: 0.65, tone: 'mod' });
        break;
      case 'bonus': {
        const title = bonusText(e);
        if (title) out.push({ title, detail: e.points > 0 ? `+${e.points.toLocaleString()}` : '', intensity: e.id === 'explosion' || e.id === 'chain' ? Math.min(0.8, 0.25 + e.value * 0.03) : 0.7, tone: 'reward' });
        break;
      }
      case 'ability':
        if (e.state === 'used') out.push({ title: ABILITY_INFO[e.id].name, detail: ABILITY_CALL[e.id] ?? '', intensity: 0.45, tone: 'power' });
        break;
      case 'objective':
        if (e.state === 'missed') out.push({ title: 'Out of pieces', detail: '', intensity: 0.5, tone: 'warn' });
        break;
      case 'life':
        if (e.left > 0) out.push({ title: e.left === 1 ? 'Last chance' : `${e.left} chances left`, detail: '', intensity: 0.4, tone: 'warn' });
        break;
      case 'garbage':
        if (e.blocked) out.push({ title: 'Shield holds', detail: '', intensity: 0.3, tone: 'power' });
        break;
      case 'queueTurn':
        out.push({ title: e.reversed ? 'Queue runs backwards' : 'Queue runs forwards', detail: '', intensity: 0.3, tone: 'mod' });
        break;
      default:
        break;
    }
  }
  // What the mode is about says it all: a solved task does not need the size of the clear as well.
  const reward = events.find((e) => e.type === 'bonus' && (e.id === 'objective' || e.id === 'round' || e.id === 'purified' || e.id === 'puzzle'));
  if (!reward) return out;
  const puzzle = reward.type === 'bonus' && reward.id === 'puzzle';
  return out.filter((c) => c.tone !== 'clear' && c.tone !== 'combo' && !(puzzle && c.tone !== 'reward'));
}
