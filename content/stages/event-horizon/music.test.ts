import { describe, expect, it } from 'vitest';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import piece from './music/main';

type Note = ReturnType<PartGenerator>[number];
type Chord = Parameters<PartGenerator>[0]['chords'][number];

const BAR = piece.beatsPerBar * 4;
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

/** A seventh chord as the sequencer reads it: every other scale step from its root. */
function chord(symbol: string): Chord {
  const degree = NUMERALS.indexOf(symbol.replace('7', '').toLowerCase()) + 1;
  return { degree, tones: [degree, degree + 2, degree + 4, degree + 6], symbol };
}
/** What one instrument plays in a section, in time order, as if the section were `bars` long. */
function play(section: SectionSpec, inst: string, bars = section.bars): Note[] {
  const chords = Array.from({ length: bars }, (_, bar) => chord(section.chords[(bar % section.bars) % section.chords.length] as string));
  const part = section.parts[inst] ?? [];
  const generators = (Array.isArray(part) ? part : [part]) as readonly PartGenerator[];
  const notes = generators.flatMap((generator) => generator({ inst, bars, beatsPerBar: piece.beatsPerBar, key: piece.key, scale: piece.scale, chords, rand: () => 0.5 }));
  return notes.sort((a, b) => a.step - b.step || a.note - b.note);
}
const section = (name: string): SectionSpec => {
  const found = piece.sections.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no section "${name}"`);
  return found;
};
/** The degree of the scale a note is on, 1 to 7, in any octave. */
const degree = (note: number): number => PHRYGIAN.indexOf((((note - 5) % 12) + 12) % 12) + 1;
const gaps = (values: readonly number[]): number[] => values.slice(1).map((value, i) => value - (values[i] as number));
const steps = (notes: readonly Note[]): number[] => notes.map((note) => note.step);
/** The falling clock: how long the figure's notes last in each section, in sixteenths. */
const FALL: Readonly<Record<string, number>> = { 'far out': 1, 'a hundred thousand grains': 1, 'the first lag': 4 / 3, 'time leans over': 2, 'the bright ring': 8 / 3, 'almost nothing moves': 16 / 3, 'the clocks agree': 4 };

describe('Slower Near the Edge', () => {
  it('is the track the world was promised', () => {
    expect([piece.id, piece.title, piece.bpm, piece.beatsPerBar, piece.key, piece.scale]).toEqual(['event-horizon-main', 'Slower Near the Edge', 130, 4, 'F', 'phrygian']);
    expect(piece.swing).toBe(0);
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
      const end = s.bars * BAR;
      for (const inst of Object.keys(s.parts)) {
        for (const note of play(s, inst)) {
          expect(note.step).toBeLessThan(end);
          expect(note.vel, `${inst} in "${s.name}"`).toBeGreaterThan(0);
          expect(note.vel).toBeLessThanOrEqual(1);
        }
        const twice = play(s, inst, s.bars * 2);
        expect(score(twice.filter((note) => note.step >= end), end), `${inst} in "${s.name}"`).toBe(score(twice.filter((note) => note.step < end), 0));
      }
    }
  });

  it('falls twice, hangs still between, and ends weightless', () => {
    expect(piece.sections.map((s) => s.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'build', 'drop', 'outro']);
    const loop = piece.sections.slice(piece.loopFrom);
    const seconds = (loop.reduce((bars, s) => bars + s.bars, 0) * piece.beatsPerBar * 60) / piece.bpm;
    expect(seconds).toBeGreaterThan(135);
    expect(seconds).toBeLessThan(240);
    const ranked = [...loop].sort((a, b) => b.intensity - a.intensity);
    expect(ranked.map((s) => s.kind).slice(0, 2)).toEqual(['drop', 'drop']);
    expect(ranked[0]?.name).toBe('the clocks agree');
    expect(ranked.at(-1)?.kind).toBe('break');
    const drums = ['kick', 'snare', 'hat', 'debris', 'dust'];
    for (const name of ['almost nothing moves', 'weightless']) for (const drum of drums) expect(section(name).parts).not.toHaveProperty(drum);
  });

  it('never changes the notes of its figure, only how long they last', () => {
    const figure = play(section('a hundred thousand grains'), 'grain', 1).map((note) => note.note);
    expect(figure).toHaveLength(16);
    // Four chords, each a third below the last; the flat second is the lowest note of all.
    expect([0, 4, 8, 12].map((at) => degree(figure[at] as number))).toEqual([1, 6, 4, 2]);
    expect(degree(Math.min(...figure))).toBe(2);
    for (const [name, length] of Object.entries(FALL)) {
      const grains = play(section(name), 'grain');
      expect(grains, name).toHaveLength(Math.round((section(name).bars * BAR) / length));
      grains.forEach((note, i) => {
        expect(note.note).toBe(figure[i % 16]);
        expect(Math.abs(note.step - i * length)).toBeLessThan(0.01);
      });
    }
    // On its way to the last drop every note is a little longer than the one before, and none is as long as a beat.
    const approach = play(section('one second, one year'), 'grain');
    const lengths = gaps([...steps(approach), section('one second, one year').bars * BAR]);
    expect(lengths[0]).toBeCloseTo(8 / 3, 1);
    expect(lengths.at(-1)).toBeGreaterThan(3.6);
    expect(Math.max(...lengths)).toBeLessThan(4);
    lengths.slice(1).forEach((length, i) => expect(length).toBeGreaterThan((lengths[i] as number) - 0.02));
    // The last note leads into the first of the drop.
    expect(approach.at(-1)?.note).toBe(figure[15]);
    // In the end the same notes come an octave higher, half a bar each.
    const afloat = play(section('weightless'), 'grain').filter((note) => note.step % 8 === 0 && note.dur > 4);
    expect(afloat.map((note) => note.note)).toEqual(figure.map((note) => note + 12));
  });

  it('has a clock outside that never slows, and a bass that goes twice as fast each time', () => {
    for (const s of piece.sections) {
      const ticks = new Set(steps(play(s, 'clock')));
      const every = s.kind === 'break' ? 8 : 4;
      for (let step = 0; step < s.bars * BAR; step += every) expect(ticks.has(step), `${s.name} at ${step}`).toBe(true);
    }
    const shortest = ['a hundred thousand grains', 'the first lag', 'time leans over', 'the bright ring', 'the clocks agree'].map((name) => {
      const counts = new Map<number, number>();
      for (const gap of gaps(steps(play(section(name), 'bass')))) counts.set(gap, (counts.get(gap) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    });
    expect(shortest).toEqual([16, 8, 4, 2, 1]);
    // It goes through the same tightening once more, in eight bars, and leaves half a bar empty before the drop.
    const press = steps(play(section('one second, one year'), 'bass'));
    expect([...new Set(gaps(press))]).toEqual([8, 4, 2, 1]);
    expect(press.at(-1)).toBeLessThan(120);
  });

  it('lets the two clocks agree at the last drop and nowhere before', () => {
    const inside = (name: string): number => {
      const s = section(name);
      const grains = play(s, 'grain');
      const chords = Array.from({ length: s.bars }, (_, bar) => chord(s.chords[bar % s.chords.length] as string).tones.map((tone) => ((tone - 1) % 7) + 1));
      return grains.filter((note) => chords[Math.floor(note.step / BAR)]?.includes(degree(note.note))).length / grains.length;
    };
    expect(inside('the clocks agree')).toBe(1);
    for (const name of ['a hundred thousand grains', 'the first lag', 'time leans over', 'the bright ring', 'almost nothing moves', 'one second, one year']) expect(inside(name), name).toBeLessThan(0.8);
    // Even the clock's ticks take the figure's notes there.
    const drop = section('the clocks agree');
    expect(play(drop, 'clock').map((note) => note.note - 12)).toEqual(play(drop, 'grain').map((note) => note.note));
    expect(steps(play(drop, 'clock'))).toEqual(steps(play(drop, 'grain')));
    // Until then the held chord does not move.
    for (const s of piece.sections) expect(new Set(play(s, 'mass').map((note) => note.note)).size, s.name).toBe(s === drop ? 7 : 3);
  });

  it('has a tune with rests in it that comes to rest from the flat second, and hears it at double length in the break', () => {
    const tune = play(section('the first lag'), 'voice', 8);
    const notes = tune.map((note) => note.note);
    expect(Math.max(...notes) - Math.min(...notes)).toBeLessThanOrEqual(19);
    // Each phrase slows as it falls, and four of the eight bars end in a beat of silence.
    const phrases = [0, 2, 4, 6].map((bar) => tune.filter((note) => note.step >= bar * BAR && note.step < (bar + 2) * BAR));
    for (const phrase of phrases) phrase.slice(1).forEach((note, i) => expect(note.dur).toBeGreaterThanOrEqual(phrase[i]?.dur ?? 0));
    expect(tune.filter((note, i) => (tune[i + 1]?.step ?? 8 * BAR) - note.step - note.dur >= 4)).toHaveLength(4);
    for (const phrase of [phrases[0], phrases[3]]) expect(phrase?.slice(-2).map((note) => degree(note.note))).toEqual([2, 1]);
    const slow = play(section('almost nothing moves'), 'voice');
    expect(slow.map((note) => note.note)).toEqual(notes);
    expect(steps(slow)).toEqual(steps(tune).map((step) => step * 2));
  });

  it('fits its two tunes together at the end: one holds where the other moves', () => {
    const drop = section('the clocks agree');
    const count = (inst: string): number[] => Array.from({ length: 8 }, (_, bar) => play(drop, inst).filter((note) => Math.floor(note.step / BAR) === bar + 8).length);
    expect(count('voice')).toEqual([4, 1, 3, 1, 4, 1, 3, 1]);
    expect(count('horn')).toEqual([1, 4, 1, 4, 1, 4, 1, 4]);
    // The second tune is the one the horn had to itself in the first drop.
    expect(play(section('the bright ring'), 'horn', 8).map((note) => note.note)).toEqual(play(drop, 'horn').map((note) => note.note));
  });
});
