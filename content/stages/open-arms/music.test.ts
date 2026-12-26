import { describe, expect, test } from 'vitest';
import type { PartGenerator } from '@game/sdk';
import wings from './music/abre-alas';
import main from './music/main';
import odeon from './music/odeon';
import {
  ANSWER, COUNTDOWN, MIDNIGHT, MIDNIGHT_CHORDS, NIGHT, NIGHT_CHORDS, ODEON_B, ODEON_BASS, ODEON_B_CHORDS, ODEON_B_UNDER, ODEON_CHORDS, ODEON_RIGHT, TELECOTECO, WINGS, WINGS_CHORDS, WINGS_OVER, WINGS_VAMP,
  changes, footed, held, lengthOf, line, midiOf, pitchOf, slower, strummed, sung, type NoteEvent,
} from './songs';

const TRACKS = [main, wings, odeon];
const context = (bars: number, beatsPerBar = 4): never => ({ inst: 'x', bars, beatsPerBar, key: 'D', scale: 'major', chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'I' })), rand: () => 0.5 }) as never;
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

describe('notes and chords by name', () => {
  test('notes', () => {
    expect([midiOf('C4'), midiOf('A4'), midiOf('Bb3'), midiOf('F##2')]).toEqual([60, 69, 58, 43]);
    // B sharp sounds like the C above it, in the octave of the B.
    expect(midiOf('B#3')).toBe(60);
    expect(pitchOf('E#')).toBe(5);
    expect(() => midiOf('H4')).toThrow();
    expect(() => pitchOf('A#b')).toThrow();
  });

  test('chords', () => {
    expect(changes('Dmaj7:16 | Bbm/Db:8 G#m7b5:8').map(({ from, long, root, bass }) => [from, long, root, bass])).toEqual([[0, 16, 2, 2], [16, 8, 10, 1], [24, 8, 8, 8]]);
    expect(changes('G#dim/F:4')[0]!.tones.map((t) => t % 12).sort((a, b) => a - b)).toEqual([2, 5, 8, 11]);
    expect(() => changes('Dmaj11:4')).toThrow();
  });

  test('chords are held, strummed and walked on', () => {
    const chords = 'C:16 | Am/E:16';
    const long = held(chords, { low: 60 })(context(4));
    expect(long.filter((e) => e.step === 16).map((e) => e.note).sort()).toEqual([60, 64, 69]);
    expect(new Set(long.map((e) => e.step))).toEqual(new Set([0, 16, 32, 48]));
    const strokes = strummed(chords, 'x.......o.......', { low: 60, roll: 0 })(context(2));
    expect(strokes.filter((e) => e.step === 8)[0]!.vel).toBeLessThan(strokes[0]!.vel);
    expect(footed(chords, '1...5...8...5...', { low: 28 })(context(2)).map((e) => e.note)).toEqual([36, 31, 48, 31, 28, 28, 40, 28]);
    expect(sung('A4:4 -:4', { up: 12 })(context(1)).map((e) => [e.step, e.note])).toEqual([[0, 81], [8, 81]]);
  });
});

describe('the tunes', () => {
  test('every bar is as long as a bar', () => {
    for (const bars of [NIGHT, NIGHT_CHORDS, MIDNIGHT, MIDNIGHT_CHORDS, ANSWER, WINGS, WINGS_CHORDS, WINGS_OVER, [WINGS_VAMP]]) for (const bar of bars) expect(lengthOf(bar), bar).toBe(16);
    for (const bars of [ODEON_BASS, ODEON_RIGHT, ODEON_CHORDS, ODEON_B, ODEON_B_UNDER, ODEON_B_CHORDS]) {
      expect(bars).toHaveLength(16);
      for (const bar of bars) expect(lengthOf(bar), bar).toBe(8);
    }
    expect(TELECOTECO.length).toBe(16);
    expect(slower('A4:2 -:3', 2)).toBe('A4:4 -:6');
  });

  test('what is held for long belongs to the chord under it', () => {
    for (const [tune, chords] of [[NIGHT, NIGHT_CHORDS], [MIDNIGHT, MIDNIGHT_CHORDS], [ANSWER, MIDNIGHT_CHORDS], [WINGS, WINGS_CHORDS], [WINGS_OVER, WINGS_CHORDS], [ODEON_BASS, ODEON_CHORDS], [ODEON_B, ODEON_B_CHORDS]] as const) {
      const harmony = changes(line(chords));
      const notes = read(line(tune)).filter((n) => n.long >= 8);
      for (const n of notes)
        for (const c of harmony.filter((x) => x.from < n.from + n.long && x.from + x.long > n.from && Math.min(x.from + x.long, n.from + n.long) - Math.max(x.from, n.from) >= 6)) {
          const off = Math.min(...n.notes.map((note) => offChord(note, c.tones)));
          // In the chord, or a whole tone from one of its notes: a ninth, a sixth, a fourth. Never half a tone.
          expect(off, `${n.notes.join('+')} at ${n.from}`).not.toBe(1);
        }
    }
  });

  test('the theme opens its arms three times, each time from a lower step', () => {
    const tops = [0, 2, 4].map((bar) => read(NIGHT[bar]!));
    const reach = tops.map((notes) => Math.max(...notes.flatMap((n) => n.notes)) - notes[0]!.notes[0]!);
    for (const r of reach) expect(r).toBeGreaterThanOrEqual(7);
    const high = tops.map((notes) => Math.max(...notes.flatMap((n) => n.notes)));
    expect(high[0]!).toBeGreaterThan(high[1]!);
    expect(high[1]!).toBeGreaterThan(high[2]!);
  });

  test('ten strokes, each higher than the last, and the next beat is midnight', () => {
    const strokes = read(COUNTDOWN);
    expect(strokes).toHaveLength(10);
    strokes.forEach((s, i) => expect(s.from).toBe(i * 4));
    for (let i = 1; i < 10; i++) expect(strokes[i]!.notes[0]!).toBeGreaterThan(strokes[i - 1]!.notes[0]!);
    const build = main.sections.findIndex((s) => s.name === 'ten, nine, eight');
    const rung = partsOf(main.sections[build]!.parts['bells']!)[0]!(context(main.sections[build]!.bars));
    expect(rung).toHaveLength(10);
    // The last stroke is one beat before the section is over, and the section after it is the drop.
    expect(rung.at(-1)!.step).toBe(main.sections[build]!.bars * 16 - 4);
    expect(main.sections[build + 1]!.kind).toBe('drop');
    // It leads up to the note the song begins on.
    expect((midiOf('D5') - rung.at(-1)!.note + 120) % 12).toBe(1);
  });

  test('both hands of the pianist make the harmony that the other instruments are told', () => {
    const harmony = changes(line(ODEON_CHORDS));
    let [right, all] = [0, 0];
    for (const n of read(line(ODEON_RIGHT))) {
      const c = harmony.findLast((x) => x.from <= n.from)!;
      for (const note of n.notes) {
        all++;
        if (offChord(note, c.tones) === 0) right++;
      }
    }
    expect(right / all).toBeGreaterThan(0.75);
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
          for (const n of once) expect(n.step >= 0 && n.step < steps && n.note >= 24 && n.note <= 104 && n.vel > 0 && n.vel <= 1.2, `${s.name}: ${inst} at ${n.step}: ${n.note}`).toBe(true);
          // Played for twice as long it begins again where the section ends: nothing is cut short.
          const key = (step: number, note: number): string => `${step.toFixed(3)}:${note}`;
          const again = new Set(twice.filter((n) => n.step >= steps).map((n) => key(n.step - steps, n.note)));
          if (again.size > 0) for (const n of once) expect(again.has(key(n.step, n.note)), `${s.name}: ${inst} at ${n.step}`).toBe(true);
        }
      }
    }
    expect([...played].sort()).toEqual(Object.keys(track.instruments).sort());
    expect(played.has(track.stinger!)).toBe(true);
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
      expect(seconds, track.id).toBeLessThan(260);
    }
  });
});
