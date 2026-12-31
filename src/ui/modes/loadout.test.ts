import { describe, expect, it } from 'vitest';
import type { AbilityId } from '../../game/mods/abilities';
import { pickAbility, withPower, type Loadout } from './loadout';

const picks = (from: readonly AbilityId[], ...ids: readonly AbilityId[]): readonly AbilityId[] => ids.reduce<Loadout>((l, id) => pickAbility(l, id), { ids: from, turn: 0 }).ids;

describe('choosing the power-ups that go along', () => {
  it('takes one out and puts another in its place', () => {
    expect(picks(['slow', 'bomb', 'lineCleaner'], 'bomb')).toEqual(['slow', 'lineCleaner']);
    expect(picks(['slow', 'bomb', 'lineCleaner'], 'bomb', 'shield')).toEqual(['slow', 'lineCleaner', 'shield']);
  });

  it('with all three taken, new ones replace them in turn, and the others stay where they are', () => {
    expect(picks(['slow', 'bomb', 'lineCleaner'], 'freeze')).toEqual(['freeze', 'bomb', 'lineCleaner']);
    expect(picks(['slow', 'bomb', 'lineCleaner'], 'freeze', 'double')).toEqual(['freeze', 'double', 'lineCleaner']);
    expect(picks(['slow', 'bomb', 'lineCleaner'], 'freeze', 'double', 'shield', 'shuffle')).toEqual(['shuffle', 'double', 'shield']);
  });

  it('one always stays', () => {
    expect(picks(['slow'], 'slow')).toEqual(['slow']);
  });

  it('in a list each place takes another one, a new one goes behind them, and a gap closes', () => {
    expect(withPower(['slow', 'bomb'], 0, 'shield')).toEqual(['shield', 'bomb']);
    expect(withPower(['slow', 'bomb'], 2, 'shield')).toEqual(['slow', 'bomb', 'shield']);
    expect(withPower(['slow', 'bomb', 'shield'], 1, null)).toEqual(['slow', 'shield']);
    expect(withPower(['slow'], 1, null)).toEqual(['slow']);
  });
});
