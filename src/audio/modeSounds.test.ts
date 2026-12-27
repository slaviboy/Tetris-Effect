import { describe, expect, it } from 'vitest';
import { blastDelay } from '../config/timing';
import { Engine } from '../game/core/engine';
import type { GameEvent } from '../game/core/types';
import { buildModeRules, MODES, type ModeId } from '../game/modes/modes';
import { mash, playWithBot } from '../game/testing/play';
import { playModeEvents } from './modeSounds';
import { MATERIAL_JOBS } from './sound-effects/materialJobs';
import { busOf, SFX_IDS, type PlayOptions, type SfxId } from './sound-effects/SfxBank';

interface Heard {
  readonly id: SfxId;
  readonly options: PlayOptions;
}

function listen(events: readonly GameEvent[], engine: Engine): { heard: Heard[]; captions: string[] } {
  const heard: Heard[] = [];
  const captions: string[] = [];
  playModeEvents(events, engine, {
    play: (id, options = {}) => heard.push({ id, options }),
    caption: (text) => captions.push(text),
    pan: (x) => (x / (engine.board.width - 1)) * 2 - 1,
  });
  return { heard, captions };
}

function game(mode: ModeId, seed = 4): Engine {
  const def = MODES.find((m) => m.id === mode)!;
  const e = new Engine({ rules: buildModeRules(mode, def.defaultVariant), seed });
  e.start();
  return e;
}

describe('sounds of the special modes', () => {
  it('ordinary games play nothing of it', () => {
    const e = game('marathon');
    const { events } = playWithBot(e, 40);
    expect(events.length).toBeGreaterThan(80);
    expect(listen(events, e).heard).toEqual([]);
  });

  it('every sound that is played exists, on a bus, at a gain and a place that make sense', () => {
    for (const mode of MODES) {
      const e = game(mode.id, 9);
      const events = [...playWithBot(e, 60).events, ...mash(e, 20_000, 3)];
      for (const { id, options } of listen(events, e).heard) {
        expect(SFX_IDS, `${mode.id}: ${id}`).toContain(id);
        expect(busOf(id), id).toBeTruthy();
        const { gain = 1, pan = 0, delay = 0, weight = 0 } = options;
        expect(gain, `${mode.id}: ${id}`).toBeGreaterThan(0);
        expect(gain, `${mode.id}: ${id}`).toBeLessThanOrEqual(1);
        expect(Math.abs(pan), `${mode.id}: ${id}`).toBeLessThanOrEqual(1.001);
        expect(delay, `${mode.id}: ${id}`).toBeGreaterThanOrEqual(0);
        expect(delay, `${mode.id}: ${id}`).toBeLessThan(3);
        expect(weight).toBeGreaterThanOrEqual(0);
        expect(weight).toBeLessThanOrEqual(1);
      }
    }
  });

  it('jelly squishes under every piece, deeper after a long fall, and quivers after a clear', () => {
    const e = game('jelly');
    const { events } = playWithBot(e, 60);
    const { heard } = listen(events, e);
    const locks = events.filter((ev) => ev.type === 'lock').length;
    const clears = events.filter((ev) => ev.type === 'lineClear').length;
    expect(heard.filter((h) => h.id === 'squish')).toHaveLength(locks);
    expect(heard.filter((h) => h.id === 'wobble')).toHaveLength(clears);
    expect(clears).toBeGreaterThan(0);
    expect(MATERIAL_JOBS.squish).toBeDefined();
  });

  it('a row of blasts is heard one after the other, like it is seen, and never more than five', () => {
    const e = game('bomb');
    const blast = (order: number): GameEvent => ({ type: 'explosion', tick: 1, kind: 'round', x: 4, y: 2, order, cells: [] } as unknown as GameEvent);
    const { heard } = listen(Array.from({ length: 9 }, (_, i) => blast(i)), e);
    expect(heard.map((h) => h.id)).toEqual(Array(5).fill('blast'));
    expect(heard.map((h) => h.options.delay)).toEqual([0, 1, 2, 3, 4].map(blastDelay));
  });

  it('what is only heard is also said in words', () => {
    const e = game('gravityFlip');
    const { captions } = listen([{ type: 'modWarn', tick: 1, id: 'gravityFlip', ms: 3000 } as unknown as GameEvent], e);
    expect(captions).toEqual(['Warning notes']);
  });
});
