import { beforeEach, describe, expect, it } from 'vitest';
import { getMode } from '../game/modes/modes';
import { defaultSettings } from '../settings/schema';
import { getSettings, replaceSettings } from '../settings/store';
import { blocksFor, chooseWorld, homeOf, pickWorld, worldFor } from './modeWorlds';
import { modeNow } from './modes';
import { addOwn } from './ownModes';

const all = (): boolean => true;
const jelly = getMode('jelly');
const marathon = getMode('marathon');

describe('the world a mode is played in', () => {
  it('is the one a mode is at home in, until the player picks another for it', () => {
    expect(worldFor({ worlds: {}, stageId: 'moving-sands' }, jelly, all)).toBe(homeOf(jelly));
    expect(worldFor({ worlds: { jelly: 'the-abyss' }, stageId: 'moving-sands' }, jelly, all)).toBe('the-abyss');
  });

  it('is the world chosen for play in general for modes without a home', () => {
    for (const mode of [marathon, getMode('hexagons'), getMode('triangles')]) {
      expect(homeOf(mode), mode.id).toBeNull();
      expect(worldFor({ worlds: {}, stageId: 'moving-sands' }, mode, all), mode.id).toBe('moving-sands');
    }
  });

  it('passes over worlds that are not there any more', () => {
    const there = (id: string): boolean => id !== 'gone' && id !== homeOf(jelly);
    expect(worldFor({ worlds: { jelly: 'gone' }, stageId: 'moving-sands' }, jelly, there)).toBe('moving-sands');
  });

  it('a pick stays with its mode, and picking the home again forgets it', () => {
    const setup = { worlds: { bomb: 'the-abyss' }, stageId: 'moving-sands' };
    expect(pickWorld(setup, jelly, 'night-train')).toEqual({ worlds: { bomb: 'the-abyss', jelly: 'night-train' } });
    expect(pickWorld({ ...setup, worlds: { bomb: 'the-abyss', jelly: 'night-train' } }, jelly, homeOf(jelly)!)).toEqual({ worlds: { bomb: 'the-abyss' } });
    // The old modes go on sharing one choice.
    expect(pickWorld(setup, marathon, 'night-train')).toEqual({ stageId: 'night-train' });
  });
});

describe('the world and the blocks of a mode of the player’s own', () => {
  beforeEach(() => replaceSettings(defaultSettings()));

  it('are saved with the mode, and other modes keep theirs', () => {
    addOwn();
    const before = getSettings().setup;
    chooseWorld(modeNow(getSettings(), 'custom'), 'the-abyss');
    expect(getSettings().creator.modes[0]?.stageId).toBe('the-abyss');
    expect(getSettings().setup).toEqual(before);
    expect(worldFor(getSettings().setup, modeNow(getSettings(), 'custom'), all)).toBe('the-abyss');
    // Without one of its own it is played where Marathon is.
    chooseWorld(modeNow(getSettings(), 'custom'), '');
    expect(worldFor(getSettings().setup, modeNow(getSettings(), 'custom'), all)).toBe(before.stageId);
  });

  it('come before those of a level, and those of a level before a listed mode’s', () => {
    addOwn({ blocks: 'marble' });
    expect(blocksFor(modeNow(getSettings(), 'custom'), 'wood')).toBe('marble');
    expect(blocksFor({ ...jelly, look: { blocks: 'jelly' } }, 'wood')).toBe('wood');
    expect(blocksFor({ ...jelly, look: { blocks: 'jelly' } }, null)).toBe('jelly');
    expect(blocksFor(marathon, null)).toBeNull();
  });
});
