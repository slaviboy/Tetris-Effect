import { describe, expect, it } from 'vitest';
import { choosePlacement } from '../ai/bot';
import { Engine } from '../core/engine';
import { DEFAULT_HANDLING, type GameEvent } from '../core/types';
import { MOD_CATALOG } from '../mods/catalog';
import { GameRunner } from '../simulation/runner';
import { deserializeReplay, serializeReplay, simulateReplay } from '../simulation/replay';
import { tap } from '../testing/play';
import { MODES, MODE_CATEGORIES, MODE_IDS, buildModeRules, changeVariant, cleanVariantId, getChoices, getMode, getVariant, highScoreKey, minutesOf, modesIn, rankingOf, usesPower, variantIdOf, variantLabel, type ModeDefinition } from './modes';

const special = MODES.filter((m) => m.baseRules.mods || m.variants.some((v) => v.rules.mods));

/** Every variant of a mode, and every choice of every setting on top of its first variant. */
function setups(mode: ModeDefinition): string[] {
  const ids = mode.variants.map((v) => v.id);
  for (const option of mode.options) for (const choice of option.choices) ids.push(variantIdOf(mode, mode.defaultVariant, { [option.id]: choice.id }));
  return [...new Set(ids)];
}

describe('the table of modes', () => {
  it('has every id once, in a category, with words, settings and a home', () => {
    expect(new Set(MODES.map((m) => m.id)).size).toBe(MODES.length);
    for (const m of MODES) {
      expect(MODE_IDS).toContain(m.id);
      expect(m.name.length).toBeGreaterThan(2);
      expect(m.tagline.length).toBeGreaterThan(5);
      expect(m.description.length).toBeGreaterThan(30);
      expect(m.tips.length).toBeGreaterThan(0);
      expect(m.variants.some((v) => v.id === m.defaultVariant)).toBe(true);
      for (const o of m.options) expect(o.choices.some((c) => c.id === o.standard)).toBe(true);
      // "+", "@" and "." carry a meaning in the ids of variants, ":" in those of score tables.
      for (const id of [...m.variants.map((v) => v.id), ...m.options.flatMap((o) => [o.id, ...o.choices.map((c) => c.id)])]) expect(id).toMatch(/^[a-zA-Z0-9-]+$/);
    }
    for (const c of MODE_CATEGORIES) expect(modesIn(c.id).length, c.id).toBeGreaterThan(3);
  });

  it('has every mode the owner asked for', () => {
    const names = MODES.map((m) => m.name);
    for (const name of ['Marathon', 'Sprint', 'Ultra', 'Endless', 'Time Attack', 'High Score', 'Survival', 'Challenge', 'Zen', 'Jelly', 'Floating', 'Master', 'Countdown', 'Target Hunt', 'Purification', 'Combo', 'Mystery', 'Upside-Down', 'Mirror', 'Gravity Flip', 'Bomb', 'Invisible', 'Darkness', 'Giant', 'Tiny', 'Earthquake', 'Slippery', 'Sticky', 'Speed Burst', 'Colour Challenge', 'Shape Challenge', 'Narrow Well', 'Rotating Board', 'Randomizer', 'Reverse Queue', 'Double Trouble', 'Chain Reaction', 'Unstable Stack', 'Perfect Clear']) {
      expect(names).toContain(name);
    }
  });

  it('gives every special mode rules that no other mode has', () => {
    const seen = new Map<string, string>();
    for (const m of special) {
      for (const v of m.variants) {
        const rules = JSON.stringify(buildModeRules(m.id, v.id));
        expect(seen.get(rules), `${m.id}:${v.id}`).toBeUndefined();
        seen.set(rules, `${m.id}:${v.id}`);
      }
    }
  });
});

describe('variant ids', () => {
  const jelly = getMode('jelly');

  it('leave plain ids as they always were', () => {
    expect(highScoreKey('marathon', '150')).toBe('marathon:150');
    expect(getVariant(getMode('voyage'), 'relaxed@first-light').id).toBe('relaxed');
    expect(variantIdOf(getMode('sprint'), '40')).toBe('40');
  });

  it('carry settings that are not the standard ones, always in the same order', () => {
    const id = variantIdOf(jelly, 'runny', { power: 'on', length: 'short', speed: 'calm' });
    expect(id).toBe('runny+length.short+power.on');
    expect(getVariant(jelly, id).id).toBe('runny');
    expect([...getChoices(jelly, id)].map(([o, c]) => `${o.id}=${c.id}`)).toEqual(['length=short', 'speed=calm', 'power=on']);
    expect(changeVariant(jelly, id, { option: 'length', choice: 'endless' })).toBe('runny+power.on');
    expect(changeVariant(jelly, id, { variant: 'soft' })).toBe('soft+length.short+power.on');
    expect(variantLabel(jelly, id)).toBe('Runny · 40 lines · Power-ups: on');
  });

  it('turn anything unknown into the standard', () => {
    expect(cleanVariantId(jelly, undefined)).toBe('soft');
    expect(cleanVariantId(jelly, 'gone+length.vast+colour.red+power.on')).toBe('soft+power.on');
    expect(cleanVariantId(jelly, '+++...')).toBe('soft');
  });

  it('let Endless share the tables of Marathon without an end', () => {
    expect(highScoreKey('endless', 'endless')).toBe('marathon:endless');
    expect(buildModeRules('endless', 'endless')).toEqual(buildModeRules('marathon', 'endless'));
  });

  it('rank races, long games and scores each in their way', () => {
    expect(rankingOf(getMode('sprint'))).toBe('fastest');
    expect(rankingOf(getMode('survival'))).toBe('longest');
    expect(rankingOf(getMode('bomb'))).toBe('score');
  });

  it('say how long a game takes', () => {
    const minutes = (mode: ModeDefinition, id: string): string => minutesOf(mode, id)?.map((m) => m.toFixed(1)).join('-') ?? 'open';
    expect(minutes(getMode('ultra'), '180')).toBe('3.0-3.0');
    expect(minutes(getMode('sprint'), '40')).toBe('1.5-3.3');
    expect(minutes(getMode('bomb'), 'standard')).toBe('3.8-8.3');
    expect(minutes(getMode('bomb'), 'standard+length.endless')).toBe('open');
    expect(minutes(getMode('giant'), 'standard')).toBe('2.6-5.8');
    expect(minutes(getMode('survival'), 'rising')).toBe('2.0-6.0');
    expect(minutes(getMode('zen'), 'still')).toBe('open');
  });

  it('bring the power-ups along only when they are switched on', () => {
    expect(usesPower('jelly', 'soft')).toBe(false);
    expect(usesPower('jelly', 'soft+power.on')).toBe(true);
    expect(usesPower('survival', 'rising')).toBe(true);
    expect(usesPower('survival', 'rising+power.off')).toBe(false);
    const own = buildModeRules('jelly', 'soft+power.on', { mods: { list: [], abilities: ['freeze'] } });
    expect(own.mods).toEqual({ list: [{ id: 'jelly' }], abilities: ['freeze'] });
    expect(buildModeRules('marathon', '150')).not.toHaveProperty('mods');
  });
});

describe('the catalogue of modifiers', () => {
  it('names modifiers that exist, with strengths that work', () => {
    for (const info of MOD_CATALOG) {
      expect(info.strengths[info.standard]).toBeDefined();
      for (const s of info.strengths) {
        expect(s.spec.id).toBe(info.id);
        const engine = new Engine({ rules: { ...buildModeRules('marathon', 'endless'), mods: { list: [s.spec] } }, seed: 3 });
        engine.start();
        engine.advanceTo(50);
        expect(engine.mods?.has(info.id), info.id).toBe(true);
      }
    }
  });
});

/** Drops every piece where it comes in. */
function pileUp(engine: Engine): GameEvent[] {
  const events: GameEvent[] = [];
  engine.start();
  for (let i = 0; i < 400 && !engine.isOver; i++) {
    tap(engine, 'hardDrop');
    engine.advanceTo(engine.tick + 700);
    events.push(...engine.drainEvents());
  }
  return events;
}

describe('every mode', () => {
  for (const mode of MODES) {
    it(`${mode.name}: starts in every set-up and comes to an end`, () => {
      for (const id of setups(mode)) {
        const rules = buildModeRules(mode.id, id);
        const engine = new Engine({ rules, seed: 99 });
        expect(engine.board.width * engine.board.visibleRows, id).toBeGreaterThan(79);
        const events = pileUp(engine);
        if (rules.topOut === 'clearBoard') {
          // Zen and Practice: nothing ends a game but the player.
          expect(engine.isOver, id).toBe(false);
          expect(events.some((e) => e.type === 'boardReset'), id).toBe(true);
        } else {
          expect(engine.isOver, `${mode.id}:${id} goes on for ever`).toBe(true);
          expect(events.some((e) => e.type === 'gameOver' || e.type === 'goal'), id).toBe(true);
        }
      }
    });
  }
});

/** The bot at the keys of a real game: its inputs go through the runner, which records them. */
function playRecorded(runner: GameRunner, pieces: number): void {
  let now = 1000;
  runner.start(now);
  for (let i = 0; i < pieces && !runner.engine.isOver; i++) {
    const choice = choosePlacement(runner.engine);
    if (choice?.useHold) for (const down of [true, false]) runner.enqueue('hold', down, now);
    for (const action of choice?.actions ?? []) for (const down of [true, false]) runner.enqueue(action, down, now);
    for (let ms = 0; ms < 400; ms += 80) runner.update((now += 80));
  }
}

describe('every mode with rules of its own', () => {
  for (const mode of special) {
    it(`${mode.name}: a bot gets somewhere, and the recording plays the same`, () => {
      const id = mode.defaultVariant;
      const rules = buildModeRules(mode.id, id);
      const runner = new GameRunner({ rules, seed: 5, handling: DEFAULT_HANDLING, modeId: mode.id, variantId: id });
      expect(runner.engine.mods).not.toBeNull();
      playRecorded(runner, 60);
      expect(runner.engine.stats.pieces).toBeGreaterThan(6);
      expect(runner.engine.score).toBeGreaterThan(0);
      const replay = deserializeReplay(serializeReplay(runner.exportReplay()));
      expect(replay.modeId).toBe(mode.id);
      expect(simulateReplay(replay).stateHash()).toBe(replay.finalHash);
    });
  }
});
