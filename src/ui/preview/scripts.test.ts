import { describe, expect, it } from 'vitest';
import { IDEAS } from '../../game/modes/ideas';
import { buildModeRules, getMode, MODES } from '../../game/modes/modes';
import { Demo, findMoment, openDemo } from './demo';
import { demoOf } from './scripts';

describe('the modes as they show themselves in the menus', () => {
  it('every mode comes to what it is about within half a minute', () => {
    for (const mode of MODES) {
      const at = findMoment(buildModeRules(mode.id, mode.defaultVariant), demoOf(mode));
      expect(at, mode.id).not.toBeNull();
      expect(at, mode.id).toBeLessThan(30_000);
    }
  });

  it('the show begins shortly before that moment, and goes on for a while after it', () => {
    for (const mode of MODES) {
      const script = demoOf(mode);
      const { demo, events } = openDemo(buildModeRules(mode.id, mode.defaultVariant), script);
      expect(events.filter((e) => e.tick > 400 && script.moment(e)), mode.id).toEqual([]);
      const shown = demo.advance((script.lead ?? 2400) + 500);
      expect(shown.some(script.moment), mode.id).toBe(true);
      demo.advance(7000);
      expect(demo.engine.phase, mode.id).not.toBe('gameOver');
    }
  });

  it('the mixtures to begin with show what they are about as well', () => {
    for (const { name, mode } of IDEAS) {
      const at = findMoment(buildModeRules(mode, mode.defaultVariant), demoOf(mode));
      expect(at, name).not.toBeNull();
      const { demo } = openDemo(buildModeRules(mode, mode.defaultVariant), demoOf(mode));
      demo.advance(9000);
      expect(demo.engine.phase, name).not.toBe('gameOver');
    }
  });

  it('is the same show every time, whatever the frame rate', () => {
    const rules = buildModeRules('mystery', 'standard');
    const play = (frame: number): number => {
      const { demo } = openDemo(rules, demoOf(getMode('mystery')));
      for (let i = 0; i < 9000 / frame; i++) demo.advance(frame);
      return demo.engine.stateHash();
    };
    const smooth = play(5);
    expect(play(9000)).toBe(smooth);
    expect(play(20)).toBe(smooth);
    expect(play(12.5)).toBe(smooth);
  });

  it('works for every setting a player can choose', () => {
    for (const mode of MODES) {
      for (const variant of mode.variants) {
        for (const option of mode.options) {
          for (const choice of option.choices) {
            const demo = new Demo(buildModeRules(mode.id, `${variant.id}+${option.id}.${choice.id}`), demoOf(mode));
            demo.advance(2500);
            expect(demo.engine.isOver, `${mode.id} ${variant.id} ${option.id} ${choice.id}`).toBe(false);
          }
        }
      }
    }
  });
});
