import { describe, expect, it } from 'vitest';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import piece from './music/main';

type Note = ReturnType<PartGenerator>[number];
type Chord = Parameters<PartGenerator>[0]['chords'][number];

const BAR = piece.beatsPerBar * 4;
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

/** A roman chord as the sequencer reads it: scale degrees stacked on its root. */
function chord(symbol: string): Chord {
  const [, numeral = '', suffix = ''] = /^([ivIV]+)(.*)$/.exec(symbol) ?? [];
  const degree = NUMERALS.indexOf(numeral.toLowerCase()) + 1;
  const stack = suffix === 'add9' ? [0, 2, 4, 8] : suffix === '9' ? [0, 2, 4, 6, 8] : suffix === '7' ? [0, 2, 4, 6] : [0, 2, 4];
  return { degree, tones: stack.map((step) => degree + step), symbol };
}

/** What one instrument plays in a section, in time order, as if the section were `bars` long. */
function play(section: SectionSpec, inst: string, bars = section.bars): Note[] {
  const chords = Array.from({ length: bars }, (_, bar) => chord(section.chords[(bar % section.bars) % section.chords.length] as string));
  const part = section.parts[inst] ?? [];
  const generators = (Array.isArray(part) ? part : [part]) as readonly PartGenerator[];
  const notes = generators.flatMap((generator) => generator({ inst, bars, beatsPerBar: piece.beatsPerBar, key: piece.key, scale: piece.scale, chords, rand: () => 0.5 }));
  return notes.sort((a, b) => a.step - b.step || a.note - b.note);
}

/**
 * Whether a part fills its section or a whole fraction of it: played for twice as long, it starts
 * again exactly where the section ends.
 */
function fits(section: SectionSpec, inst: string): boolean {
  const end = section.bars * BAR;
  const score = (notes: Note[], from: number): string => notes.map((note) => `${(note.step - from).toFixed(3)}:${note.note}`).join(' ');
  const notes = play(section, inst, section.bars * 2);
  return score(notes.filter((note) => note.step < end), 0) === score(notes.filter((note) => note.step >= end), end);
}

const section = (name: string): SectionSpec => {
  const found = piece.sections.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no section "${name}"`);
  return found;
};
/** The scale degree of a note, 1 for the keynote in any octave. */
const degree = (note: number): number => [0, 2, 4, 5, 7, 9, 10].indexOf((((note - 6) % 12) + 12) % 12) + 1;
const gaps = (steps: readonly number[]): number[] => steps.slice(1).map((step, i) => Number((step - (steps[i] as number)).toFixed(3)));
/** Where the clay pot's bubbles begin: each is two notes, the second right behind the first. */
const bubbles = (name: string): number[] => play(section(name), 'clay').map((note) => note.step).filter((_, i) => i % 2 === 0);

describe('Sulphur and Sky', () => {
  it('is the track the world was promised', () => {
    expect([piece.id, piece.title, piece.bpm, piece.beatsPerBar, piece.key, piece.scale]).toEqual(['painted-springs-main', 'Sulphur and Sky', 102, 4, 'F#', 'mixolydian']);
  });

  it('plays only instruments it declares, and all of them', () => {
    const declared = Object.keys(piece.instruments).sort();
    const heard = new Set(piece.sections.flatMap((s) => Object.keys(s.parts).filter((inst) => play(s, inst).length > 0)));
    expect([...heard].sort()).toEqual(declared);
    expect(declared.length).toBeLessThanOrEqual(14);
    for (const s of piece.sections) for (const inst of Object.keys(s.parts)) expect(declared).toContain(inst);
    expect(declared).toContain(piece.stinger);
  });

  it('fills every section exactly, but for the parts that are counted and not phrased', () => {
    const counted = Object.fromEntries(piece.sections.map((s) => [s.name, Object.keys(s.parts).filter((inst) => !fits(s, inst)).sort()]));
    expect(counted).toEqual({
      'a crack in the crust': ['clay'],
      'warm ground': ['clay'],
      'two pots': ['clay', 'glass'],
      'the ground lifts': ['bass', 'clay', 'glass', 'mud', 'vent'],
      'sulphur and sky': ['clay', 'fall', 'glass', 'vent'],
      steam: ['clay', 'glass', 'sky'],
      'the same yawn upside down': ['clay', 'glass'],
      'the kettle': ['bass', 'clay', 'glass', 'kettle', 'mud', 'vent'],
      'the whole basin goes': ['clay', 'fall', 'glass', 'vent'],
      puddles: ['clay'],
    });
    for (const s of piece.sections) for (const inst of Object.keys(s.parts)) for (const note of play(s, inst)) {
      expect(note.step).toBeGreaterThanOrEqual(0);
      expect(note.step).toBeLessThan(s.bars * BAR);
      expect(note.note).toBeGreaterThanOrEqual(24);
      expect(note.note).toBeLessThanOrEqual(100);
      expect(note.vel).toBeGreaterThan(0);
      expect(note.vel).toBeLessThanOrEqual(1);
    }
  });

  it('winds up twice, goes twice, and is quietest in the steam between', () => {
    expect(piece.sections.map((s) => s.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'verse', 'build', 'drop', 'outro']);
    const loop = piece.sections.slice(piece.loopFrom);
    const seconds = (loop.reduce((bars, s) => bars + s.bars, 0) * piece.beatsPerBar * 60) / piece.bpm;
    expect(seconds).toBeGreaterThan(135);
    expect(seconds).toBeLessThan(240);
    const ranked = [...loop].sort((a, b) => b.intensity - a.intensity);
    expect(ranked.slice(0, 2).map((s) => s.kind)).toEqual(['drop', 'drop']);
    expect(ranked[0]?.name).toBe('the whole basin goes');
    expect(ranked.at(-1)?.kind).toBe('break');
    piece.sections.forEach((s, i) => { if (s.kind === 'build') expect(s.intensity).toBeGreaterThan(piece.sections[i - 1]?.intensity ?? 1); });
  });

  it('has a tune with a lazy flat seventh in it, room to breathe, and a question before the answer', () => {
    for (const name of ['warm ground', 'two pots', 'the same yawn upside down']) {
      const tune = play(section(name), 'horn');
      const notes = tune.map((note) => note.note);
      expect(Math.max(...notes) - Math.min(...notes)).toBeLessThanOrEqual(19);
      expect(Math.abs((notes[2] as number) - (notes[1] as number))).toBe(10);
      expect(tune.reduce((sum, note) => sum + note.dur, 0)).toBeLessThan(section(name).bars * BAR * 0.65);
      // Every yawn is followed by at least half a bar of nothing.
      const rests = tune.map((note, i) => (tune[i + 1]?.step ?? section(name).bars * BAR) - note.step - note.dur);
      expect(rests.filter((rest) => rest >= 8)).toHaveLength(3);
    }
    // The first yawn droops through seven, five and six and hangs on the third; the last line takes
    // the same three notes home, but not the first time it is played.
    const [asked, answered] = ['warm ground', 'two pots'].map((name) => play(section(name), 'horn').map((note) => degree(note.note))) as [number[], number[]];
    for (const tune of [asked, answered]) expect(tune.slice(0, 6)).toEqual([1, 1, 7, 5, 6, 3]);
    expect(asked.slice(-6)).toEqual([7, 5, 6, 5, 3, 7]);
    expect(answered.slice(-6)).toEqual([7, 5, 6, 5, 3, 1]);
  });

  it('bubbles in fives and sevens over a groove in four', () => {
    expect(new Set(gaps(bubbles('two pots')))).toEqual(new Set([5]));
    const glass = play(section('two pots'), 'glass').map((note) => note.step);
    expect(new Set(glass.map((step) => step % 7))).toEqual(new Set([0, 1, 3]));
    // The two pots go off together once in thirty-five sixteenths.
    expect(bubbles('two pots').filter((step) => step % 7 === 0)).toEqual([0, 35, 70, 105]);
    // The bass never leaves the keynote on the first beat of a bar, whatever the chord.
    const downbeats = play(section('two pots'), 'bass').filter((note) => note.step % BAR === 0);
    expect(downbeats.map((note) => note.note)).toEqual(Array(8).fill(42));
  });

  it('presses: the bubbles close up from five to one while the ground rises a semitone a bar', () => {
    for (const [name, next] of [['the ground lifts', 'sulphur and sky'], ['the kettle', 'the whole basin goes']] as const) {
      const closing = gaps(bubbles(name));
      expect(closing[0]).toBe(5);
      expect(closing.at(-1)).toBe(1);
      closing.slice(1).forEach((gap, i) => expect(gap).toBeLessThanOrEqual(closing[i] as number));
      const ground = play(section(name), 'bass').filter((note) => note.step % BAR === 0).map((note) => note.note);
      expect(ground).toHaveLength(8);
      expect(new Set(gaps(ground))).toEqual(new Set([1]));
      // The geyser goes one semitone above the last step of the ground.
      expect(play(section(next), 'bass')[0]?.note).toBe((ground.at(-1) as number) + 1);
    }
    // The second time everything stops two beats early, but for one bubble of mud.
    const last = Object.keys(section('the kettle').parts).flatMap((inst) => play(section('the kettle'), inst)).filter((note) => note.step >= 120);
    expect(last.map((note) => note.inst)).toEqual(['mud', 'mud']);
  });

  it('releases: the water comes down ever more slowly, until its drops are the clay pot again', () => {
    for (const name of ['sulphur and sky', 'the whole basin goes']) {
      const fall = play(section(name), 'fall');
      const opening = gaps(fall.map((note) => note.step));
      expect(fall[0]?.step).toBe(0);
      expect(opening[0]).toBe(0.5);
      expect(opening.at(-1)).toBe(5);
      opening.slice(1).forEach((gap, i) => expect(gap).toBeGreaterThanOrEqual(opening[i] as number));
      expect(bubbles(name)[0]).toBe((fall.at(-1)?.step ?? 0) + 5);
      expect(bubbles(name)[0]).toBe(8 * BAR);
      const height = (notes: Note[]): number => notes.reduce((sum, note) => sum + note.note, 0) / notes.length;
      expect(height(fall.slice(0, 16)) - height(fall.slice(-16))).toBeGreaterThan(12);
    }
  });

  it('turns the tune upside down, and then plays it with its reflection', () => {
    const tune = play(section('two pots'), 'horn');
    const turned = play(section('the same yawn upside down'), 'horn');
    expect(turned.map((note) => note.step)).toEqual(tune.map((note) => note.step));
    // A degree and its reflection add up to nine, so the seventh of one is the second of the other.
    const mirrored = (above: Note[], below: Note[]): boolean[] => below.map((note, i) => (degree(note.note) + degree(above[i]?.note ?? 0)) % 7 === 2);
    expect(mirrored(turned, tune)).toEqual(tune.map(() => true));
    const last = section('the whole basin goes');
    const half = (inst: string): Note[] => play(last, inst).filter((note) => note.step >= 8 * BAR);
    expect(half('kettle').map((note) => note.step)).toEqual(half('horn').map((note) => note.step));
    expect(mirrored(half('kettle'), half('horn'))).toEqual(half('horn').map(() => true));
    // They begin and end two octaves apart, and the lower one never climbs over the upper one for long.
    expect(half('kettle')[0]?.note).toBe((half('horn')[0]?.note ?? 0) + 24);
    expect(half('kettle').at(-1)?.note).toBe((half('horn').at(-1)?.note ?? 0) + 24);
  });
});
