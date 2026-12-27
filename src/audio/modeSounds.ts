import { blastDelay, freeFallSeconds } from '../config/timing';
import type { Engine } from '../game/core/engine';
import type { GameEvent } from '../game/core/types';
import { SfxBank, type PlayOptions, type SfxId } from './sound-effects/SfxBank';

/** What the special modes need of the sound system. */
export interface ModeSoundHost {
  play(id: SfxId, options?: PlayOptions): void;
  /** Words for a sound that says something (for players who do not hear it). */
  caption(text: string, tone: 'info' | 'warn' | 'music', key: string): void;
  /** Where a column of the well is heard: -1 (left) to 1 (right), as it is seen on the screen. */
  pan(x: number): number;
}

/** How deep each kind of bomb sounds, semitones. */
const BLAST_TONE = { cross: 2, round: 0, square: -2, big: -4 } as const;

const middle = (cells: readonly { readonly x: number }[]): number => cells.reduce((sum, c) => sum + c.x, 0) / Math.max(1, cells.length);

/** The sounds of what only games with modifiers do. */
export function playModeEvents(events: readonly GameEvent[], engine: Engine, host: ModeSoundHost): void {
  const { mods } = engine;
  if (!mods) return;
  const jelly = mods.live.jelly;
  let drop = 0;
  let blasts = 0;
  for (const e of events) {
    switch (e.type) {
      case 'hardDrop':
        drop = e.rows;
        break;
      case 'lock':
        if (jelly) host.play('squish', { gain: Math.min(1, 0.55 + drop * 0.03), weight: Math.min(1, drop / 14), pan: host.pan(middle(e.cells)) });
        drop = 0;
        break;
      case 'lineClear':
        // The stack goes on quivering once the white rows have broken up.
        if (jelly) host.play('wobble', { gain: Math.min(1, 0.5 + e.lines * 0.12), delay: 0.2 });
        break;
      case 'explosion':
        // One after the other, and no more than a few: a long chain would only be noise.
        if (blasts++ < 5) host.play('blast', { gain: 0.95 / (1 + e.order * 0.22), semitones: BLAST_TONE[e.kind] - e.order * 0.6, weight: e.kind === 'big' ? 1 : e.kind === 'cross' ? 0.2 : 0.55, delay: blastDelay(e.order), pan: host.pan(e.x) });
        host.caption('Explosion', 'info', 'blast');
        break;
      case 'garbage':
        if (e.blocked) host.play('abilityReady', { gain: 0.9 });
        else host.play('grind', { gain: Math.min(1, 0.6 + e.rows * 0.14), semitones: -Math.min(4, e.rows) });
        host.caption(e.blocked ? 'The shield holds rows back' : 'Rows push up', e.blocked ? 'info' : 'warn', 'garbage');
        break;
      case 'rowShift':
        for (const [i, s] of e.shifts.entries()) if (i < 3) host.play('grind', { gain: 0.6, delay: i * 0.05, pan: Math.sign(s.dx) * 0.4 * (mods.swapped ? -1 : 1) });
        break;
      case 'modWarn':
        if (e.id === 'clock') break; // the last seconds are counted one by one
        host.play(e.id === 'quake' ? 'rumble' : 'warn', { gain: e.id === 'quake' ? 1 : 0.8 });
        host.caption(e.id === 'quake' ? 'The ground rumbles' : 'Warning notes', 'warn', `warn-${e.id}`);
        break;
      case 'modStart':
        host.play(e.surprise ? 'surprise' : 'ability', { gain: 0.9 });
        host.caption(e.surprise ? 'A surprise' : 'It begins', 'warn', 'modStart');
        break;
      case 'modEnd':
        host.play('swap', { gain: 0.6, semitones: -5 });
        break;
      case 'orientation':
        host.play('flip', { gain: e.kind === 'mirror' ? 0.8 : 1 });
        // The whole stack comes down on the other side.
        if (e.kind === 'flip' && e.rows > 0 && engine.board.stackHeight() > 0) host.play('hardDropHeavy', { gain: Math.min(1, 0.35 + engine.board.stackHeight() * 0.06), semitones: -3, delay: freeFallSeconds(e.rows) });
        host.caption(e.kind === 'flip' ? 'The stack falls to the other side' : 'The well turns over', 'info', 'flip');
        break;
      case 'cellsMoved':
        if (e.cause === 'fall') host.play('land', { gain: Math.min(0.9, 0.35 + e.moves.length * 0.03), delay: freeFallSeconds(Math.min(...e.moves.map((m) => m.from - m.to))) });
        break;
      case 'cellsRemoved':
        if (e.cause === 'crumble') host.play('crack', { gain: Math.min(1, 0.6 + e.cells.length * 0.08), pan: host.pan(middle(e.cells)) });
        else if (e.cause === 'ability') host.play(e.cells.length > 2 * engine.board.width ? 'clear4' : 'clear1');
        else host.play('crack', { gain: 0.8, semitones: -4 });
        break;
      case 'cellsAdded':
        if (e.from === 'place' && engine.tick > 0) host.play('spawn', { gain: 0.6 });
        break;
      case 'infect':
        host.play('infect', { gain: e.spread ? 0.45 : 0.85, semitones: e.spread ? 3 : 0, pan: host.pan(middle(e.cells)) });
        if (!e.spread) host.caption('The infection spreads', 'warn', 'infect');
        break;
      case 'bonus':
        if (e.id === 'infected') host.play('purify', { gain: 0.6, semitones: SfxBank.comboSemitones(e.value) - 5 });
        else if (e.id === 'target') host.play('target', { gain: 0.9, semitones: SfxBank.comboSemitones(e.value) });
        else if (e.id === 'clock') host.play('target', { gain: 0.7, semitones: -5 });
        else if (e.id === 'chain') host.play('comboMid', { gain: 0.7, semitones: SfxBank.comboSemitones(e.value + 1), delay: 0.05 });
        else if (e.id === 'purified' || e.id === 'round' || e.id === 'objective' || e.id === 'puzzle') {
          host.play('objective', { delay: 0.12 });
          host.caption('Task done', 'music', 'objective');
        }
        break;
      case 'objective':
        if (e.state === 'missed') {
          host.play('missed');
          host.caption('Out of pieces', 'warn', 'missed');
        }
        break;
      case 'life':
        host.play('missed', { semitones: -2 });
        break;
      case 'ability':
        if (e.state === 'used') host.play(e.id === 'freeze' ? 'freeze' : e.id === 'slow' ? 'slowdown' : 'ability');
        else if (e.state === 'ended') host.play('swap', { gain: 0.7, semitones: -5 });
        else if (e.state === 'denied') host.play('holdDenied');
        else host.play('abilityReady', { gain: 0.8 });
        break;
      case 'mutate':
        host.play('swap', { gain: 0.8, semitones: e.how === 'morph' ? 5 : 0 });
        break;
      case 'queueTurn':
        host.play('flip', { gain: 0.5, semitones: 7 });
        break;
      case 'swap':
        host.play('swap');
        break;
      case 'slide':
        host.play('slide', { gain: Math.min(1, 0.6 + Math.abs(e.dx) * 0.1), pan: engine.active ? host.pan(middle(engine.activeCells())) : 0 });
        break;
      default:
        break;
    }
  }
}
