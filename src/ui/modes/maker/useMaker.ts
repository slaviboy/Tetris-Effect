import { useEffect, useState } from 'react';
import { shell } from '../../../app/GameShell';
import { changeOwn, dropOwn, isBlank, ownDefinition } from '../../../app/ownModes';
import { goBack, toast } from '../../../app/stores';
import { highScoreKey, type ModeDefinition } from '../../../game/modes/modes';
import type { Recipe } from '../../../game/modes/recipe';
import type { OwnMode } from '../../../settings/schema';
import { getStage, type StageInfo } from '../../../stages/registry';
import type { HighScoreEntry } from '../../../storage/repositories';
import { areRead, useBests } from '../Facts';

/** The pages of the mode maker. */
export const MAKER_TABS = [
  { id: 'mods', label: 'What happens' },
  { id: 'well', label: 'Well and pieces' },
  { id: 'speed', label: 'Speed and goal' },
  { id: 'power', label: 'Power-ups' },
  { id: 'look', label: 'World and look' },
] as const;

export type MakerTab = (typeof MAKER_TABS)[number]['id'];

/** The page that was open last, for whoever comes back from choosing a world. */
let last: { readonly own: string; readonly tab: MakerTab } = { own: '', tab: 'mods' };

export interface MakerState {
  readonly mode: ModeDefinition;
  readonly variantId: string;
  readonly world: StageInfo | undefined;
  readonly bests: ReadonlyMap<string, HighScoreEntry>;
  readonly tabId: MakerTab;
  readonly setTabId: (tab: MakerTab) => void;
  /** Saves another part of the rules at once. */
  readonly change: (part: Partial<Recipe>) => void;
  readonly leave: () => void;
  /** Whether Delete was pressed once and waits for the second time. */
  readonly asking: boolean;
  readonly setAsking: (asking: boolean) => void;
  readonly remove: () => void;
}

/** What the page of a mode of the player's own does, whatever it looks like. */
export function useMaker(own: OwnMode): MakerState {
  const mode = ownDefinition(own);
  const variantId = mode.defaultVariant;
  const bests = useBests();
  const [tabId, setTabId] = useState<MakerTab>(last.own === own.id ? last.tab : 'mods');
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    last = { own: own.id, tab: tabId };
  }, [own.id, tabId]);
  return {
    mode,
    variantId,
    world: getStage(shell.worldFor(mode)),
    bests,
    tabId,
    setTabId,
    change: (recipe) => changeOwn(own.id, { recipe }),
    leave: () => {
      // A new mode in which nothing was chosen or played is not worth keeping.
      if (isBlank(own) && areRead(bests) && !bests.has(highScoreKey(mode.id, variantId))) dropOwn(own.id);
      goBack();
    },
    asking,
    setAsking,
    remove: () => {
      if (!asking) {
        setAsking(true);
        return;
      }
      goBack();
      void shell.deleteOwnMode(own.id);
      toast(`Deleted ${mode.name}`);
    },
  };
}
