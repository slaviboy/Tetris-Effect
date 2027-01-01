import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { defaultSettings, migrateSettings } from '../settings/schema';
import { applyPreset, detectPreset, recommendPreset } from '../settings/presets';
import { emptyStats } from '../game/core/types';
import { openSaveBackend } from './backend';
import { HighScoreRepository, ProgressRepository, ReplayRepository, SettingsRepository, StatsRepository, emptyProgress, exportSave, importSave, type HighScoreEntry } from './repositories';

let dbCounter = 0;
const fresh = () => openSaveBackend(new IDBFactory(), `save-test-${dbCounter++}`);

function entry(id: string, score: number, timeMs = 60000): HighScoreEntry {
  return { id, key: 'marathon:150', score, timeMs, lines: 10, level: 2, stageId: 's', date: '2026-01-01', seed: 1, stats: emptyStats(), replayId: null };
}

describe('settings schema', () => {
  it('fills defaults for empty and partial objects', () => {
    const d = defaultSettings();
    expect(d.gameplay.dasMs).toBe(167);
    const { settings, valid } = migrateSettings({ gameplay: { dasMs: 100 } });
    expect(valid).toBe(true);
    expect(settings.gameplay.dasMs).toBe(100);
    expect(settings.gameplay.arrMs).toBe(33);
    expect(settings.keyboard.hardDrop).toEqual(['Space']);
  });

  it('gives everyone the classic menus until they choose the new ones, in older saves too', () => {
    expect(defaultSettings().interface.menuStyle).toBe('classic');
    expect(migrateSettings({ version: 5, interface: { liveWorldPreviews: true } }).settings.interface).toMatchObject({ menuStyle: 'classic', liveWorldPreviews: true });
    expect(migrateSettings({ interface: { menuStyle: 'baroque' } }).settings.interface.menuStyle).toBe('classic');
    expect(migrateSettings({ interface: { menuStyle: 'new' } }).settings.interface.menuStyle).toBe('new');
  });

  it('v2 turns camera shake and movement off in older saves, and keeps later choices', () => {
    const old = migrateSettings({ version: 1, camera: { shake: true, movementIntensity: 0.7, fov: 50 } });
    expect(old.migrated).toBe(true);
    expect(old.settings.camera.shake).toBe(false);
    expect(old.settings.camera.movementIntensity).toBe(0);
    expect(old.settings.camera.fov).toBe(50);
    const v2 = migrateSettings({ version: 2, graphics: { depthOfField: true } });
    expect(v2.settings.graphics.depthOfField).toBe(false);
    const v3 = migrateSettings({ version: 3, setup: { music: 'stage:frozen-kingdom:frozen-kingdom-glass-meridian' } });
    expect(v3.settings.setup.music).toBe('stage');
    const chosen = migrateSettings({ version: 5, camera: { shake: true, movementIntensity: 0.4 } });
    expect(chosen.settings.camera.shake).toBe(true);
    expect(chosen.settings.camera.movementIntensity).toBe(0.4);
  });

  it('v7 has no unlock switch: a save that carries one parses, keeps the rest and drops it', () => {
    for (const unlockAll of [true, false]) {
      const old = migrateSettings({ version: 6, setup: { unlockAll, stageId: 'the-abyss' } });
      expect(old.valid).toBe(true);
      expect(old.migrated).toBe(true);
      expect(old.settings.setup.stageId).toBe('the-abyss');
      expect('unlockAll' in old.settings.setup).toBe(false);
    }
    expect('unlockAll' in migrateSettings({ version: 2 }).settings.setup).toBe(false);
    expect('unlockAll' in defaultSettings().setup).toBe(false);
  });

  it('v8 gives the power-ups keys, but none the player already uses for something else', () => {
    const plain = migrateSettings({ version: 7 }).settings;
    expect(plain.keyboard.ability1).toEqual(['Digit1', 'KeyQ']);
    const own = migrateSettings({ version: 7, keyboard: { hold: ['KeyW'], rotateCCW: ['Digit1', 'KeyQ'], hardDrop: ['Space'] }, gamepad: { hold: ['button:6'] } }).settings;
    expect(own.keyboard.hold).toEqual(['KeyW']);
    expect(own.keyboard.rotateCCW).toEqual(['Digit1', 'KeyQ']);
    expect(own.keyboard.ability1).toEqual([]);
    expect(own.keyboard.ability2).toEqual(['Digit2']);
    expect(own.keyboard.ability3).toEqual(['Digit3', 'KeyE']);
    expect(own.gamepad.ability1).toEqual([]);
    expect(own.gamepad.ability2).toEqual(['button:7']);
    // Once chosen, they stay: a second start changes nothing.
    expect(migrateSettings(own).settings.keyboard).toEqual(own.keyboard);
  });

  it('v9 gives muting a key, but none the player already uses for something else', () => {
    const plain = migrateSettings({ version: 8 }).settings;
    expect(plain.keyboard.mute).toEqual(['KeyM']);
    expect(plain.gamepad.mute).toEqual(['button:17']);
    const own = migrateSettings({ version: 8, keyboard: { hold: ['KeyM'], ability1: ['KeyF'] }, gamepad: { ability3: ['button:17'] } }).settings;
    expect(own.keyboard.hold).toEqual(['KeyM']);
    expect(own.keyboard.ability1).toEqual(['KeyF']);
    expect(own.keyboard.mute).toEqual([]);
    expect(own.gamepad.mute).toEqual([]);
    expect(migrateSettings(own).settings.keyboard).toEqual(own.keyboard);
    // A save from before the power-ups gets the keys of both.
    const older = migrateSettings({ version: 7, keyboard: { hold: ['KeyC'] } }).settings;
    expect(older.keyboard.ability1).toEqual(['Digit1', 'KeyQ']);
    expect(older.keyboard.mute).toEqual(['KeyM']);
  });

  it('v10 and v11 put the easier pieces into Triangles for whoever had set it up before there were two kinds, and keep the long ones of who chose them', () => {
    const variants = (version: number, triangles?: string): Record<string, string> => migrateSettings({ version, setup: { variants: { marathon: 'standard', ...(triangles ? { triangles } : {}) } } }).settings.setup.variants as Record<string, string>;
    expect(variants(9, 'standard+length.short+speed.fast')).toEqual({ marathon: 'standard', triangles: 'short+length.short+speed.fast' });
    expect(variants(9)).toEqual({ marathon: 'standard' });
    // In version 10 "standard" was the long ones, beside "strips".
    expect(variants(10, 'standard+speed.slow')).toEqual({ marathon: 'standard', triangles: 'long+speed.slow' });
    expect(variants(10, 'strips')).toEqual({ marathon: 'standard', triangles: 'short' });
    expect(variants(11, 'long')).toEqual({ marathon: 'standard', triangles: 'long' });
    for (const version of [9, 10]) expect(migrateSettings({ version, setup: { variants: 'broken' } }).valid).toBe(true);
  });

  it('v11 lets hard drops go through blocks with hexagons and triangles, and everywhere for who had switched it on', () => {
    const through = (version: number, dropThrough?: unknown): string => migrateSettings({ version, gameplay: { dasMs: 90, ...(dropThrough === undefined ? {} : { dropThrough }) } }).settings.gameplay.dropThrough;
    expect(defaultSettings().gameplay.dropThrough).toBe('shapes');
    expect([through(10, true), through(10, false), through(10), through(6)]).toEqual(['always', 'shapes', 'shapes', 'shapes']);
    expect([through(11, 'never'), through(11, 'always'), through(11, 'broken')]).toEqual(['never', 'always', 'shapes']);
    expect(migrateSettings({ version: 10, gameplay: 'broken' }).settings.gameplay).toEqual(defaultSettings().gameplay);
  });

  it('v6 shows one next piece in saves still on the old default of five, and keeps any other choice', () => {
    expect(defaultSettings().gameplay.nextCount).toBe(1);
    const old = migrateSettings({ version: 5, gameplay: { nextCount: 5, dasMs: 120 } });
    expect(old.migrated).toBe(true);
    expect(old.settings.gameplay.nextCount).toBe(1);
    expect(old.settings.gameplay.dasMs).toBe(120);
    expect(migrateSettings({ version: 5, gameplay: { nextCount: 3 } }).settings.gameplay.nextCount).toBe(3);
    // Five chosen after the change stays five.
    expect(migrateSettings({ version: 6, gameplay: { nextCount: 5 } }).settings.gameplay.nextCount).toBe(5);
  });

  it('replaces invalid values with defaults instead of failing', () => {
    const { settings } = migrateSettings({ gameplay: { dasMs: 'fast', arrMs: -5 }, graphics: { preset: 'insane' } });
    expect(settings.gameplay.dasMs).toBe(167);
    expect(settings.gameplay.arrMs).toBe(33);
    expect(settings.graphics.preset).toBe('high');
  });

  it('loads an M5-era settings save (old-save fixture): new fields default, custom values survive', () => {
    const m5 = {
      version: 1,
      keyboard: { moveLeft: ['KeyA'], moveRight: ['KeyD'], hardDrop: ['KeyW'], pause: ['Escape'] },
      gamepad: { hold: ['button:3'] },
      controller: { deadzoneInner: 0.3, profiles: { 'pad-1': { name: 'Old pad', family: 'generic', rawMap: { 'button:0': 'button:2' } } } },
      graphics: { preset: 'ultra', motionBlur: 0.5 },
      audio: { master: 0.4 },
      reactivity: { preset: 'hypnotic' },
    };
    const { settings, valid } = migrateSettings(m5);
    expect(valid).toBe(true);
    expect(settings.keyboard.hardDrop).toEqual(['KeyW']);
    expect(settings.keyboard.practiceUndo).toEqual(['Backspace']);
    expect(settings.gamepad.hold).toEqual(['button:3']);
    expect(settings.controller.deadzoneInner).toBe(0.3);
    expect(settings.controller.profiles['pad-1']?.family).toBe('generic');
    expect(settings.graphics.blockGlow).toBeCloseTo(0.6);
    expect(settings.audio.master).toBe(0.4);
    expect(settings.audio.musicPreview).toBe(true);
    expect(settings.reactivity.preset).toBe('hypnotic');
    expect(settings.setup.music).toBe('stage');
  });

  it('draws animals and things as solid models unless the player asks for dots, whatever the preset', () => {
    expect(defaultSettings().graphics.objects).toBe('solid');
    // An older save, one that says so, and one that says something else.
    expect(migrateSettings({ version: 6, graphics: { preset: 'high' } }).settings.graphics.objects).toBe('solid');
    expect(migrateSettings({ version: 7, graphics: { objects: 'dots' } }).settings.graphics.objects).toBe('dots');
    expect(migrateSettings({ version: 7, graphics: { objects: 'cubes' } }).settings.graphics.objects).toBe('solid');
    const dots = { ...defaultSettings().graphics, objects: 'dots' as const };
    expect(applyPreset(dots, 'low').objects).toBe('dots');
    expect(detectPreset(applyPreset(dots, 'ultra'))).toBe('ultra');
  });

  it('detects quality presets and custom changes', () => {
    const g = applyPreset(defaultSettings().graphics, 'ultra');
    expect(detectPreset(g)).toBe('ultra');
    expect(detectPreset({ ...g, bloom: 0.3 })).toBe('custom');
    expect(recommendPreset({ backend: 'webgpu', vendor: 'amd', architecture: 'rdna-4', description: 'AMD Radeon RX 9070 XT', isFallbackAdapter: false })).toBe('ultra');
    expect(recommendPreset({ backend: 'webgl2', vendor: 'Google', architecture: '', description: 'SwiftShader', isFallbackAdapter: false })).toBe('low');
  });
});

describe('storage', () => {
  it('round-trips settings and recovers from corrupt data', async () => {
    const backend = await fresh();
    const repo = new SettingsRepository(backend);
    const s = defaultSettings();
    s.gameplay.arrMs = 0;
    await repo.save(s);
    expect((await repo.load()).settings.gameplay.arrMs).toBe(0);
    await backend.putKV('settings', 'garbage');
    const loaded = await repo.load();
    expect(loaded.recovered).toBe(true);
    expect(loaded.settings.gameplay.arrMs).toBe(33);
  });

  it('keeps old progress readable when new stages are added (old-save fixture)', async () => {
    const backend = await fresh();
    // A save written before any newer stages existed, with an extra unknown field.
    await backend.putKV('progress', { version: 1, stages: { 'luminous-tide': { unlocked: true, completed: true, bestScore: 5000 }, 'removed-stage': { unlocked: true } }, legacyField: 1 });
    const progress = await new ProgressRepository(backend).load();
    expect(progress.stages['luminous-tide']?.completed).toBe(true);
    expect(progress.stages['folded-sky']).toBeUndefined();
    expect(progress.voyage.completedLegs).toEqual([]);
  });

  it('tells a save from before there were levels from a player who begins', async () => {
    const backend = await fresh();
    const repo = new ProgressRepository(backend);
    await backend.putKV('progress', { version: 1, modesPlayed: { marathon: 12 }, bestByMode: { marathon: 90_000 } });
    const old = await repo.load();
    expect(old).toMatchObject({ seeded: false, xp: 0, all: { sum: {}, best: {} }, modes: {}, achievements: {}, goals: { day: '', counts: {} }, modesPlayed: { marathon: 12 } });
    // Once everything is erased, nothing of before is counted again.
    await repo.save(emptyProgress());
    expect((await repo.load()).seeded).toBe(true);
  });

  it('keeps levels and achievements, and loses no more than what is damaged', async () => {
    const backend = await fresh();
    const repo = new ProgressRepository(backend);
    const p = emptyProgress();
    p.xp = 4200;
    p.achievements['quad'] = '2026-12-27T10:00:00Z';
    p.all.sum['lines'] = 300;
    p.modes['jelly'] = { sum: { games: 3 }, best: { score: 900 }, fastest: {}, last: null };
    p.goals = { day: '2026-12-27', counts: { 'lines.40': 12 } };
    await repo.save(p);
    expect(await repo.load()).toEqual(p);

    await backend.putKV('progress', { ...p, all: 'garbage', modes: { ...p.modes, zen: 7 }, goals: null });
    const saved = await repo.load();
    expect([saved.xp, saved.achievements, saved.modes['jelly']]).toEqual([4200, p.achievements, p.modes['jelly']]);
    expect([saved.all, saved.modes['zen']?.sum, saved.goals]).toEqual([{ sum: {}, best: {} }, {}, { day: '', counts: {} }]);
  });

  it('ranks and caps high scores', async () => {
    const backend = await fresh();
    const repo = new HighScoreRepository(backend);
    for (let i = 0; i < 12; i++) await repo.add(entry(`e${i}`, i * 100), 'score');
    const top = await repo.top('marathon:150', 'score');
    expect(top).toHaveLength(10);
    expect(top[0]?.score).toBe(1100);
    expect(await repo.add(entry('low', 50), 'score')).toEqual({ rank: null, gone: [] });
    const { rank, gone } = await repo.add(entry('best', 9999), 'score');
    expect([rank, gone.map((e) => e.id)]).toEqual([1, ['e2']]);
    // Sprint ranks by time, lower is better.
    const sprint = [entry('a', 0, 50000), entry('b', 0, 40000)].map((e) => ({ ...e, key: 'sprint:40' }));
    for (const e of sprint) await repo.add(e, 'fastest');
    expect((await repo.top('sprint:40', 'fastest'))[0]?.id).toBe('b');
    // Survival ranks by time as well, but the longest game is the best one.
    for (const e of sprint) await repo.add({ ...e, id: `long-${e.id}`, key: 'survival:rising' }, 'longest');
    expect((await repo.top('survival:rising', 'longest')).map((e) => e.id)).toEqual(['long-a', 'long-b']);
  });

  it('keeps three runs of a challenge, and lets go of the replay of one that is driven out', async () => {
    const backend = await fresh();
    const repo = new HighScoreRepository(backend);
    const day = (id: string, score: number): HighScoreEntry => ({ ...entry(id, score), key: 'daily:2026-12-27', replayId: `r-${id}` });
    for (const [id, score] of [['a', 10], ['b', 20], ['c', 30]] as const) await repo.add(day(id, score), 'score');
    const { rank, gone } = await repo.add(day('d', 40), 'score');
    expect([rank, gone.map((e) => e.replayId)]).toEqual([1, ['r-a']]);
    expect(await repo.top('daily:2026-12-27', 'score')).toHaveLength(3);
    const replays = new ReplayRepository(backend);
    await backend.put('replays', { id: 'r-a', date: '2026-12-27', modeId: 'daily', variantId: '2026-12-27', pinned: true, data: '' });
    await replays.pin('r-a', false);
    expect(await backend.get('replays', 'r-a')).toMatchObject({ pinned: false });
  });

  it('deletes the tables that are asked for, and says which runs were in them', async () => {
    const repo = new HighScoreRepository(await fresh());
    for (const [id, key] of [['a', 'custom:m1~x'], ['b', 'custom:m1~y'], ['c', 'custom:m2~x'], ['d', 'marathon:150']]) await repo.add({ ...entry(id!, 10), key: key! }, 'score');
    expect((await repo.remove((key) => key.startsWith('custom:m1~'))).map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect((await repo.all()).map((e) => e.id).sort()).toEqual(['c', 'd']);
  });

  it('accumulates lifetime stats', async () => {
    const backend = await fresh();
    const repo = new StatsRepository(backend);
    await repo.add({ ...emptyStats(), lines: 10, maxCombo: 3 }, 1000);
    const total = await repo.add({ ...emptyStats(), lines: 5, maxCombo: 2 }, 500);
    expect(total.lines).toBe(15);
    expect(total.maxCombo).toBe(3);
    expect(total.games).toBe(2);
    expect(total.playTimeMs).toBe(1500);
    expect(await repo.reset()).toMatchObject({ games: 0, lines: 0, playTimeMs: 0 });
    expect((await repo.load()).games).toBe(0);
  });

  it('exports and imports a save', async () => {
    const a = await fresh();
    await new SettingsRepository(a).save({ ...defaultSettings(), gameplay: { ...defaultSettings().gameplay, dasMs: 90 } });
    await new HighScoreRepository(a).add(entry('x', 1234), 'score');
    await a.put('replays', { id: 'r1', date: '2026-11-03', modeId: 'marathon', variantId: '150', pinned: true, data: 'replay-bytes' });
    const dump = JSON.parse(JSON.stringify(await exportSave(a)));
    expect(dump.app).toBe('tetris-effect');
    const b = await fresh();
    await importSave(b, dump);
    expect((await new SettingsRepository(b).load()).settings.gameplay.dasMs).toBe(90);
    expect((await new HighScoreRepository(b).top('marathon:150', 'score'))[0]?.score).toBe(1234);
    // Replays travel with the scores that link to them.
    expect(await b.get<{ data: string }>('replays', 'r1')).toMatchObject({ data: 'replay-bytes' });
  });

  it('imports a save from before the game was renamed, and nothing of other programs', async () => {
    const a = await fresh();
    await new HighScoreRepository(a).add(entry('x', 1234), 'score');
    const dump = JSON.parse(JSON.stringify(await exportSave(a)));
    const b = await fresh();
    await importSave(b, { ...dump, app: 'prismfall' });
    expect((await new HighScoreRepository(b).top('marathon:150', 'score'))[0]?.score).toBe(1234);
    await expect(importSave(b, { ...dump, app: 'another-program' })).rejects.toThrow();
  });

  it('falls back to web storage without IndexedDB', async () => {
    const backend = await openSaveBackend(null);
    expect(['localstorage', 'memory']).toContain(backend.kind);
    await backend.putKV('k', { a: 1 });
    expect(await backend.getKV('k')).toEqual({ a: 1 });
  });
});
