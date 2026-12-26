import { describe, expect, test } from 'vitest';
import type { PartGenerator } from '@game/sdk';
import fires from './music/five-fires';
import main from './music/main';
import meng from './music/meng-jiangnu';
import {
  ANSWER, BELOW, BELOW_SUNLIT, CALL, CLIMB, CLIMB_CHORDS, COUNT, COUNTED, MENG, MENG_CHORDS, MENG_OVER, NORTH, NORTH_CHORDS, RIDERS, RIDERS_CHORDS, SNOW, STANDARDS, STANDARDS_CHORDS, SUNLIT, SUNLIT_CHORDS, WATCH, WATCH_CHORDS,
  broken, changes, lengthOf, line, midiOf, pitchOf, rolled, swept, type NoteEvent,
} from './songs';

const TRACKS = [main, meng, fires];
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
  test('five fingers roll a note for as long as it lasts, and end on time', () => {
    const roll = rolled('A4:3 -:1 D5:4', { vel: 0.5 })(context(1)).filter((e) => e.step < 8);
    expect(roll.filter((e) => e.note === midiOf('A4')).map((e) => e.step)).toEqual([0, 0.75, 1.5, 2.25]);
    expect(roll.every((e) => e.step >= 4 || e.step + e.dur <= 3)).toBe(true);
    // Struck, then lighter, then swelling towards the end.
    const [first, second] = roll as [NoteEvent, NoteEvent];
    expect(first.vel).toBeGreaterThan(second.vel);
    expect(roll[3]!.vel).toBeGreaterThan(second.vel);
  });

  test('a hand over the strings plays only the five notes, one after the other, upwards or downwards', () => {
    const up = swept('D3', 'D5', 5, { at: 8, each: 32 })(context(2));
    expect(up.map((e) => e.note)).toEqual(['D3', 'F3', 'G3', 'A3', 'C4', 'D4', 'F4', 'G4', 'A4', 'C5', 'D5'].map(midiOf));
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
    for (const bars of [WATCH, WATCH_CHORDS, BELOW, SUNLIT, SUNLIT_CHORDS, BELOW_SUNLIT, CLIMB, CLIMB_CHORDS, MENG, MENG_CHORDS, MENG_OVER, NORTH, NORTH_CHORDS, STANDARDS, STANDARDS_CHORDS]) {
      expect(bars).toHaveLength(8);
      for (const bar of bars) expect(lengthOf(bar), bar).toBe(16);
    }
    for (const bar of [...RIDERS, ...RIDERS_CHORDS, ...SNOW.split('|')]) expect(lengthOf(bar), bar).toBe(16);
    expect(lengthOf(CALL)).toBe(32);
    expect(lengthOf(ANSWER)).toBe(32);
  });

  test('what is held for long belongs to the chord under it', () => {
    for (const [tune, chords] of [
      [WATCH, WATCH_CHORDS], [BELOW, WATCH_CHORDS], [SUNLIT, SUNLIT_CHORDS], [BELOW_SUNLIT, SUNLIT_CHORDS], [CLIMB, CLIMB_CHORDS], [MENG, MENG_CHORDS], [MENG_OVER, MENG_CHORDS], [NORTH, NORTH_CHORDS], [STANDARDS, STANDARDS_CHORDS],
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

  test('the frontier and the old song keep to their five notes', () => {
    const five = new Set(['D', 'F', 'G', 'A', 'C'].map(pitchOf));
    for (const tune of [WATCH, SUNLIT, CLIMB, MENG, NORTH, RIDERS, SNOW.split('|')]) for (const n of read(line(tune))) for (const note of n.notes) expect(five.has(note % 12), line(tune)).toBe(true);
  });

  test('Meng Jiangnü is the tune that was written down in Wuxi', () => {
    // The Essen collection, Han 1, no. 470: steps of the scale with do = F, and sixteenths.
    const written = '1:2 1:4 2:2 3:3 2:1 3:4 | 5:3 6:1 5:2 3:2 2:8 | 2:2 5:2 3:2 2:2 1:2 2:2 3:4 | 2:3 1:1 6,:2 1:2 5,:8 | 5,:3 6,:1 1:4 2:4 3:3 5:1 | 2:2 1:4 5,:2 6,:8 | 6,:2 2:2 1:2 6,:2 5,:3 6,:1 1:4 | 2:3 1:1 6,:2 1:2 5,:8';
    const scale = [0, 0, 2, 4, 5, 7, 9, 11];
    const notes = written.split(/[\s|]+/).map((word) => {
      const [step, long] = word.split(':') as [string, string];
      return [midiOf('F4') + scale[Number(step[0])]! - (step.endsWith(',') ? 12 : 0), Number(long)];
    });
    expect(read(line(MENG)).map((n) => [n.notes[0], n.long])).toEqual(notes);
  });

  test('the drums give the signals of 1466: one stroke to five', () => {
    expect(COUNT.map((bar) => bar.split('').filter((c) => c !== '.').length)).toEqual([1, 2, 3, 4, 5]);
    for (const bar of COUNT) expect(bar).toHaveLength(16);
    expect(COUNTED.split('|').slice(0, 5)).toEqual([...COUNT]);
    expect(COUNTED.split('|')).toHaveLength(8);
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
