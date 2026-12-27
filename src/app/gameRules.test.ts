import { describe, expect, it } from 'vitest';
import { buildModeRules } from '../game/modes/modes';
import { defaultSettings } from '../settings/schema';
import { rulesFromSettings } from './gameRules';

const settings = defaultSettings();

describe('what the settings add to the rules of a mode', () => {
  it('the power-ups of the player’s choice go along where the mode has them', () => {
    const s = { ...settings, setup: { ...settings.setup, loadout: ['freeze', 'shield', 'double'] as const } };
    const rules = (id: 'survival' | 'jelly', variant: string): readonly string[] | undefined => buildModeRules(id, variant, rulesFromSettings({ ...s, setup: { ...s.setup, loadout: [...s.setup.loadout] } }, id, variant)).mods?.abilities;
    expect(rules('survival', 'rising')).toEqual(['freeze', 'shield', 'double']);
    expect(rules('survival', 'rising+power.off') ?? []).toEqual([]);
    expect(rules('jelly', 'soft') ?? []).toEqual([]);
    expect(rules('jelly', 'soft+power.on')).toEqual(['freeze', 'shield', 'double']);
  });

  it('practice is all settings; other modes do not look at them', () => {
    const s = { ...settings, practice: { ...settings.practice, gravityMode: 'none' as const, holdMode: 'infinite' as const, previewCount: 4 } };
    expect(buildModeRules('practice', 'custom', rulesFromSettings(s, 'practice', 'custom'))).toMatchObject({ gravity: { kind: 'fixed', gravity: 0 }, infiniteHold: true, previewCount: 4 });
    expect(rulesFromSettings(s, 'marathon', 'standard')).toEqual({ rotation180: false });
  });
});
