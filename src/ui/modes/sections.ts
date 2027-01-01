import { dailyMode } from '../../app/challenges';
import { findOwn, ownDefinition } from '../../app/ownModes';
import { isMade, modesIn, MODE_CATEGORIES, type ModeDefinition, type ModeId } from '../../game/modes/modes';
import { today } from '../../progress/days';
import type { OwnMode, Settings } from '../../settings/schema';

/** What there is to choose from: a mode, or the place where the player makes one (null). */
export interface Entry {
  /** The id of a listed mode, "own-<id>" for one of the player's, "new" for the one there is not yet. */
  readonly key: string;
  readonly mode: ModeDefinition | null;
}

export interface Section {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly entries: readonly Entry[];
}

export const NEW: Entry = { key: 'new', mode: null };

/** The modes under their categories. Voyage has a place of its own in the main menu. */
const LISTED: readonly Section[] = MODE_CATEGORIES.map((c) => ({
  ...c,
  entries: modesIn(c.id)
    .filter((m) => m.id !== 'voyage')
    .map((mode) => ({ key: mode.id, mode })),
}));

const ownKey = (id: string): string => `own-${id}`;

export function sectionsWith(own: readonly OwnMode[], random: ModeDefinition): readonly Section[] {
  const mine = [...own].reverse().map((m) => ({ key: ownKey(m.id), mode: ownDefinition(m) }));
  const daily = dailyMode(today());
  return [
    { id: 'today', name: 'Today', text: 'One challenge for the whole day, and as many others as you like', entries: [{ key: daily.id, mode: daily }, { key: random.id, mode: random }] },
    ...LISTED,
    { id: 'mine', name: 'My modes', text: 'Put together by you', entries: [NEW, ...mine] },
  ];
}

/** Where the player was last: with the mode that was played or set up. */
export function lastKey(s: Pick<Settings, 'setup' | 'creator'>): string {
  const { lastMode, variants } = s.setup;
  if (lastMode === 'custom') {
    const own = findOwn(s, variants.custom ?? '');
    return own ? ownKey(own.id) : NEW.key;
  }
  return isMade(lastMode) || LISTED.some((c) => c.entries.some((e) => e.key === lastMode)) ? lastMode : 'marathon';
}

/** The modes that stand on the page Play of the classic menus. All others are behind its last entry, "Modes". */
export const PLAY_LIST: readonly ModeId[] = ['marathon', 'sprint', 'ultra', 'zen', 'practice', 'hexagons', 'triangles'];

/** The other modes for the classic menus, section by section; the ones for today come after the ones that are always there. */
export function otherModes(sections: readonly Section[]): readonly Section[] {
  const others = sections.map((s) => ({ ...s, entries: s.entries.filter((e) => !(PLAY_LIST as readonly string[]).includes(e.key)) }));
  return [...others.filter((s) => s.id !== 'today' && s.id !== 'mine'), ...others.filter((s) => s.id === 'today'), ...others.filter((s) => s.id === 'mine')];
}
