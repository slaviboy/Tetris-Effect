import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORLD_THEMES } from '../src/stages/schema';
import { addRows, blockShades, coloured, nextOrder, renamed, rgbOf, THEMES } from './new-world.ts';

const template = (file: string): string => readFileSync(join(import.meta.dirname, '../content/template', file), 'utf8');

describe('a new level from the starter', () => {
  it('carries its own names everywhere', () => {
    for (const file of ['stage.json', 'stage.ts', 'field.ts', 'living.json', 'music/main.ts', 'level.test.ts']) {
      const text = renamed(template(file), 'paper-moon', 'Paper Moon');
      expect(text, file).not.toMatch(/new-level|newLevel|New Level/);
    }
    const manifest = JSON.parse(renamed(template('stage.json'), 'paper-moon', 'Paper Moon')) as { id: string; name: string; environment: { layers: { type: string }[] }; music: { defaultTrack: string; tracks: { id: string }[] } };
    expect(manifest.id).toBe('paper-moon');
    expect(manifest.name).toBe('Paper Moon');
    expect(manifest.environment.layers.map((l) => l.type)).toContain('paperMoonField');
    expect(manifest.music.tracks[0]!.id).toBe(manifest.music.defaultTrack);
    expect(renamed(template('field.ts'), 'paper-moon', 'Paper Moon')).toContain("type: 'paperMoonField'");
    expect(renamed(template('music/main.ts'), 'paper-moon', 'Paper Moon')).toContain("id: 'paper-moon-main'");
  });

  it('gives the seven pieces shades of one colour', () => {
    const shades = blockShades('#37d6a0');
    expect(new Set(Object.values(shades)).size).toBe(7);
    const base = rgbOf('#37d6a0');
    for (const hex of Object.values(shades)) rgbOf(hex).forEach((v, i) => expect(Math.abs(v - base[i]!)).toBeLessThan(0.09));
  });

  it('puts the two chosen colours where they belong', () => {
    const m = coloured(JSON.parse(template('stage.json')), '#37d6a0', '#ff9a5a') as { palette: { accent: string; secondary: string }; lighting: { accents: { color: string }[] }; blocks: { palette: { S: string } } };
    expect([m.palette.accent, m.palette.secondary, m.lighting.accents[0]!.color, m.lighting.accents[1]!.color, m.blocks.palette.S]).toEqual(['#37d6a0', '#ff9a5a', '#37d6a0', '#ff9a5a', '#37d6a0']);
  });

  it('can stand under every tab of the level chooser', () => {
    expect(THEMES).toEqual(WORLD_THEMES);
    expect(THEMES).toContain((JSON.parse(template('stage.json')) as { theme: string }).theme);
  });

  it('comes after the last level', () => {
    expect(nextOrder([10, 74, 12, 1000])).toBe(75);
    expect(nextOrder([])).toBe(1);
  });

  it('adds its rows to the first table of a section, once', () => {
    const doc = ['# Doc', '', '## 6. Pictures', '', '| File | O |', '|---|---|', '| `a` | x |', '', '## 7. Music', '', '| `m` | y |'].join('\n');
    const once = addRows(doc, '## 6. Pictures', ['| `b` | x |']);
    expect(once.split('\n').slice(6, 9)).toEqual(['| `a` | x |', '| `b` | x |', '']);
    expect(addRows(once, '## 6. Pictures', ['| `b` | x |'])).toBe(once);
    expect(() => addRows(doc, '## 9. None', ['| `b` |'])).toThrow(/no section/);
  });
});
