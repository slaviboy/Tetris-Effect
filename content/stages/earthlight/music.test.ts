import { describe, expect, test } from 'vitest';
import type { PartGenerator } from '@game/sdk';
import main from './music/main';
import month from './music/month';
import sixth from './music/one-sixth';
import { ALONE, AWAY, CALL, CALL_CHORDS, DAWN_CHORDS, HOP_CHORDS, LEAP, LIGHT_NEEDS, MONTH, NIGHT_CHORDS, OPEN, PACE, RISE_CHORDS, YEAR_CHORDS, bounced, changes, footed, held, lengthOf, line, midiOf, pitchOf, read, rippled, strikes, sung } from './songs';

const context = (bars: number): never => ({ inst: 'x', bars, beatsPerBar: 4, key: 'B', scale: 'minor', chords: [], rand: () => 0.5 }) as never;
const partsOf = (part: PartGenerator | readonly PartGenerator[]): readonly PartGenerator[] => (typeof part === 'function' ? [part] : part);
/** Half tones between a pitch and the nearest note of a chord, whatever the octave. */
const offChord = (note: number, tones: readonly number[]): number => Math.min(...tones.map((t) => Math.min((((note - t) % 12) + 12) % 12, (((t - note) % 12) + 12) % 12)));
/** Everything that lies over a chord for a beat or longer fits it: in it, or a whole tone from one of its notes. */
function fits(tune: string, chords: string, late = 0): void {
  const harmony = changes(chords);
  const long = lengthOf(chords);
  for (const n of read(tune).filter((x) => x.long >= 4)) {
    const from = (n.from + late) % long;
    for (const c of harmony.filter((x) => Math.min(x.from + x.long, from + n.long) - Math.max(x.from, from) >= 4)) expect(Math.min(...n.notes.map((note) => offChord(note, c.tones))), `${n.notes.join('+')} at ${n.from} over ${c.tones.join(' ')}`).not.toBe(1);
  }
}

describe('notes and chords by name', () => {
  test('are read', () => {
    expect([midiOf('C4'), midiOf('A4'), midiOf('Bb3'), midiOf('E#5')]).toEqual([60, 69, 58, 77]);
    expect(() => midiOf('H4')).toThrow();
    expect(() => pitchOf('A##')).toThrow();
    expect(changes('Bm9:16 | F#/A#:8')[1]).toMatchObject({ from: 16, long: 8, root: 6, bass: 10 });
    expect(() => changes('Bm13:4')).toThrow();
  });
  test('are played', () => {
    expect(sung('A4:4 -:4', { up: 12, late: 2 })(context(1)).map((e) => [e.step, e.note])).toEqual([[2, 81], [10, 81]]);
    expect(held('C:16', { low: 60 })(context(2)).map((e) => e.step)).toEqual([0, 0, 0, 16, 16, 16]);
    expect(footed('C:16', '1...5...8.......', { low: 28 })(context(1)).map((e) => e.note)).toEqual([36, 31, 48]);
    expect(rippled('C:16', { low: 60, every: 2 })(context(1)).map((e) => e.note)).toEqual([60, 64, 67, 64, 60, 64, 67, 64]);
  });
  test('fill their bars', () => {
    for (const bars of [CALL, OPEN, CALL_CHORDS, DAWN_CHORDS, RISE_CHORDS]) for (const bar of bars) expect(lengthOf(bar), bar).toBe(16);
    for (const bars of [HOP_CHORDS, YEAR_CHORDS, NIGHT_CHORDS]) for (const bar of bars) expect(lengthOf(bar), bar).toBe(32);
    for (const bar of [...LEAP, ...ALONE]) expect(lengthOf(bar), bar).toBe(32);
  });
});

describe('the rules the tracks go by', () => {
  test('an answer needs as long as light from the Moon to the Earth', () => {
    expect(Math.abs((AWAY * 60) / PACE / 4 - LIGHT_NEEDS)).toBeLessThan(0.01);
    expect(main.bpm).toBe(PACE);
    // At first one of them waits for the other: nothing of the call sounds while the answer comes.
    for (const n of read(line(CALL))) expect((n.from % 16) + n.long).toBeLessThanOrEqual(AWAY);
    // Later both sing at once, and what is sung fits what comes back.
    fits(line(OPEN), line(CALL_CHORDS));
    fits(line(CALL), line(CALL_CHORDS));
    fits(line(CALL), line(CALL_CHORDS), AWAY);
  });
  test('what bounces comes back sooner every time and lies still when the next one falls', () => {
    for (const [whole, kept] of [[32, 0.75], [64, 0.875]] as const) {
      const at = strikes(whole, kept);
      expect(at[0]).toBe(0);
      expect(at[1]).toBeCloseTo(8, 9);
      const gaps = at.slice(1).map((v, i) => v - at[i]!);
      for (let i = 1; i < gaps.length; i++) expect(gaps[i]! / gaps[i - 1]!).toBeCloseTo(kept, 9);
      // All the strikes there would ever be, added up.
      expect(at.at(-1)! + (gaps.at(-1)! * kept) / (1 - kept)).toBeCloseTo(whole, 6);
    }
    const notes = bounced(line(HOP_CHORDS), 32, 0.75, { low: 64 })(context(8));
    expect(notes.filter((n) => n.step % 32 === 0)).toHaveLength(4);
    for (const n of notes) expect(offChord(n.note, changes(line(HOP_CHORDS)).findLast((c) => c.from <= n.step)!.tones)).toBe(0);
    fits(line(LEAP), line(HOP_CHORDS));
  });
  test('a month has twenty-nine days and a half', () => {
    expect(lengthOf(MONTH) / 2).toBe(29.5);
    // It stands at its old place in the bar only after sixteen rounds.
    const places = new Set(Array.from({ length: 16 }, (_, i) => (i * lengthOf(MONTH)) % 16));
    expect(places.size).toBe(16);
    fits(line(ALONE), line(YEAR_CHORDS));
    // Whatever chord it meets, the ring never rubs against its lowest notes: it keeps to six tones of the key.
    for (const n of read(MONTH)) expect(['F#', 'G#', 'A#', 'C#', 'D#'].map(pitchOf)).toContain(n.notes[0]! % 12);
  });
});

describe('the three tracks', () => {
  test.each([main, sixth, month].map((t) => [t.title, t] as const))('%s has a shape the level can follow', (_, track) => {
    const kinds = track.sections.map((s) => s.kind);
    for (const kind of ['intro', 'verse', 'build', 'drop', 'break', 'outro']) expect(kinds).toContain(kind);
    const loudest = track.sections.reduce((a, b) => (b.intensity > a.intensity ? b : a));
    expect(loudest.kind).toBe('drop');
    const bars = track.sections.reduce((n, s) => n + s.bars, 0);
    const seconds = (bars * 4 * 60) / track.bpm;
    expect(seconds).toBeGreaterThan(140);
    expect(seconds).toBeLessThan(280);
    for (const s of track.sections)
      for (const [inst, part] of Object.entries(s.parts)) {
        expect(track.instruments, `${s.name}: ${inst}`).toHaveProperty(inst);
        for (const p of partsOf(part as never)) for (const e of p(context(s.bars))) expect(e.step).toBeLessThan(s.bars * 16);
      }
  });
});
