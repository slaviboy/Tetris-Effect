import { describe, expect, it } from 'vitest';
import { SCALES, keyRoot, parseChord, type ScaleName } from '../sequencer/theory';
import { chordLadder, touchPhrase, type TouchKind } from './playAlong';

const KINDS: TouchKind[] = ['move', 'rotate', 'softDrop', 'hardDrop', 'lock', 'hold', 'clear', 'spin', 'levelUp'];

/** Pitch classes of a key's scale. */
const inScale = (key: string, scale: ScaleName): Set<number> => new Set(SCALES[scale].map((s) => (keyRoot(key) + s) % 12));

describe('play-along notes', () => {
  it('only ever plays notes of the scale, in every key, scale, chord and moment', () => {
    for (const key of ['C', 'F#', 'Bb', 'A']) {
      for (const scale of Object.keys(SCALES) as ScaleName[]) {
        const allowed = inScale(key, scale);
        for (const symbol of ['i', 'iv', 'V', 'VI7', 'iisus4', 'iiiadd9']) {
          const chord = parseChord(symbol);
          for (const kind of KINDS) {
            for (const column of [0, 0.33, 1]) {
              const phrase = touchPhrase(kind, key, scale, chord, { column, lines: 4, combo: 5, strength: 1, direction: -1 });
              expect(phrase.notes.length).toBeGreaterThan(0);
              for (const n of phrase.notes) expect(allowed.has(((n.note % 12) + 12) % 12), `${kind} over ${symbol} in ${key} ${scale}`).toBe(true);
            }
          }
        }
      }
    }
  });

  it('climbs as the piece moves right and descends as it moves left', () => {
    const chord = parseChord('i');
    const at = (column: number): number => touchPhrase('move', 'A', 'minor', chord, { column }).notes[0]!.note;
    expect(at(1)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(0));
    // The whole well spans at least an octave.
    expect(at(1) - at(0)).toBeGreaterThanOrEqual(12);
  });

  it('builds the ladder from chord tones, low to high', () => {
    const ladder = chordLadder('C', 'major', parseChord('I'));
    expect(ladder).toEqual([60, 64, 67, 72, 76, 79, 84]);
  });

  it('turns towards the next chord tone in the direction of the turn', () => {
    const chord = parseChord('i');
    const cw = touchPhrase('rotate', 'D', 'dorian', chord, { column: 0.5, direction: 1 }).notes;
    const ccw = touchPhrase('rotate', 'D', 'dorian', chord, { column: 0.5, direction: -1 }).notes;
    expect(cw[1]!.note).toBeGreaterThan(cw[0]!.note);
    expect(ccw[1]!.note).toBeLessThan(ccw[0]!.note);
  });

  it('runs further up the chord for bigger clears and starts higher with a combo', () => {
    const chord = parseChord('VI');
    const run = (lines: number, combo = 0) => touchPhrase('clear', 'E', 'minor', chord, { lines, combo }).notes;
    expect(run(1).length).toBeLessThan(run(2).length);
    expect(run(2).length).toBeLessThan(run(3).length);
    // A QUAD ends with the whole chord ringing together.
    const quad = run(4);
    const top = Math.max(...quad.map((n) => n.at));
    expect(quad.filter((n) => n.at === top).length).toBeGreaterThanOrEqual(3);
    expect(run(1, 2)[0]!.note).toBeGreaterThan(run(1, 0)[0]!.note);
    // Every run rises.
    const single = run(1);
    expect(single[1]!.note).toBeGreaterThan(single[0]!.note);
  });

  it('lands harder the further a piece dropped, and never clips', () => {
    const chord = parseChord('iv');
    const soft = touchPhrase('hardDrop', 'G', 'minor', chord, { strength: 0 }).notes[0]!.vel;
    const hard = touchPhrase('hardDrop', 'G', 'minor', chord, { strength: 1 }).notes[0]!.vel;
    expect(hard).toBeGreaterThan(soft);
    for (const kind of KINDS) for (const n of touchPhrase(kind, 'G', 'minor', chord, { strength: 1, lines: 4, combo: 9 }).notes) expect(n.vel).toBeLessThanOrEqual(1);
  });

  it('rate-limits what a held key repeats, and nothing else', () => {
    const chord = parseChord('i');
    expect(touchPhrase('move', 'C', 'minor', chord).gap).toBeGreaterThan(0);
    expect(touchPhrase('softDrop', 'C', 'minor', chord).gap).toBeGreaterThan(1);
    expect(touchPhrase('clear', 'C', 'minor', chord).gap).toBe(0);
    expect(touchPhrase('hardDrop', 'C', 'minor', chord).gap).toBe(0);
  });
});
