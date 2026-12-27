import { usesPower, type ModeId } from '../game/modes/modes';
import type { RuleConfig } from '../game/rules/rules';
import type { Settings } from '../settings/schema';

/** The Practice options as rules. */
export function practiceRules(p: Settings['practice']): Partial<RuleConfig> {
  return {
    gravity: p.gravityMode === 'none' ? { kind: 'fixed', gravity: 0 } : p.gravityMode === 'custom' ? { kind: 'fixed', gravity: Math.round((1 << 24) / p.msPerRow) } : { kind: 'guideline' },
    startLevel: p.level,
    lockResetMode: p.lockMode,
    lockDelayMs: p.lockDelayMs,
    areMs: p.areMs,
    lineClearDelayMs: p.lineClearDelayMs,
    previewCount: p.previewCount,
    holdEnabled: p.holdMode !== 'off',
    infiniteHold: p.holdMode === 'infinite',
    randomizer: p.randomizer === 'drill' ? { kind: 'drill', pieces: p.drillPieces } : { kind: p.randomizer },
    allSpin: p.allSpin,
  };
}

/** What the settings add to a mode's own rules: the power-ups that go along, and Practice as a whole. */
export function rulesFromSettings(s: Pick<Settings, 'gameplay' | 'practice' | 'setup'>, modeId: ModeId, variantId: string): Partial<RuleConfig> {
  return {
    rotation180: s.gameplay.rotation180,
    ...(usesPower(modeId, variantId) ? { mods: { list: [], abilities: s.setup.loadout } } : {}),
    ...(modeId === 'practice' ? practiceRules(s.practice) : {}),
  };
}
