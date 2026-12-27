import type { GameEvent } from '../core/types';
import type { PieceType } from '../pieces/pieces';
import { modName } from './catalog';
import type { ModGauge, ModStatus } from './modifier';
import { LOW_FROM, type Objective } from './objectives';

/** What the game says about modifiers while they act: tasks, counters and rewards in words. */

const times = (n: number): string => (n === 1 ? '' : n === 2 ? ' twice' : ` ${n} times`);
const some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A task, as an order: "Clear 12 cyan blocks". Colors have the names of the palette in use. */
export function objectiveText(o: Objective, colorName: (piece: PieceType) => string): string {
  switch (o.kind) {
    case 'lines':
      return `Clear ${some(o.target, 'line')}`;
    case 'atOnce':
      return `Clear ${o.lines ?? 2} lines at once${times(o.target)}`;
    case 'spin':
      return `Clear with a T-spin${times(o.target)}`;
    case 'combo':
      return `Clear with ${o.target} pieces in a row`;
    case 'color':
      return `Clear ${o.target} ${o.piece ? colorName(o.piece) : ''} blocks`.replace('  ', ' ');
    case 'piece':
      return `Clear ${some(o.target, 'line')} with the ${o.piece ?? 'I'}`;
    case 'noHold':
      return `Clear ${some(o.target, 'line')} without Hold`;
    case 'low':
      return `Stack up to ${LOW_FROM} rows, then get down to ${o.target}`;
    case 'empty':
      return `Empty the well${times(o.target)}`;
  }
}

/** How far a task has come: "3 of 12". */
export function progressText(o: NonNullable<ModStatus['objective']>): string {
  if (o.objective.kind === 'low') return `${some(o.progress, 'row')} high`;
  return `${o.progress} of ${o.objective.target}`;
}

const NEXT: Partial<Record<ModGauge['id'], string>> = {
  garbage: 'Next row',
  quake: 'Earthquake',
  unstable: 'Blocks crack',
  infection: 'Infection spreads',
  mystery: 'Next surprise',
  upsideDown: 'Turns over',
  gravityFlip: 'Gravity flips',
  reverseQueue: 'Queue turns round',
  speedBurst: 'Speed burst',
};

/** A counter beside the well: what it counts, and where it stands. */
export function gaugeText(g: ModGauge): { readonly label: string; readonly value: string } {
  if (g.unit === 'count') {
    switch (g.id) {
      case 'infection':
        return { label: 'Infected blocks', value: `${g.value} of ${g.max}` };
      case 'targets':
        return { label: 'Targets hit', value: `${g.value} of ${g.max}` };
      case 'perfectClear':
        return { label: 'Puzzles solved', value: String(g.value) };
      default:
        return { label: modName(g), value: g.max > 0 ? `${g.value} of ${g.max}` : String(g.value) };
    }
  }
  if (g.id === 'targets') return { label: 'Bonus for speed', value: seconds(g.value) };
  const label = NEXT[g.id] ?? modName(g);
  if (g.unit === 'ms') return { label, value: `in ${seconds(g.value)}` };
  return { label, value: g.value <= 0 ? 'now' : `in ${some(g.value, g.unit === 'pieces' ? 'piece' : 'line')}` };
}

/** Whole seconds that are left; the last one counts until it is over. */
export function seconds(ms: number): string {
  return `${Math.max(0, Math.ceil(ms / 1000))} s`;
}

/** What is about to happen, for the sign over the well. */
export function warningText(id: ModGauge['id']): string {
  switch (id) {
    case 'mirror':
      return 'The well flips over';
    case 'gravityFlip':
      return 'Gravity turns round';
    case 'quake':
      return 'The ground shakes';
    case 'unstable':
      return 'Blocks are cracking';
    case 'speedBurst':
      return 'Speed burst';
    case 'clock':
      return 'Time is running out';
    case 'infection':
      return 'The infection spreads';
    default:
      return modName({ id });
  }
}

/** Rewards of the modes, as a short call; null for those the interface shows in another way. */
export function bonusText(e: Extract<GameEvent, { type: 'bonus' }>): string | null {
  switch (e.id) {
    case 'explosion':
      return e.value >= 12 ? 'Big blast' : e.value >= 4 ? 'Blast' : null;
    case 'purified':
      return 'Stack is clean';
    case 'round':
      return `Round ${e.value} done`;
    case 'chain':
      return e.value >= 2 ? `Chain ×${e.value}` : 'Chain reaction';
    case 'objective':
      return 'Task done';
    case 'puzzle':
      return e.value > 1 ? `${e.value} puzzles solved` : 'Puzzle solved';
    default:
      return null;
  }
}
