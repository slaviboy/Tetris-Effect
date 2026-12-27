import { COLOR_SETS } from '../config/colorSets';
import { EXTRAS, isOpen, type Extra, type ExtraKind } from '../progress/extras';
import { BLOCK_DESIGNS, type BlockDesign } from '../rendering/materials/blockDesigns';
import type { Settings } from '../settings/schema';
import { getSettings, updateSection, useSettings } from '../settings/store';
import { useProgress } from './progressStore';

/** What an extra opens: its name and what it is like. */
export function itemOf({ kind, item }: Pick<Extra, 'kind' | 'item'>): { readonly name: string; readonly description: string } {
  const items: readonly { readonly id: string; readonly name: string; readonly description: string }[] = kind === 'blocks' ? BLOCK_DESIGNS : COLOR_SETS;
  return items.find((i) => i.id === item) ?? { name: item, description: '' };
}

export const extrasOf = (ids: readonly string[]): readonly Extra[] => EXTRAS.filter((e) => ids.includes(e.id));

/** What the player wears of a kind now: a design (none: each world has its own), or a set of colours. */
export const wornNow = (kind: ExtraKind, s: Pick<Settings, 'graphics' | 'interface'>): string =>
  kind === 'colors' ? s.interface.colors : s.graphics.blockStyle === 'classic' ? '' : s.graphics.blockDesign;

/** Puts it on. Designs are of no use to classic blocks, so whoever chooses one wants the others. */
export function wear(kind: ExtraKind, item: string): void {
  if (kind === 'colors') updateSection('interface', { colors: item });
  else updateSection('graphics', { blockDesign: item, ...(getSettings().graphics.blockStyle === 'classic' ? { blockStyle: 'stage' } : {}) });
}

/** Says whether something is still to be earned. */
export function useLocked(): (kind: ExtraKind, item: string) => boolean {
  const progress = useProgress((s) => s.progress);
  const all = useSettings((s) => s.interface.allExtras);
  return (kind, item) => !all && EXTRAS.some((e) => e.kind === kind && e.item === item && !isOpen(e, progress));
}

/** The designs to choose from: all but those still to be earned. The one in use is always among them. */
export function useBlockDesigns(inUse: string): readonly BlockDesign[] {
  const locked = useLocked();
  return BLOCK_DESIGNS.filter((d) => d.id === inUse || !locked('blocks', d.id));
}
