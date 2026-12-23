import { describe, expect, it } from 'vitest';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import piece from './music/main';

type Note = ReturnType<PartGenerator>[number];
type Chord = Parameters<PartGenerator>[0]['chords'][number];

const BAR = piece.beatsPerBar * 4;
/** Two bars in, two bars out. */
const BREATH = 4 * BAR;
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

/** A roman chord as the sequencer reads it: scale degrees stacked on its root. */
function chord(symbol: string): Chord {
  const [, numeral = '', suffix = ''] = /^([ivIV]+)(.*)$/.exec(symbol) ?? [];
  const degree = NUMERALS.indexOf(numeral.toLowerCase()) + 1;
  return { degree, tones: (suffix === '7' ? [0, 2, 4, 6] : [0, 2, 4]).map((step) => degree + step), symbol };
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
const steps = (notes: readonly Note[]): number[] => notes.map((note) => note.step);
const pitches = (notes: readonly Note[]): number[] => notes.map((note) => note.note);
const inFirstBreath = (note: Note): boolean => note.step < BREATH;
/** The first beat of every rung of a fluttering part: the notes that stand out over the one before. */
const accents = (notes: readonly Note[]): number[] => steps(notes.filter((note, i) => i === 0 || note.vel > (notes[i - 1] as Note).vel * 1.09));
/** The sizes of the groups of beats that single wings make, in the order they come. */
function groups(name: string): number[] {
  const found: { at: number; size: number }[] = [];
  for (const inst of ['harp', 'wings']) {
    play(section(name), inst).forEach((note, i, all) => {
      if (i > 0 && note.step - (all[i - 1] as Note).step <= 2) (found.at(-1) as { size: number }).size++;
      else found.push({ at: note.step, size: 1 });
    });
  }
  return found.sort((a, b) => a.at - b.at).map((group) => group.size);
}

const SWELLS = ['cellos', 'horns', 'voices', 'violins'];

describe('The Trees Are Breathing', () => {
  it('is the track the world was promised', () => {
    expect([piece.id, piece.title, piece.bpm, piece.beatsPerBar, piece.key, piece.scale]).toEqual(['monarch-grove-main', 'The Trees Are Breathing', 184, 6, 'C#', 'lydian']);
  });

  it('plays only instruments it declares, and all of them', () => {
    const declared = Object.keys(piece.instruments).sort();
    const heard = new Set(piece.sections.flatMap((s) => Object.keys(s.parts).filter((inst) => play(s, inst).length > 0)));
    expect([...heard].sort()).toEqual(declared);
    expect(declared.length).toBeLessThanOrEqual(14);
    for (const s of piece.sections) for (const inst of Object.keys(s.parts)) expect(declared).toContain(inst);
    expect(declared).toContain(piece.stinger);
  });

  it('fills every section exactly, but for what happens only once', () => {
    // The rustle is left out: its quietest hits come and go with the breath.
    const once = Object.fromEntries(piece.sections.map((s) => [s.name, Object.keys(s.parts).filter((inst) => !inst.startsWith('rustle') && !fits(s, inst)).sort()]).filter(([, parts]) => (parts as string[]).length > 0));
    expect(once).toEqual({
      frost: ['harp', 'wings'],
      'the sun reaches the tree': ['cellos', 'harp', 'horns', 'violins', 'voices', 'wings'],
      'one tree at night': ['air'],
      'every tree at once': ['cellos', 'harp', 'horns', 'violas', 'violins', 'voices', 'wings'],
      'the mountain takes off': ['harp', 'violas', 'wings'],
      'the wings settle': ['harp', 'wings'],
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

  it('lifts twice, with a cloud and a night between, and is stillest at night', () => {
    expect(piece.sections.map((s) => s.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'bridge', 'verse', 'build', 'drop', 'outro']);
    for (const s of piece.sections) expect(s.bars % 4).toBe(0);
    const loop = piece.sections.slice(piece.loopFrom);
    const seconds = (loop.reduce((bars, s) => bars + s.bars, 0) * piece.beatsPerBar * 60) / piece.bpm;
    expect(seconds).toBeGreaterThan(135);
    expect(seconds).toBeLessThan(240);
    const ranked = [...loop].sort((a, b) => b.intensity - a.intensity);
    expect(ranked[0]?.name).toBe('the mountain takes off');
    expect(ranked[1]?.kind).toBe('drop');
    expect(ranked.at(-1)?.kind).toBe('bridge');
    piece.sections.forEach((s, i) => { if (s.kind === 'build') expect(s.intensity).toBeGreaterThan(piece.sections[i - 1]?.intensity ?? 1); });
  });

  it('breathes in on a major chord and out on the minor chord a third below', () => {
    for (const s of piece.sections.filter((candidate) => ['intro', 'verse', 'drop', 'outro'].includes(candidate.kind))) {
      expect(s.chords).toHaveLength(s.bars);
      for (let bar = 0; bar < s.bars; bar += 4) {
        const [first, second, third, fourth] = s.chords.slice(bar, bar + 4) as [string, string, string, string];
        expect([first, third]).toEqual([second, fourth]);
        expect(['I', 'II', 'V']).toContain(first);
        expect((chord(first).degree - chord(third).degree + 7) % 7).toBe(2);
        expect(third).toBe(third.toLowerCase());
      }
    }
    // The forest only breathes in before a flight, and only out under the cloud.
    for (const s of piece.sections.filter((candidate) => candidate.kind === 'build')) expect(s.chords.slice(4)).toEqual(['II', 'II', 'II', 'II']);
    expect(section('a cloud over the sun').chords.every((symbol) => symbol === symbol.toLowerCase())).toBe(true);
  });

  it('never breathes all together: the wave takes a bar from each layer to the next', () => {
    for (const s of piece.sections.filter((candidate) => ['intro', 'verse', 'drop', 'outro'].includes(candidate.kind))) {
      SWELLS.forEach((inst, late) => {
        const starts = [...new Set(steps(play(s, inst)))];
        expect(starts).toEqual(Array.from({ length: s.bars / 4 }, (_, breath) => breath * BREATH + late * BAR));
      });
    }
    // It goes from left to right.
    const places = SWELLS.map((inst) => piece.instruments[inst]?.pan ?? 0);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  it('has two against three at every moment of a flight', () => {
    const flight = section('the whole tree lifts');
    const inThree = [0, 8, 16, 24, 32, 40];
    const inTwo = [0, 12, 24, 36];
    // The flutes go out while the harp goes in, so one is always in three and the other in two.
    const harp = play({ ...flight, parts: { harp: (flight.parts.harp as readonly PartGenerator[])[1] as PartGenerator } }, 'harp').filter(inFirstBreath);
    expect(accents(harp)).toEqual([...inThree, ...inTwo.map((step) => step + 48)]);
    expect(accents(play(flight, 'wings').filter(inFirstBreath))).toEqual([...inTwo, ...inThree.map((step) => step + 48)]);
    // Two neighbouring notes changing places, never the same one twice within a rung.
    for (const wing of [harp, play(flight, 'wings').filter(inFirstBreath)]) {
      const turns = accents(wing);
      wing.slice(1).forEach((note, i) => { if (!turns.includes(note.step)) expect(note.note).not.toBe(wing[i]?.note); });
    }
    // The strokes: six quick ones to climb, four slow ones to glide, down and up in turn.
    expect(steps(play(flight, 'down').filter(inFirstBreath))).toEqual([0, 16, 32, 48, 72]);
    expect(steps(play(flight, 'up').filter(inFirstBreath))).toEqual([8, 24, 40, 60, 84]);
    // The tune and the bass climb in three as well: three notes over two bars.
    for (const inst of ['tune', 'roots']) expect(steps(play(flight, inst).filter((note) => note.step < 48))).toEqual([0, 16, 32]);
  });

  it('has a wide tune that sleeps, flies, and is sung backwards under the cloud', () => {
    const flight = play(section('the mountain takes off'), 'tune');
    expect(Math.max(...pitches(flight)) - Math.min(...pitches(flight))).toBeLessThanOrEqual(19);
    // Two sixths, the second a step above the first.
    const [a, b, c, d] = pitches(flight) as [number, number, number, number];
    expect([b - a, d - c, c - a]).toEqual([8, 8, 2]);
    // Asleep it is the same six notes, a bar each but for the last.
    for (const name of ['a shiver goes through them', 'the first ray']) {
      const asleep = play(section(name), 'tune');
      expect(asleep).toHaveLength(6);
      const down = (flight[0]?.note ?? 0) - (asleep[0]?.note ?? 0);
      expect(pitches(asleep).map((note) => note + down)).toEqual(pitches(flight).slice(0, 6));
      expect(steps(asleep)).toEqual([0, 1, 2, 3, 4, 5].map((bar) => bar * BAR));
    }
    expect(pitches(play(section('a cloud over the sun'), 'air'))).toEqual([d, c, b, a]);
    // It rests, and the last flight comes home to the keynote.
    const rests = flight.map((note, i) => (flight[i + 1]?.step ?? section('the mountain takes off').bars * BAR) - note.step - note.dur);
    expect(rests.filter((rest) => rest >= 8).length).toBeGreaterThanOrEqual(8);
    expect((flight.at(-1)?.note ?? 0) % 12).toBe(1);
  });

  it('is followed by the flute, a bar behind and an octave above, in the last flight', () => {
    const last = section('the mountain takes off');
    const [tune, flute] = [play(last, 'tune'), play(last, 'air')];
    const first = flute.slice(0, 15);
    expect(steps(first).map((step) => step - BAR)).toEqual(steps(tune).slice(0, 15));
    expect(pitches(first).map((note) => note - 12)).toEqual(pitches(tune).slice(0, 15));
    // The first flight has it in unison.
    expect(pitches(play(section('the whole tree lifts'), 'air'))).toEqual(pitches(play(section('the whole tree lifts'), 'tune')));
  });

  it('falls into step before a flight, holds its breath, and is full on the first beat', () => {
    for (const s of piece.sections.filter((candidate) => candidate.kind === 'build')) {
      const end = s.bars * BAR;
      const starts = SWELLS.map((inst) => [...new Set(steps(play(s, inst)))]);
      // Three breaths each: one after the other, then all together, then the one the flight begins on.
      for (const own of starts) expect(own).toHaveLength(3);
      expect(starts.map((own) => own[0])).toEqual([0, 12, 24, 36]);
      expect(starts.map((own) => own[1])).toEqual(SWELLS.map(() => BREATH));
      SWELLS.forEach((inst, i) => {
        const attack = ((piece.instruments[inst]?.attack ?? 0) * piece.bpm * 4) / 60;
        expect((starts[i]?.[2] ?? 0) + attack).toBeCloseTo(end, 6);
      });
      // Nothing is struck in the last half bar: only the breath and the flute are left.
      for (const inst of Object.keys(s.parts)) if (!SWELLS.includes(inst)) for (const note of play(s, inst)) expect(note.step).toBeLessThan(end - 11);
      const flute = play(s, 'air').at(-1) as Note;
      expect(flute.step + flute.dur).toBe(end);
      // The strokes come closer and closer.
      const strokes = [...steps(play(s, 'down')), ...steps(play(s, 'up'))].sort((x, y) => x - y);
      const closing = strokes.slice(1).map((step, i) => step - (strokes[i] as number));
      expect([closing[0], closing.at(-1)]).toEqual([12, 2]);
      closing.slice(1).forEach((gap, i) => expect(gap).toBeLessThanOrEqual(closing[i] as number));
    }
  });

  it('leaves one tree at night: four voices open from one note and fold up again', () => {
    const night = section('one tree at night');
    expect(Object.keys(night.parts)).toEqual(['air']);
    const chords = Array.from({ length: night.bars }, (_, bar) => pitches(play(night, 'air').filter((note) => Math.floor(note.step / BAR) === bar)));
    for (const own of chords) expect(own).toHaveLength(4);
    const width = chords.map((own) => Math.max(...own) - Math.min(...own));
    expect([width[0], width.at(-1)]).toEqual([0, 0]);
    expect([...width.slice(0, 4)].sort((a, b) => a - b)).toEqual(width.slice(0, 4));
    expect([...width.slice(4)].sort((a, b) => b - a)).toEqual(width.slice(4));
    // Three of them come back exactly the way they went; the lowest goes a third deeper.
    const upper = chords.map((own) => own.slice(1).join(' '));
    expect([...upper].reverse()).toEqual(upper);
    expect((chords[4]?.[0] ?? 0) - (chords[3]?.[0] ?? 0)).toBe(-3);
  });

  it('stirs in growing groups and settles in shrinking ones', () => {
    expect(groups('frost')).toEqual([3, 4, 5, 6, 8]);
    expect(groups('the wings settle')).toEqual([8, 6, 5, 4, 3, 2, 1]);
  });
});
