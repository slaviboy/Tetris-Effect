import { beforeEach, describe, expect, it } from 'vitest';
import { cleanVariantId, highScoreKey } from '../game/modes/modes';
import { PLAIN_RECIPE, recipeSign } from '../game/modes/recipe';
import { defaultSettings, migrateSettings } from '../settings/schema';
import { getSettings, replaceSettings, updateSection } from '../settings/store';
import { chooseMode, modeNow, modeOf, rulesLabel, variantNow } from './modes';
import { addOwn, changeOwn, chosenOwn, dropOwn, isBlank, ownDefinition, ownIdOf, ownVariant } from './ownModes';

const jellyInAMirror = { ...PLAIN_RECIPE, mods: [{ id: 'mirror', strength: 1 }, { id: 'jelly', strength: 0 }] } as const;
/** Settings as they come back from the disk. */
const again = (): ReturnType<typeof defaultSettings> => migrateSettings(JSON.parse(JSON.stringify(getSettings()))).settings;

beforeEach(() => replaceSettings(defaultSettings()));

describe('modes the player makes', () => {
  it('are saved with every choice, and chosen as soon as they are there', () => {
    const own = addOwn({ recipe: jellyInAMirror });
    expect(chosenOwn(getSettings())).toEqual(own);
    expect(modeNow(getSettings(), 'custom').name).toBe('Mirror + Jelly');
    changeOwn(own.id, { name: 'Pudding', stageId: 'the-abyss', recipe: { width: 8, abilities: ['bomb'] } });
    const saved = again();
    expect(saved.creator.modes).toEqual(getSettings().creator.modes);
    const mode = modeNow(saved, 'custom');
    expect(mode).toMatchObject({ id: 'custom', name: 'Pudding', look: { stage: 'the-abyss' } });
    expect(mode.variants[0]?.rules).toMatchObject({ boardWidth: 8, mods: { abilities: ['bomb'] } });
  });

  it('begin a new score table when their rules change, and find the old one when they are as they were', () => {
    const own = addOwn({ recipe: jellyInAMirror });
    const key = (): string => highScoreKey('custom', variantNow(getSettings(), 'custom'));
    const first = key();
    changeOwn(own.id, { name: 'Another name', blocks: 'marble', stageId: 'the-abyss' });
    expect(key()).toBe(first);
    changeOwn(own.id, { recipe: { lines: 40 } });
    expect(key()).not.toBe(first);
    changeOwn(own.id, { recipe: { lines: 100 } });
    expect(key()).toBe(first);
  });

  it('are put right when a change does not fit the rest', () => {
    const own = addOwn({ recipe: { ...PLAIN_RECIPE, width: 7 } });
    changeOwn(own.id, { recipe: { mods: [{ id: 'size', strength: 0 }, { id: 'clockBlocks', strength: 0 }] } });
    expect(getSettings().creator.modes[0]?.recipe).toMatchObject({ width: 8, goal: 'clock' });
  });

  it('are found again by the id in front of their variant', () => {
    const [a, b] = [addOwn({ recipe: jellyInAMirror }), addOwn({ name: 'Second' })];
    expect(ownIdOf(ownVariant(a))).toBe(a.id);
    expect(modeOf('custom', ownVariant(a)).name).toBe('Mirror + Jelly');
    expect(modeOf('custom', ownVariant(b)).name).toBe('Second');
    chooseMode(ownDefinition(a));
    expect(getSettings().setup.lastMode).toBe('custom');
    expect(chosenOwn(getSettings())?.id).toBe(a.id);
    // An older run of a mode still belongs to it, under the rules it had then.
    changeOwn(a.id, { recipe: { height: 12 } });
    const mode = modeOf('custom', ownVariant(a));
    expect(mode.name).toBe('Mirror + Jelly');
    expect(rulesLabel(mode, ownVariant(a))).toBe('Earlier rules');
    expect(rulesLabel(mode, mode.defaultVariant)).toBe('100 lines, 10 by 12');
  });

  it('leave a stand-in behind for old runs when they are deleted', () => {
    const own = addOwn({ recipe: jellyInAMirror });
    dropOwn(own.id);
    expect(getSettings().creator.modes).toEqual([]);
    expect(modeOf('custom', ownVariant(own)).id).toBe('custom');
    expect(variantNow(getSettings(), 'custom')).toBe('');
  });

  it('are blank until something is chosen', () => {
    const own = addOwn();
    expect(isBlank(own)).toBe(true);
    for (const change of [{ name: 'A' }, { stageId: 'the-abyss' }, { blocks: 'marble' }, { pieceColors: true }, { recipe: { hold: false } }]) {
      changeOwn(own.id, change);
      expect(isBlank(chosenOwn(getSettings())!)).toBe(false);
      replaceSettings(defaultSettings());
      updateSection('creator', { modes: [own] });
    }
  });

  it('have ids that go through variant ids and score keys', () => {
    const own = addOwn();
    expect(own.id).toMatch(/^[\w-]+$/);
    const mode = ownDefinition(own);
    expect(cleanVariantId(mode, mode.defaultVariant)).toBe(`${own.id}~${recipeSign(own.recipe)}`);
    expect(cleanVariantId(mode, own.id)).toBe(mode.defaultVariant);
  });
});

describe('saved modes that are damaged', () => {
  it('lose what cannot be read and keep the rest', () => {
    const { creator } = migrateSettings({
      creator: {
        levels: [],
        modes: [
          'nonsense',
          { name: 'without an id' },
          { id: 'a:b', name: 'with a sign that has a meaning' },
          { id: 'ok', name: 7, recipe: { mods: [{ id: 'jelly', strength: 99 }, { id: 'gone' }, 5], width: 999, goal: 'space', pieces: [], abilities: ['bomb', 'laser'] } },
          { id: 'bare' },
        ],
      },
    }).settings;
    expect(creator.modes.map((m) => m.id)).toEqual(['ok', 'bare']);
    expect(creator.modes[0]).toMatchObject({ name: '', recipe: { mods: [{ id: 'jelly', strength: 1 }], width: 10, goal: 'lines', pieces: PLAIN_RECIPE.pieces, abilities: [] } });
    expect(creator.modes[1]?.recipe).toEqual(PLAIN_RECIPE);
    expect(migrateSettings({ creator: { modes: 'nonsense' } }).settings.creator.modes).toEqual([]);
  });
});
