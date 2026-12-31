import { beforeEach, describe, expect, it } from 'vitest';
import { addOwn } from '../app/ownModes';
import { defaultSettings } from './schema';
import { getSettings, replaceSettings, restoreDefaults, updateSection } from './store';

describe('restoring the settings', () => {
  beforeEach(() => replaceSettings(defaultSettings()));

  it('puts every setting back, and leaves the levels and modes the player made', () => {
    const level = { id: 'l1', name: 'Evening', stageId: 'moving-sands', music: 'stage', blocks: 'stage', created: 1 };
    updateSection('creator', { levels: [level] });
    const own = addOwn({ name: 'Soft and slow' });
    updateSection('setup', { levelId: 'l1', stageId: 'echo-hollow' });
    updateSection('gameplay', { dasMs: 90 });

    restoreDefaults();

    const { creator, ...settings } = getSettings();
    const { creator: _none, ...defaults } = defaultSettings();
    expect(settings).toEqual(defaults);
    expect(creator.levels).toEqual([level]);
    expect(creator.modes).toEqual([own]);
  });
});
