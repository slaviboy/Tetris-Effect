import { describe, expect, it } from 'vitest';
import { randomMode } from '../../app/challenges';
import { MODES } from '../../game/modes/modes';
import { PLAIN_RECIPE } from '../../game/modes/recipe';
import { defaultSettings, type OwnMode, type Settings } from '../../settings/schema';
import { lastKey, otherModes, PLAY_LIST, sectionsWith } from './sections';

const own = (id: string): OwnMode => ({ id, name: `Mode ${id}`, created: 0, recipe: PLAIN_RECIPE, stageId: '', blocks: '', pieceColors: false });
const all = sectionsWith([own('a'), own('b')], randomMode('K7QDM'));
const keys = (sections: typeof all): string[] => sections.flatMap((s) => s.entries.map((e) => e.key));
/** Voyage has a place of its own in the main menu. */
const LISTED = MODES.filter((m) => m.id !== 'voyage').map((m) => m.id as string);

describe('where the modes stand in the menus', () => {
  it('the cards show every mode once, with the challenges first and the own ones last, the newest in front', () => {
    expect(keys(all).sort()).toEqual([...LISTED, 'daily', 'random', 'new', 'own-a', 'own-b'].sort());
    expect(all[0]?.id).toBe('today');
    expect(all.at(-1)?.entries.map((e) => e.key)).toEqual(['new', 'own-b', 'own-a']);
  });

  it('in the classic menus none is missing either: some stand under Play, and the others behind "Modes"', () => {
    const others = otherModes(all);
    expect([...PLAY_LIST, ...keys(others)].sort()).toEqual(keys(all).sort());
    expect(others.map((s) => s.id)).toEqual(['classic', 'relax', 'challenge', 'chaos', 'experimental', 'today', 'mine']);
    expect(others.every((s) => s.entries.length > 0)).toBe(true);
  });

  it('begin at the mode that was played last', () => {
    const at = (setup: Partial<Settings['setup']>, modes: OwnMode[] = []): string => {
      const s = defaultSettings();
      return lastKey({ setup: { ...s.setup, ...setup }, creator: { ...s.creator, modes } });
    };
    expect(at({})).toBe('marathon');
    expect(at({ lastMode: 'jelly' })).toBe('jelly');
    expect(at({ lastMode: 'daily' })).toBe('daily');
    expect(at({ lastMode: 'voyage' })).toBe('marathon');
    expect(at({ lastMode: 'custom', variants: { custom: 'a~x' } }, [own('a')])).toBe('own-a');
    // It was deleted: then where one is made.
    expect(at({ lastMode: 'custom', variants: { custom: 'gone~x' } })).toBe('new');
  });
});
