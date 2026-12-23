import { describe, expect, it } from 'vitest';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import track, { LEFT, RIGHT } from './music/main';

type Note = ReturnType<PartGenerator>[number];
type Chord = Parameters<PartGenerator>[0]['chords'][number];

const BAR = track.beatsPerBar * 4;
/** One round of the tune: eight bars. */
const ROUND = 8 * BAR;
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v'];

/** A roman chord as the sequencer reads it: degrees of the five-note scale stacked on its root. */
function chord(symbol: string): Chord {
  const [, numeral = '', suffix = ''] = /^([iv]+)(.*)$/.exec(symbol) ?? [];
  const degree = NUMERALS.indexOf(numeral) + 1;
  const stacks: Record<string, number[]> = { '': [0, 2, 4], sus2: [0, 1, 4], sus4: [0, 3, 4], '7': [0, 2, 4, 6], add9: [0, 2, 4, 8] };
  const stack = stacks[suffix];
  if (!degree || !stack) throw new Error(`chord "${symbol}"?`);
  return { degree, tones: stack.map((step) => degree + step), symbol };
}

/** What one instrument plays in a section, in order, as if the section lasted `bars` bars. */
function play(section: SectionSpec, inst: string, bars = section.bars): Note[] {
  const chords = Array.from({ length: bars }, (_, bar) => chord(section.chords[(bar % section.bars) % section.chords.length] as string));
  const part = section.parts[inst] ?? [];
  const generators = (Array.isArray(part) ? part : [part]) as readonly PartGenerator[];
  return generators
    .flatMap((generator) => generator({ inst, bars, beatsPerBar: track.beatsPerBar, key: track.key, scale: track.scale, chords, rand: () => 0.5 }))
    .sort((a, b) => a.step - b.step || a.note - b.note);
}

const section = (name: string): SectionSpec => {
  const found = track.sections.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no section "${name}"`);
  return found;
};
const INTRO = section('before the rain');
const TOP = section('the top terrace');
const LOWER = section('one step down, in the rain');
const THICKENS = section('the rain thickens');
const STEPS = section('water steps');
const STOPS = section('the rain stops');
const LIGHT = section('light on the water');
const EMERALD = section('emerald');
const SILVER = section('and silver');
const OUTRO = section('lanterns along the bank');

/** F, G flat, B flat, C, D flat, counted up through the octaves: the scale step of a note. */
const SCALE = [0, 1, 5, 7, 8];
const scaleStep = (note: number): number => {
  const step = SCALE.indexOf((((note - 5) % 12) + 12) % 12);
  if (step < 0) throw new Error(`${note} is not in the scale`);
  return Math.floor((note - 5) / 12) * 5 + step;
};
/** Where a hand strikes, and how many scale steps each stroke lies above the terrace. */
const hits = (hand: readonly string[]): number[] => hand.flatMap((step, i) => (step === '.' ? [] : [i]));
const heights = (hand: readonly string[]): number[] => hand.filter((step) => step !== '.').map(Number);
const steps = (notes: readonly Note[]): number[] => notes.map((note) => note.step);
const shape = (notes: readonly Note[], terrace = scaleStep((notes[0] as Note).note)): number[] => notes.map((note) => scaleStep(note.note) - terrace);
/** The notes that start within a stretch, counted from its beginning. */
const within = (notes: readonly Note[], from: number, length: number): Note[] =>
  notes.filter((note) => note.step >= from && note.step < from + length).map((note) => ({ ...note, step: note.step - from }));
const rounds = (of: SectionSpec): number[] => Array.from({ length: (of.bars * BAR) / ROUND }, (_, i) => i * ROUND);
/** Of notes struck together, the lowest: when the rain has stopped the core tune is doubled in the octave. */
const lowest = (notes: readonly Note[]): Note[] => notes.filter((note, i) => note.step !== notes[i - 1]?.step);

describe('Water Steps', () => {
  it('is the track the world was promised', () => {
    expect(track).toMatchObject({ id: 'monsoon-terraces-main', title: 'Water Steps', bpm: 140, beatsPerBar: 4, key: 'F', scale: 'inScale' });
  });

  it('fills every section to its last sixteenth, and goes not a step further', () => {
    for (const each of track.sections) {
      const end = each.bars * BAR;
      for (const inst of Object.keys(each.parts)) {
        if (inst === 'wind') continue; // a riser: played once
        // Played for twice as long, a part that fits starts again exactly where the section ends.
        const twice = play(each, inst, each.bars * 2);
        const once = within(twice, 0, end);
        const again = within(twice, end, end);
        expect(once.length, `${each.name}, ${inst}`).toBeGreaterThan(0);
        expect(steps(again), `${each.name}, ${inst}`).toEqual(steps(once));
        // The rain drips from seven leaves in turn, whatever the bar; every other part comes back on its own notes.
        if (inst !== 'rain') expect(again.map((note) => note.note), `${each.name}, ${inst}`).toEqual(once.map((note) => note.note));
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
          expect(note.note, `${each.name}, ${inst}`).toBeGreaterThanOrEqual(30);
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

  it('builds twice, arrives twice and lets go once', () => {
    expect(track.sections.map((each) => each.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'build', 'drop', 'drop', 'outro']);
    const intensities = track.sections.map((each) => each.intensity);
    expect(SILVER.intensity).toBe(Math.max(...intensities));
    expect(STOPS.intensity).toBe(Math.min(...intensities));
    for (const each of track.sections) if (each.kind !== 'drop') expect(each.intensity, each.name).toBeLessThan(STEPS.intensity);
  });

  it('shares the sixteenths between two hands that never strike together', () => {
    expect([...hits(LEFT), ...hits(RIGHT)].sort((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, i) => i));
    // Each hand alone is full of holes: the left one never has two in a row, the right one never four.
    expect(hits(LEFT).some((step, _, all) => all.includes(step + 1))).toBe(false);
    expect(hits(RIGHT).some((step, _, all) => [1, 2, 3].every((more) => all.includes(step + more)))).toBe(false);
    for (const each of [TOP, LOWER, THICKENS, STEPS, LIGHT, EMERALD, SILVER]) {
      const left = steps(play(each, 'left'));
      expect(steps(play(each, 'right')).filter((step) => left.includes(step)), each.name).toEqual([]);
    }
    // Together they run without a gap, up to the edge of the terrace; and there the water goes over.
    for (const each of [STEPS, EMERALD, SILVER]) {
      const running = [...steps(play(each, 'left')), ...steps(play(each, 'right'))];
      const gaps = Array.from({ length: each.bars * BAR }, (_, step) => step).filter((step) => !running.includes(step));
      expect(gaps.every((step) => step % ROUND >= ROUND - 8), each.name).toBe(true);
      const water = play(each, 'harp');
      for (const step of gaps) expect(water.some((note) => note.step < step + 1 && note.step + note.dur > step), `${each.name}, sixteenth ${step}`).toBe(true);
    }
  });

  it('takes the core tune from the left hand, four times as slow', () => {
    for (const each of [TOP, LOWER, STEPS, STOPS, EMERALD, SILVER]) {
      const core = lowest(play(each, 'core'));
      for (const from of rounds(each)) {
        const round = within(core, from, ROUND);
        expect(steps(round), each.name).toEqual(hits(LEFT).map((step) => step * 4));
        expect(shape(round), each.name).toEqual(heights(LEFT));
      }
    }
    // When the rain has stopped the right hand's part answers it, just as slow: its reflection.
    const core = play(STOPS, 'core');
    const reflection = within(play(STOPS, 'mirror'), ROUND, ROUND);
    expect(steps(reflection)).toEqual(hits(RIGHT).map((step) => step * 4));
    expect(shape(reflection, scaleStep(Math.max(...core.filter((note) => note.step === 0).map((note) => note.note))))).toEqual(heights(RIGHT));
  });

  it('has a tune to remember: a twelfth at most, with rests, its answer beginning as the question one step up', () => {
    for (const each of [TOP, LOWER, STEPS, EMERALD, SILVER]) {
      for (const from of rounds(each)) {
        const core = within(play(each, 'core'), from, ROUND);
        const notes = core.map((note) => note.note);
        expect(Math.max(...notes) - Math.min(...notes), each.name).toBeLessThanOrEqual(19);
        const rests = core.slice(1).filter((note, i) => note.step - ((core[i] as Note).step + (core[i] as Note).dur) >= 2);
        expect(rests.length, each.name).toBeGreaterThanOrEqual(3);
      }
    }
    const [question, answer] = [LEFT.slice(0, 16), LEFT.slice(16)];
    expect(hits(answer).slice(0, 5)).toEqual(hits(question).slice(0, 5));
    expect(heights(answer).slice(0, 3)).toEqual(heights(question).slice(0, 3).map((step) => step + 1));
    // The question stays open, a step below where it began; the answer comes home.
    expect(heights(question).at(-1)).toBe(-1);
    expect(heights(answer).at(-1)).toBe(0);
  });

  it('goes down the terraces before the rain stops, and up them afterwards', () => {
    /** The terrace of every two bars, from the left hand's first stroke on it. */
    const terraces = (of: SectionSpec): number[] => play(of, 'left').filter((note) => note.step % 32 === 0).map((note) => scaleStep(note.note));
    const [top = 0] = terraces(TOP);
    const from = (...down: number[]): number[] => down.map((step) => top + step);
    expect(terraces(LOWER)[0]).toBe(top - 1);
    expect(terraces(THICKENS)).toEqual(from(-2, -3, -4, -5));
    expect(terraces(STEPS)).toEqual(from(3, 2, 1, 0, 2, 1, 0, -1));
    expect(terraces(LIGHT)).toEqual(from(-4, -3, -2, -1));
    expect(terraces(EMERALD)[0]).toBe(top);
    expect(terraces(SILVER)).toEqual(from(0, 1, 2, 3, 1, 2, 3, 4));
  });

  it('lets the rain begin, thicken, and stop in the middle of a word', () => {
    const perBar = (of: SectionSpec): number => play(of, 'rain').length / of.bars;
    const wet = [INTRO, TOP, LOWER, THICKENS, STEPS].map(perBar);
    expect(wet[0]).toBe(0);
    for (let i = 1; i < wet.length; i++) expect(wet[i]).toBeGreaterThan(wet[i - 1] as number);
    // It falls into the very last beat before the break, and then never again.
    expect(play(STEPS, 'rain').at(-1)?.step).toBeGreaterThanOrEqual(STEPS.bars * BAR - 4);
    for (const each of [STOPS, LIGHT, EMERALD, SILVER, OUTRO]) expect(perBar(each), each.name).toBe(0);
    // What is left of the piece then: the tune, its reflection, and what holds them.
    expect(Object.keys(STOPS.parts).sort()).toEqual(['bass', 'core', 'haze', 'mirror', 'turn']);
    // Written, not looped: no two bars of the shower are alike.
    const rain = play(LOWER, 'rain');
    const bars = Array.from({ length: LOWER.bars }, (_, bar) => steps(within(rain, bar * BAR, BAR)).join(' '));
    expect(new Set(bars).size).toBe(bars.length);
  });

  it('marks the head of every round with the lowest stroke of the bell', () => {
    for (const each of track.sections) {
      const bell = play(each, 'turn');
      const heads = bell.filter((note) => note.step % ROUND === 0);
      expect(steps(heads), each.name).toEqual(rounds(each));
      const between = bell.filter((note) => note.step % ROUND !== 0).map((note) => note.note);
      expect(Math.max(...heads.map((note) => note.note)), each.name).toBeLessThan(Math.min(128, ...between));
    }
  });

  it('ends on one stairway at four speeds at once', () => {
    const speeds: readonly (readonly [inst: string, pace: number])[] = [['left', 1], ['harp', 2], ['core', 4], ['bass', 8]];
    const strokes = hits(LEFT).filter((step) => step < 24);
    for (const [inst, pace] of speeds) {
      const first = within(play(SILVER, inst), 0, 24 * pace);
      expect(steps(first), inst).toEqual(strokes.map((step) => step * pace));
      expect(shape(first), inst).toEqual(heights(LEFT).slice(0, strokes.length));
    }
    // Only there: until then the bass has kept to the roots.
    for (const each of [TOP, LOWER, STEPS, EMERALD]) expect(steps(play(each, 'bass')).slice(0, 5), each.name).not.toEqual(strokes.slice(0, 5).map((step) => step * 8));
  });
});
