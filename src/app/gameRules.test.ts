import { describe, expect, it } from 'vitest';
import { makeMode } from '../game/modes/made';
import { buildModeRules, getMode } from '../game/modes/modes';
import { PLAIN_RECIPE } from '../game/modes/recipe';
import { defaultSettings } from '../settings/schema';
import { rulesFromSettings } from './gameRules';

const settings = defaultSettings();

describe('what the settings add to the rules of a mode', () => {
  it('the power-ups of the player’s choice go along where the mode has them', () => {
    const s = { ...settings, setup: { ...settings.setup, loadout: ['freeze', 'shield', 'double'] as const } };
    const rules = (id: 'survival' | 'jelly', variant: string): readonly string[] | undefined => buildModeRules(id, variant, rulesFromSettings({ ...s, setup: { ...s.setup, loadout: [...s.setup.loadout] } }, getMode(id), variant)).mods?.abilities;
    expect(rules('survival', 'rising')).toEqual(['freeze', 'shield', 'double']);
    expect(rules('survival', 'rising+power.off') ?? []).toEqual([]);
    expect(rules('jelly', 'soft') ?? []).toEqual([]);
    expect(rules('jelly', 'soft+power.on')).toEqual(['freeze', 'shield', 'double']);
  });

  it('practice is all settings; other modes do not look at them', () => {
    const s = { ...settings, practice: { ...settings.practice, gravityMode: 'none' as const, holdMode: 'infinite' as const, previewCount: 4 } };
    expect(buildModeRules('practice', 'custom', rulesFromSettings(s, getMode('practice'), 'custom'))).toMatchObject({ gravity: { kind: 'fixed', gravity: 0 }, infiniteHold: true, previewCount: 4 });
    expect(rulesFromSettings(s, getMode('marathon'), 'standard')).toEqual({});
  });

  it('half a turn comes with its setting, and always in the modes whose pieces turn by a sixth', () => {
    const half = (mode: 'marathon' | 'hexagons' | 'triangles', rotation180: boolean): boolean => {
      const s = { ...settings, gameplay: { ...settings.gameplay, rotation180 } };
      return buildModeRules(mode, getMode(mode).defaultVariant, rulesFromSettings(s, getMode(mode), getMode(mode).defaultVariant)).rotation180;
    };
    expect([half('marathon', false), half('marathon', true)]).toEqual([false, true]);
    for (const mode of ['hexagons', 'triangles'] as const) expect([half(mode, false), half(mode, true)], mode).toEqual([true, true]);
  });

  it('a mode of the player’s own brings its own power-ups, whatever goes along elsewhere', () => {
    const own = makeMode('custom', 'm1~x', { ...PLAIN_RECIPE, abilities: ['bomb'] });
    expect(buildModeRules(own, 'm1~x', rulesFromSettings(settings, own, 'm1~x')).mods?.abilities).toEqual(['bomb']);
    const without = makeMode('custom', 'm2~x', PLAIN_RECIPE);
    expect(buildModeRules(without, 'm2~x', rulesFromSettings(settings, without, 'm2~x')).mods?.abilities ?? []).toEqual([]);
  });
});
