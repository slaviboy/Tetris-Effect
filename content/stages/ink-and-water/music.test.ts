import { describe, expect, it } from 'vitest';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import track from './music/main';

type Note = ReturnType<PartGenerator>[number];
type Chord = Parameters<PartGenerator>[0]['chords'][number];

const BAR = track.beatsPerBar * 4;
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v'];
/** Drums and noise: their note numbers say nothing about the harmony. */
const UNPITCHED = ['bristle', 'heart', 'drum', 'breath'];

/** A roman chord as the sequencer reads it: degrees of the five-note scale stacked on its root. */
function chord(symbol: string): Chord {
  const [, numeral = '', suffix = ''] = /^([iv]+)(.*)$/.exec(symbol) ?? [];
  const degree = NUMERALS.indexOf(numeral) + 1;
  const stacks: Record<string, number[]> = { '': [0, 2, 4], sus2: [0, 1, 4], sus4: [0, 3, 4], '7': [0, 2, 4, 6], add9: [0, 2, 4, 8] };
  const stack = stacks[suffix];
  if (!degree || !stack) throw new Error(`chord "${symbol}"?`);
  return { degree, tones: stack.map((step) => degree + step), symbol };
}

const inOrder = (notes: readonly Note[]): Note[] => [...notes].sort((a, b) => a.step - b.step || a.note - b.note);
const generators = (section: SectionSpec, inst: string): readonly PartGenerator[] => {
  const part = section.parts[inst] ?? [];
  return (Array.isArray(part) ? part : [part]) as readonly PartGenerator[];
};
/** What one generator plays, in order, as if the section lasted `bars` bars. */
function sound(generator: PartGenerator, section: SectionSpec, inst: string, bars = section.bars): Note[] {
  const chords = Array.from({ length: bars }, (_, bar) => chord(section.chords[(bar % section.bars) % section.chords.length] as string));
  return inOrder(generator({ inst, bars, beatsPerBar: track.beatsPerBar, key: track.key, scale: track.scale, chords, rand: () => 0.5 }));
}
const play = (section: SectionSpec, inst: string): Note[] => inOrder(generators(section, inst).flatMap((generator) => sound(generator, section, inst)));

const section = (name: string): SectionSpec => {
  const found = track.sections.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no section "${name}"`);
  return found;
};
const MOUNTAIN = section('a far mountain');
const WATER = section('the water at its foot');
const LOADED = section('the brush, loaded');
const PAPER = section('paper');
const FLYING = section('flying white');
const BOTH = section('mountains and water');
const SEAL = section('a seal, and the rest left white');

/** Every stroke: the sheet, the voice that holds the brush, and how many notes run dry at the end. */
const STROKES: readonly (readonly [sheet: SectionSpec, inst: string, trail: number])[] = [
  [MOUNTAIN, 'brush', 6],
  [WATER, 'bow', 3],
  [WATER, 'brush', 6],
  [PAPER, 'brush', 5],
  [FLYING, 'brush', 5],
  [BOTH, 'brush', 5],
  [BOTH, 'bow', 3],
  [SEAL, 'brush', 3],
];
const pitchClass = (note: Note): number => note.note % 12;
/** From the start of each note to the start of the next. */
const gaps = (notes: readonly Note[]): number[] => notes.slice(1).map((note, i) => note.step - (notes[i] as Note).step);
const highest = (notes: readonly Note[]): number => Math.max(...notes.map((note) => note.note));
const range = (notes: readonly Note[]): number => highest(notes) - Math.min(...notes.map((note) => note.note));
const pitched = (sheet: SectionSpec): string[] => Object.keys(sheet.parts).filter((inst) => !UNPITCHED.includes(inst));

describe('One Breath of Ink', () => {
  it('is the track the world was promised', () => {
    expect(track).toMatchObject({ id: 'ink-and-water-main', title: 'One Breath of Ink', bpm: 56, beatsPerBar: 4, key: 'A', scale: 'pentatonicMajor' });
  });

  it('fills every sheet to its edge, and paints nothing beyond it', () => {
    const line = (notes: readonly Note[], from = 0): string[] => notes.map((note) => `${(note.step - from).toFixed(3)} ${note.note} ${note.vel.toFixed(3)}`);
    for (const each of track.sections) {
      const end = each.bars * BAR;
      for (const inst of Object.keys(each.parts)) {
        for (const generator of generators(each, inst)) {
          const once = sound(generator, each, inst);
          expect(once.length, `${each.name}, ${inst}`).toBeGreaterThan(0);
          expect(once.every((note) => note.step < end), `${each.name}, ${inst}`).toBe(true);
          // Played for twice as long, a part that fits starts again exactly where the section ends;
          // a single note, or a drop that opens a fixed number of times, does not come round at all.
          const again = sound(generator, each, inst, each.bars * 2).slice(once.length);
          if (again.length > 0) expect(line(again, end), `${each.name}, ${inst}`).toEqual(line(once));
        }
      }
    }
  });

  it('plays all the instruments it declares and no others, on notes that can be heard', () => {
    const declared = Object.keys(track.instruments);
    const heard = new Set(track.sections.flatMap((each) => Object.keys(each.parts)));
    expect([...heard].sort()).toEqual([...declared].sort());
    expect(declared.length).toBeLessThanOrEqual(14);
    expect(declared).toContain(track.stinger);
    for (const each of track.sections) {
      for (const inst of Object.keys(each.parts)) {
        for (const note of play(each, inst)) {
          expect(note.note, `${each.name}, ${inst}`).toBeGreaterThanOrEqual(28);
          expect(note.note, `${each.name}, ${inst}`).toBeLessThanOrEqual(100);
          expect(note.vel, `${each.name}, ${inst}`).toBeGreaterThan(0);
          expect(note.vel, `${each.name}, ${inst}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('comes round in something between two and a quarter and four minutes, without its intro', () => {
    const bars = track.sections.slice(track.loopFrom).reduce((sum, each) => sum + each.bars, 0);
    const seconds = (bars * track.beatsPerBar * 60) / track.bpm;
    expect(track.loopFrom).toBe(1);
    expect(seconds).toBeGreaterThanOrEqual(135);
    expect(seconds).toBeLessThanOrEqual(240);
  });

  it('turns to paper after one build, and is most intense where the two strokes cross', () => {
    expect(track.sections.map((each) => each.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'drop', 'outro']);
    expect(BOTH.intensity).toBe(Math.max(...track.sections.map((each) => each.intensity)));
    for (const each of track.sections) if (each.kind !== 'drop') expect(each.intensity, each.name).toBeLessThan(PAPER.intensity);
  });

  it('sings within a twelfth, breathes inside a stroke, and leaves the end of every sheet white', () => {
    for (const voice of ['brush', 'bow']) expect(range(STROKES.filter(([, inst]) => inst === voice).flatMap(([sheet, inst]) => play(sheet, inst))), voice).toBeLessThanOrEqual(19);
    for (const [sheet, inst] of STROKES) {
      const line = play(sheet, inst);
      const ends = line.map((note) => note.step + note.dur);
      expect(line.slice(1).filter((note, i) => note.step - (ends[i] as number) >= 1.5).length, `${sheet.name}, ${inst}`).toBeGreaterThanOrEqual(2);
      expect(sheet.bars * BAR - Math.max(...ends), `${sheet.name}, ${inst}`).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('runs dry at the end of a stroke: each note later, shorter and fainter than the one before', () => {
    for (const [sheet, inst, length] of STROKES) {
      const trail = play(sheet, inst).slice(-length);
      const waits = gaps(trail);
      for (let i = 1; i < waits.length; i++) expect(waits[i], `${sheet.name}, ${inst}`).toBeGreaterThan(waits[i - 1] as number);
      for (let i = 1; i < trail.length; i++) {
        expect(trail[i]?.vel, `${sheet.name}, ${inst}`).toBeLessThan(trail[i - 1]?.vel as number);
        expect(trail[i]?.dur, `${sheet.name}, ${inst}`).toBeLessThanOrEqual(trail[i - 1]?.dur as number);
      }
    }
    // The less ink there is, the more is heard of the hairs of the brush.
    const hairs = play(MOUNTAIN, 'bristle').slice(-6);
    for (let i = 1; i < hairs.length; i++) expect(hairs[i]?.vel).toBeGreaterThan(hairs[i - 1]?.vel as number);
  });

  it('never makes the same stroke twice', () => {
    // No eight notes in a row come back in the same shape and rhythm, from whatever note they start.
    const seen = new Set<string>();
    for (const [sheet, inst] of STROKES) {
      const line = play(sheet, inst);
      for (let at = 0; at + 8 <= line.length; at++) {
        const first = line[at] as Note;
        const eight = line.slice(at, at + 8).map((note) => `${note.note - first.note}@${note.step - first.step}`).join(' ');
        expect(seen.has(eight), `${sheet.name}, ${inst}, note ${at + 1}`).toBe(false);
        seen.add(eight);
      }
    }
  });

  it('has water that gathers speed and loses it', () => {
    for (const each of track.sections) {
      // A run is what lies between two pauses of the plucked string, given as the gaps between its notes.
      const runs: number[][] = [[]];
      for (const gap of gaps(play(each, 'water'))) {
        runs[runs.length - 1]?.push(gap);
        if (gap > 3) runs.push([]);
      }
      const uneven = runs.filter((run) => run.length >= 5 && Math.max(...run) >= 2 * Math.min(...run));
      expect(uneven.length, each.name).toBeGreaterThanOrEqual(2);
    }
  });

  it('is drawn in four notes, neither major nor minor, until the sheet turns to paper', () => {
    const hasThird = (sheet: SectionSpec): boolean => pitched(sheet).some((inst) => play(sheet, inst).some((note) => pitchClass(note) === 1)); // C sharp
    const turn = track.sections.indexOf(PAPER);
    for (const each of track.sections.slice(0, turn)) expect(hasThird(each), each.name).toBe(false);
    for (const each of [PAPER, BOTH, SEAL]) expect(hasThird(each), each.name).toBe(true);
    // Its first note in colour is the summit of the stroke on paper.
    expect(play(PAPER, 'brush')[0]).toMatchObject({ step: 0, note: 85 });
  });

  it('starts five times with the loaded brush, each start shorter than the one before', () => {
    // Four notes to a start: a low one, a flick of the wrist, and a summit that is held.
    const starts = play(LOADED, 'brush').filter((note, i) => note.step < 4 * BAR && i % 4 === 0);
    const lengths = gaps(starts);
    expect(lengths).toHaveLength(5);
    for (let i = 1; i < lengths.length; i++) expect(lengths[i]).toBeLessThan(lengths[i - 1] as number);
    // The drum closes in with them, and stops dead before the borrowed notes.
    const drum = play(LOADED, 'drum');
    gaps(drum).forEach((gap, i, all) => expect(gap).toBeLessThanOrEqual(all[i - 1] ?? BAR));
    expect(drum[drum.length - 1]?.step).toBeLessThan(4 * BAR);
  });

  it('borrows two notes for one breath, and each rises by a half step as the paper comes', () => {
    const scale = [9, 11, 1, 4, 6]; // A, B, C sharp, E, F sharp
    const borrowed = track.sections.flatMap((sheet) =>
      pitched(sheet).flatMap((inst) => play(sheet, inst).filter((note) => !scale.includes(pitchClass(note))).map((note) => ({ sheet, inst, note }))));
    expect([...new Set(borrowed.map(({ note }) => pitchClass(note)))].sort((a, b) => a - b)).toEqual([0, 5]); // C and F natural
    expect([...new Set(borrowed.map(({ inst }) => inst))].sort()).toEqual(['bloom', 'bow', 'brush']);
    for (const { sheet, inst, note } of borrowed) {
      expect(sheet.name).toBe(LOADED.name);
      expect(note.step).toBeGreaterThanOrEqual(4 * BAR);
      const arrival = play(PAPER, inst).filter((next) => next.step < 4).map((next) => next.note);
      expect(arrival, `${inst} ${note.note}`).toContain(note.note + 1);
    }
  });

  it('lets two strokes cross at the end: down the mountain, and up out of the water', () => {
    const flute = play(BOTH, 'brush').slice(0, -5);
    const bow = play(BOTH, 'bow').slice(0, -3);
    const half = (BOTH.bars * BAR) / 2;
    const [early, late] = [(note: Note) => note.step < half, (note: Note) => note.step >= half];
    expect(highest(flute.filter(late))).toBeLessThan(highest(flute.filter(early)));
    expect(highest(bow.filter(late))).toBeGreaterThan(highest(bow.filter(early)));
    expect(flute.at(-1)?.note).toBe(69); // the flute comes to rest on the A in the middle
    // And then the bow takes the flute's first way down, from the same summit an octave lower.
    const summit = flute.findIndex((note) => note.note === highest(flute));
    expect(bow.slice(-5).map((note) => note.note)).toEqual(flute.slice(summit, summit + 5).map((note) => note.note - 12));
  });
});
