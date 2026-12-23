import { describe, expect, it } from 'vitest';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import piece from './music/main';

type Note = ReturnType<PartGenerator>[number];

const BAR = piece.beatsPerBar * 4;
/** The keynote in the octave the parts are counted from, and the mode above it. */
const KEYNOTE = 58;
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

/** What one instrument plays in a section, in time order, as if the section were `bars` long. */
function play(section: SectionSpec, inst: string, bars = section.bars): Note[] {
  const part = section.parts[inst] ?? [];
  const generators = (Array.isArray(part) ? part : [part]) as readonly PartGenerator[];
  // Every part of this piece is written out, so the chords are never asked for.
  const chords = section.chords.map((symbol) => ({ degree: 1, tones: [1, 3, 5], symbol }));
  const notes = generators.flatMap((generator) => generator({ inst, bars, beatsPerBar: piece.beatsPerBar, key: piece.key, scale: piece.scale, chords, rand: () => 0.5 }));
  return notes.sort((a, b) => a.step - b.step || a.note - b.note);
}
const section = (name: string): SectionSpec => {
  const found = piece.sections.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no section "${name}"`);
  return found;
};
/** The scale step of a note: 1 for the keynote below middle C, 8 for its octave, 0 and less below it. */
function degree(note: number): number {
  const octave = Math.floor((note - KEYNOTE) / 12);
  const step = DORIAN.indexOf(note - KEYNOTE - 12 * octave);
  expect(step, `note ${note} is in the mode`).toBeGreaterThanOrEqual(0);
  return 1 + step + 7 * octave;
}
const degrees = (notes: readonly Note[]): number[] => notes.map((note) => degree(note.note));
const gaps = (values: readonly number[]): number[] => values.slice(1).map((value, i) => value - (values[i] as number));

describe('Compass and Gold Leaf', () => {
  it('is the track the world was promised', () => {
    expect([piece.id, piece.title, piece.bpm, piece.beatsPerBar, piece.key, piece.scale]).toEqual(['star-atlas-main', 'Compass and Gold Leaf', 62, 4, 'Bb', 'dorian']);
  });

  it('plays only instruments it declares, and all of them', () => {
    const declared = Object.keys(piece.instruments).sort();
    for (const s of piece.sections) for (const inst of Object.keys(s.parts)) expect(declared).toContain(inst);
    const heard = new Set(piece.sections.flatMap((s) => Object.keys(s.parts).filter((inst) => play(s, inst).length > 0)));
    expect([...heard].sort()).toEqual(declared);
    expect(declared.length).toBeLessThanOrEqual(14);
    expect(declared).toContain(piece.stinger);
  });

  it('fills every section exactly: played for twice as long, each part starts again where the section ends', () => {
    const score = (notes: readonly Note[], from: number): string => notes.map((note) => `${note.step - from}:${note.note}`).join(' ');
    for (const s of piece.sections) {
      expect(s.bars % s.chords.length).toBe(0);
      for (const inst of Object.keys(s.parts)) {
        const end = s.bars * BAR;
        for (const note of play(s, inst)) {
          expect(note.step).toBeLessThan(end);
          expect(note.vel).toBeGreaterThan(0);
          expect(note.vel).toBeLessThanOrEqual(1);
        }
        // The turning of a leaf happens once.
        if (piece.instruments[inst]?.kind === 'riser') continue;
        const twice = play(s, inst, s.bars * 2);
        expect(score(twice.filter((note) => note.step >= end), end), `${inst} in "${s.name}"`).toBe(score(twice.filter((note) => note.step < end), 0));
      }
    }
  });

  it('is drawn, gilded, left to one candle, and sings last', () => {
    expect(piece.sections.map((s) => s.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'drop', 'outro']);
    const loop = piece.sections.slice(piece.loopFrom);
    const seconds = (loop.reduce((bars, s) => bars + s.bars, 0) * piece.beatsPerBar * 60) / piece.bpm;
    expect(seconds).toBeGreaterThan(135);
    expect(seconds).toBeLessThan(240);
    const ranked = [...loop].sort((a, b) => b.intensity - a.intensity);
    expect(ranked.map((s) => s.kind).slice(0, 2)).toEqual(['drop', 'drop']);
    expect(ranked[0]?.name).toBe('the beast steps out');
    expect(ranked.at(-1)?.kind).toBe('break');
  });

  it('keeps one ground from the first bar to the last, each step a degree wider than the one before', () => {
    const cycle = degrees(play(section('outline'), 'ground', 4));
    expect(gaps([...cycle, cycle[0] as number])).toEqual([1, -2, 3, -4, 5, -6, 3]);
    for (const s of piece.sections) {
      // By candlelight the pen keeps it, on its lowest string.
      const bass = s.kind === 'break' ? play(s, 'pen').filter((note) => note.step % 8 === 0 && note.dur >= 8) : play(s, 'ground');
      const sung = degrees(bass);
      expect(sung, s.name).toEqual(Array.from({ length: sung.length }, (_, i) => cycle[i % cycle.length]));
      expect(sung).toHaveLength((s.bars / 4) * cycle.length);
    }
  });

  it('never lifts the pen, and opens the compass one step at a time', () => {
    for (const name of ['outline', 'cross-hatching', 'gold leaf', 'the beast steps out']) {
      const line = play(section(name), 'pen');
      expect(line.map((note) => note.step)).toEqual(Array.from({ length: section(name).bars * BAR }, (_, i) => i));
    }
    const first = degrees(play(section('outline'), 'pen')).slice(0, 32);
    expect(gaps(first).filter((leap) => leap >= 4)).toEqual([4, 5, 6, 7, 5]);
    // The gold falls on the stars: 6, 7, 8 and 9 sixteenths apart, a link of two, and closing again.
    const stars = play(section('gold size'), 'gold').map((note) => note.step);
    expect(gaps(stars)).toEqual([6, 7, 8, 11, 9, 8, 7]);
  });

  it('hatches with the same line in a mirror', () => {
    for (const [name, all] of [['gold leaf', true], ['cross-hatching', false], ['the beast steps out', false]] as const) {
      const pen = new Map(play(section(name), 'pen').map((note) => [note.step, degree(note.note)]));
      const hatch = play(section(name), 'hatch');
      if (all) expect(hatch).toHaveLength(pen.size);
      for (const note of hatch) expect(degree(note.note) + (pen.get(note.step) as number)).toBe(8);
    }
  });

  it('sings the beast once: a ninth in range, with rests, the same four leaps written large', () => {
    const singing = piece.sections.filter((s) => 'beast' in s.parts);
    expect(singing.map((s) => s.name)).toEqual(['the beast steps out']);
    const tune = play(section('the beast steps out'), 'beast');
    const notes = tune.map((note) => note.note);
    expect(Math.max(...notes) - Math.min(...notes)).toBeLessThanOrEqual(19);
    const steps = degrees(tune);
    expect(gaps(steps).filter((leap) => leap >= 4)).toEqual([4, 5, 6, 7]);
    // Every phrase starts from the same two notes after a beat of rest, three bars apart until the widest leap.
    const starts = tune.filter((note, i) => steps[i] === 5 && steps[i + 1] === 6 && note.step % BAR === 4).map((note) => Math.floor(note.step / BAR));
    expect(starts).toEqual([0, 3, 6, 9, 13, 15]);
    for (const bar of starts) expect(tune.some((note) => note.step >= bar * BAR && note.step < bar * BAR + 4)).toBe(false);
    // A bell touches each star on the downbeat before the tune gets there.
    const bells = play(section('the beast steps out'), 'gold').map((note) => [note.step / BAR, degree(note.note) % 7]);
    for (const bar of starts) {
      const star = tune.find((note) => note.step === bar * BAR + 8) as Note;
      expect(bells).toContainEqual([bar, degree(star.note) % 7]);
    }
  });

  it('gives the beast a reflection that turns every step the other way', () => {
    const tune = new Map(play(section('the beast steps out'), 'beast').map((note) => [note.step, degree(note.note)]));
    const reflection = play(section('the beast steps out'), 'shadow');
    expect(reflection[0]?.step).toBe(6 * BAR + 4);
    expect(reflection.map((note) => note.step)).toEqual([...tune.keys()].filter((step) => step >= 6 * BAR));
    for (const note of reflection) expect(degree(note.note) + (tune.get(note.step) as number)).toBe(8);
  });

  it('ends with only the first notes of the tune, in the plucks', () => {
    // An octave below, where the pen has been all along.
    const opening = degrees(play(section('the beast steps out'), 'beast')).slice(0, 3).map((step) => step - 7);
    const left = degrees(play(section('the ink dries'), 'pen'));
    expect(left.slice(0, 3)).toEqual(opening);
    expect(new Set(left)).toEqual(new Set(opening));
  });
});
