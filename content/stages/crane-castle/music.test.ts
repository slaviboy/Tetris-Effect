import { describe, expect, test } from 'vitest';
import type { PartGenerator } from '@game/sdk';
import moon from './music/kojo-no-tsuki';
import main from './music/main';
import shinobi from './music/shinobi';
import {
  BELOW, BELOW_BLOSSOM, BLOSSOM, BLOSSOM_CHORDS, CLIMB, CLIMB_CHORDS, DROPS, GATHER, GATHER_CHORDS, GEESE, GEESE_CHORDS, HIDING, LEAP, LEAP_CHORDS, MOON, MOON_CHORDS, MOON_OVER, NIGHT, NIGHT_CHORDS, TILES, TILES_CHORDS,
  broken, changes, lengthOf, line, midiOf, pitchOf, quickening, swept, type NoteEvent,
} from './songs';

const TRACKS = [main, moon, shinobi];
const context = (bars: number, beatsPerBar = 4): never => ({ inst: 'x', bars, beatsPerBar, key: 'D', scale: 'minor', chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'i' })), rand: () => 0.5 }) as never;
const partsOf = (part: PartGenerator | readonly PartGenerator[]): readonly PartGenerator[] => (typeof part === 'function' ? [part] : part);

/** The notes of a phrase: when each begins, how long it is, and its pitches. */
function read(phrase: string): { from: number; long: number; notes: number[] }[] {
  let from = 0;
  return phrase.split(/[\s|]+/).filter(Boolean).flatMap((word) => {
    const [names, long] = word.split(':') as [string, string];
    const at = from;
    from += Number(long);
    return names === '-' ? [] : [{ from: at, long: Number(long), notes: names.split('+').map(midiOf) }];
  });
}
/** Half tones between a pitch and the nearest note of a chord, whatever the octave. */
const offChord = (note: number, tones: readonly number[]): number => Math.min(...tones.map((t) => Math.min((((note - t) % 12) + 12) % 12, (((t - note) % 12) + 12) % 12)));

describe('the instruments', () => {
  test('a drum is rolled in: every gap shorter than the one before, and all of it within its time', () => {
    const strokes = quickening(12, 32, { at: 16, shorter: 0.85 })(context(4)) as NoteEvent[];
    expect(strokes).toHaveLength(12);
    expect(strokes[0]!.step).toBe(16);
    expect(strokes.at(-1)!.step).toBeLessThan(48);
    const gaps = strokes.slice(1).map((e, i) => e.step - strokes[i]!.step);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]! / gaps[i - 1]!).toBeCloseTo(0.85, 6);
    // Loud, then light as they hurry, and swelling again at the end.
    const lightest = Math.min(...strokes.map((e) => e.vel));
    expect(strokes[0]!.vel).toBeGreaterThan(lightest * 1.5);
    expect(strokes.at(-1)!.vel).toBeGreaterThan(lightest * 1.02);
  });

  test('a hand over the strings plays only the five notes, one after the other, upwards or downwards', () => {
    const up = swept('D3', 'D5', 5, { at: 8, each: 32 })(context(2));
    expect(up.map((e) => e.note)).toEqual(['D3', 'Eb3', 'G3', 'A3', 'Bb3', 'D4', 'Eb4', 'G4', 'A4', 'Bb4', 'D5'].map(midiOf));
    for (let i = 1; i < up.length; i++) expect(up[i]!.step).toBeGreaterThan(up[i - 1]!.step);
    expect(up[0]!.step).toBe(8);
    expect(up.at(-1)!.step).toBeLessThan(13);
    expect(swept('D5', 'D3', 5, { at: 0, each: 32 })(context(2)).map((e) => e.note)).toEqual(up.map((e) => e.note).reverse());
  });

  test('a broken chord changes where the chords change', () => {
    const notes = broken('Dm:8 C:8', '1.2.3.4.', { low: 50 })(context(1)).map((e) => e.note);
    expect(notes).toEqual(['D3', 'F3', 'A3', 'D4', 'E3', 'G3', 'C4', 'E4'].map(midiOf));
  });
});

describe('the tunes', () => {
  test('every bar is as long as a bar', () => {
    for (const bars of [NIGHT, NIGHT_CHORDS, BELOW, BLOSSOM, BLOSSOM_CHORDS, BELOW_BLOSSOM, CLIMB, CLIMB_CHORDS, GEESE, GEESE_CHORDS, LEAP, LEAP_CHORDS, GATHER, GATHER_CHORDS]) {
      expect(bars).toHaveLength(8);
      for (const bar of bars) expect(lengthOf(bar), bar).toBe(16);
    }
    for (const bars of [MOON, MOON_CHORDS, MOON_OVER]) {
      expect(bars).toHaveLength(16);
      for (const bar of bars) expect(lengthOf(bar), bar).toBe(16);
    }
    for (const bar of [...TILES, ...TILES_CHORDS, ...DROPS.split('|'), ...HIDING.split('|')]) expect(lengthOf(bar), bar).toBe(16);
  });

  test('what is held for long belongs to the chord under it', () => {
    for (const [tune, chords] of [
      [NIGHT, NIGHT_CHORDS], [BELOW, NIGHT_CHORDS], [BLOSSOM, BLOSSOM_CHORDS], [BELOW_BLOSSOM, BLOSSOM_CHORDS], [CLIMB, CLIMB_CHORDS], [MOON, MOON_CHORDS], [MOON_OVER, MOON_CHORDS], [GEESE, GEESE_CHORDS], [LEAP, LEAP_CHORDS],
    ] as const) {
      const harmony = changes(line(chords));
      for (const n of read(line(tune)).filter((x) => x.long >= 8))
        for (const c of harmony.filter((x) => Math.min(x.from + x.long, n.from + n.long) - Math.max(x.from, n.from) >= 6)) {
          const off = Math.min(...n.notes.map((note) => offChord(note, c.tones)));
          // In the chord, or a whole tone from one of its notes. Never half a tone.
          expect(off, `${n.notes.join('+')} at ${n.from}`).not.toBe(1);
        }
    }
  });

  test('the night on the walls keeps to the five notes of the koto', () => {
    const five = new Set(['D', 'Eb', 'G', 'A', 'Bb'].map(pitchOf));
    for (const tune of [NIGHT, CLIMB, DROPS.split('|'), HIDING.split('|')]) for (const n of read(line(tune))) for (const note of n.notes) expect(five.has(note % 12), line(tune)).toBe(true);
  });

  test('"Kōjō no Tsuki" is the tune that Rentarō Taki wrote, with its raised note', () => {
    // Steps of the minor scale with la = A4 as the fifth: written out from the edition of 1901, in quarters; `#` a half tone up.
    const written = '5:1 5:1 8:1 9:1 | 10:1 9:1 8:2 | 6:1 6:1 5:1 4#:1 | 5:4 | 5:1 5:1 8:1 9:1 | 10:1 9:1 8:2 | 6:1 4:1 5:1.5 5:.5 | 1:4 | 3:1.5 3:.5 2:1 1:1 | 6:1 6:1 5:2 | 4:1 5:1 6:1.5 6:.5 | 5:4 | 5:1 5:1 8:1 9:1 | 10:1 9:1 8:2 | 6:1 4:1 5:1.5 5:.5 | 1:4';
    const scale = [0, 2, 3, 5, 7, 8, 10];
    let at = 0;
    const notes = written.split(/[\s|]+/).map((word) => {
      const [step, long] = word.split(':') as [string, string];
      const n = parseInt(step, 10) - 1;
      const note = [at, midiOf('D4') + scale[n % 7]! + 12 * Math.floor(n / 7) + (step.endsWith('#') ? 1 : 0)];
      at += Number(long) * 4;
      return note;
    });
    expect(read(line(MOON)).map((n) => [n.from, n.notes[0]])).toEqual(notes);
  });
});

describe('the tracks', () => {
  test.each(TRACKS.map((t) => [t.title, t] as const))('%s: every part fits its section and can be played', (_, track) => {
    const played = new Set<string>();
    for (const s of track.sections) {
      expect(s.bars % s.chords.length, s.name).toBe(0);
      const steps = s.bars * track.beatsPerBar * 4;
      for (const [inst, part] of Object.entries(s.parts)) {
        expect(track.instruments[inst], `${s.name}: ${inst}`).toBeDefined();
        played.add(inst);
        for (const generator of partsOf(part)) {
          const [once, twice] = [generator(context(s.bars, track.beatsPerBar)), generator(context(s.bars * 2, track.beatsPerBar))] as [NoteEvent[], NoteEvent[]];
          expect(once.length, `${s.name}: ${inst}`).toBeGreaterThan(0);
          for (const n of once) expect(n.step >= 0 && n.step < steps && n.note >= 24 && n.note <= 104 && n.vel > 0 && n.vel <= 1.2, `${s.name}: ${inst} at ${n.step}: ${n.note}, ${n.vel}`).toBe(true);
          // Played for twice as long it begins again where the section ends: nothing is cut short.
          const key = (step: number, note: number): string => `${step.toFixed(3)}:${note}`;
          const again = new Set(twice.filter((n) => n.step >= steps).map((n) => key(n.step - steps, n.note)));
          if (again.size > 0) for (const n of once) expect(again.has(key(n.step, n.note)), `${s.name}: ${inst} at ${n.step}`).toBe(true);
        }
      }
    }
    expect([...played].sort()).toEqual(Object.keys(track.instruments).sort());
  });

  test('each rises to its loudest part, a tone higher than it began, and comes to rest again', () => {
    for (const track of TRACKS) {
      const loud = track.sections.map((s) => s.intensity);
      const peak = loud.indexOf(Math.max(...loud));
      expect(track.sections[peak]!.kind, track.id).toBe('drop');
      expect(track.sections[peak]!.up, track.id).toBe(2);
      expect(track.sections.filter((s) => s.up).length, track.id).toBe(1);
      expect(peak, track.id).toBeGreaterThan(loud.length / 2);
      expect(loud.at(-1)!, track.id).toBeLessThan(0.3);
      expect(track.sections.some((s) => s.kind === 'break'), track.id).toBe(true);
      const seconds = (track.sections.reduce((n, s) => n + s.bars, 0) * track.beatsPerBar * 60) / track.bpm;
      expect(seconds, track.id).toBeGreaterThan(150);
      expect(seconds, track.id).toBeLessThan(320);
    }
  });
});
