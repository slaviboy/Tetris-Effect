import { ABILITY_INFO, modName } from '../game/mods/catalog';
import { panelGauges, type ModStatus } from '../game/mods/modifier';
import { gaugeText, objectiveText, progressText, seconds, warningText } from '../game/mods/words';
import type { PieceType } from '../game/pieces/pieces';

/** A line of the display in VR: a small label, empty for none, and what stands under it. */
export type HudRow = readonly [label: string, value: string];

/**
 * What a mode has to say beside its well, for a display that can only show words: the headset has no
 * page over the game. On a screen it is drawn by ModHud.
 */
export function modeWords(s: ModStatus, colorName: (piece: PieceType) => string): HudRow[] {
  const rows: HudRow[] = [];
  const { objective: task, chain, lives, energy } = s;
  if (task) {
    const left = task.piecesLeft < 0 ? '' : task.piecesLeft === 1 ? ', last piece' : `, ${task.piecesLeft} pieces left`;
    rows.push([task.of > 0 ? `Task ${task.index + 1} of ${task.of}` : `Task ${task.index + 1}`, objectiveText(task.objective, colorName)], ['', `${progressText(task)}${left}`]);
  }
  if (chain) rows.push(['Combo', String(chain.count)], ['', chain.grace === 0 ? 'No miss allowed' : chain.grace === 1 ? '1 miss allowed' : `${chain.grace} misses allowed`]);
  for (const a of s.acting) rows.push(['Now', a.ms > 0 ? `${modName(a.spec)}, ${seconds(a.left)}` : modName(a.spec)]);
  for (const g of panelGauges(s)) {
    const { label, value } = gaugeText(g);
    rows.push([label, g.id === 'garbage' && s.pendingRows > 0 ? `${s.pendingRows} coming` : value]);
  }
  if (lives) rows.push(['Chances', `${lives.left} of ${lives.of}`]);
  if (energy) {
    rows.push(['Energy', `${energy.value} of ${energy.max}`]);
    for (const slot of energy.slots) {
      const state = slot.acting > 0 ? `on for ${seconds(slot.acting)}` : slot.cooldown > 0 ? `in ${seconds(slot.cooldown)}` : slot.ready ? 'ready' : `needs ${slot.cost}`;
      rows.push(['', `${ABILITY_INFO[slot.id].short}: ${state}`]);
    }
  }
  return rows;
}

/** What is about to happen to the whole well, or nothing. */
export function modeWarning(s: ModStatus): string {
  const g = s.gauges.find((x) => x.warn && x.warnMs !== undefined && x.value > 0);
  return g ? `${warningText(g.id)}: ${Math.ceil(g.value / 1000)}` : '';
}
