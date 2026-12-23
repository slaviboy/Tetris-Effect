import { describe, expect, it, vi } from 'vitest';
import type * as Sdk from '@prismfall/sdk';
import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import track from './music/main';

/** What a part was written from: the phrase or the pattern, and how many sixteenths it lasts. */
interface Written {
  readonly text: string;
  readonly sixteenths: number;
}
type Part = PartGenerator & Partial<Written>;
type Note = ReturnType<PartGenerator>[number];

// Declared as functions because the track is loaded, and its phrases counted, before anything else here runs.
function tokens(phrase: string): string[] {
  return phrase.split(/[\s|]+/).filter(Boolean);
}
function lengthOf(phrase: string): number {
  return tokens(phrase).reduce((sum, token) => sum + Number(token.split(':')[1]), 0);
}
function degrees(phrase: string): string[] {
  return tokens(phrase).map((token) => token.split(':')[0] as string).filter((degree) => degree !== '-');
}

// Every melody and pattern keeps the text it was written from, so that the tests can count it.
vi.mock('@prismfall/sdk', async (importOriginal) => {
  const sdk = await importOriginal<typeof Sdk>();
  const melody: typeof sdk.melody = (phrase, opts) => Object.assign(sdk.melody(phrase, opts), { text: phrase, sixteenths: lengthOf(phrase) });
  const beat: typeof sdk.beat = (pattern, opts) => Object.assign(sdk.beat(pattern, opts), { text: pattern, sixteenths: pattern.replace(/[\s|]/g, '').length });
  return { ...sdk, melody, beat };
});

const BAR = track.beatsPerBar * 4;
const generators = (section: SectionSpec, inst: string): readonly Part[] => {
  const part = section.parts[inst];
  return part === undefined ? [] : typeof part === 'function' ? [part] : part;
};
const notes = (section: SectionSpec, inst: string, only?: number): Note[] =>
  generators(section, inst)
    .filter((_, i) => only === undefined || i === only)
    .flatMap((generator) => generator({ inst, bars: section.bars, beatsPerBar: track.beatsPerBar, key: track.key, scale: track.scale, chords: [], rand: () => 0.5 }))
    .sort((a, b) => a.step - b.step);
const written = (section: SectionSpec, inst: string, which = 0): string => generators(section, inst)[which]?.text ?? '';
const at = (index: number): SectionSpec => track.sections[index] as SectionSpec;
const isDrop = (section: SectionSpec): boolean => section.kind === 'drop';
const drops = track.sections.filter(isDrop);

describe('Ferns and Thunder', () => {
  it('is the track the world was promised', () => {
    expect(track).toMatchObject({ id: 'valley-of-giants-main', title: 'Ferns and Thunder', bpm: 74, beatsPerBar: 4, key: 'Eb', scale: 'dorian' });
  });

  it('writes every phrase and pattern to fill its section or a whole fraction of it', () => {
    for (const section of track.sections) {
      for (const inst of Object.keys(section.parts)) {
        for (const { text, sixteenths } of generators(section, inst)) {
          if (text === undefined || sixteenths === undefined) continue;
          expect(sixteenths % BAR, `${section.name}, ${inst}: "${text}" ends inside a bar`).toBe(0);
          expect((section.bars * BAR) % sixteenths, `${section.name}, ${inst}: "${text}" is cut off`).toBe(0);
        }
      }
    }
  });

  it('declares every instrument it plays and plays every instrument it declares, at notes the synth can sound', () => {
    const used = new Set(track.sections.flatMap((section) => Object.keys(section.parts)));
    expect([...used].sort()).toEqual(Object.keys(track.instruments).sort());
    expect(used.size).toBeGreaterThanOrEqual(8);
    expect(used.size).toBeLessThanOrEqual(14);
    expect(track.instruments).toHaveProperty(track.stinger as string);
    for (const section of track.sections) {
      for (const inst of Object.keys(section.parts)) {
        const played = notes(section, inst);
        expect(played.length, `${section.name}, ${inst}`).toBeGreaterThan(0);
        for (const note of played) {
          expect(note.note).toBeGreaterThanOrEqual(24);
          expect(note.note).toBeLessThanOrEqual(100);
          expect(note.vel).toBeGreaterThan(0);
          expect(note.vel).toBeLessThanOrEqual(1);
          expect(note.step).toBeLessThan(section.bars * BAR);
        }
      }
    }
  });

  it('loops for between two and a quarter and four minutes, without its intro', () => {
    const bars = track.sections.slice(track.loopFrom).reduce((sum, section) => sum + section.bars, 0);
    const seconds = (bars * track.beatsPerBar * 60) / track.bpm;
    expect(at(0).kind).toBe('intro');
    expect(track.loopFrom).toBe(1);
    expect(seconds).toBeGreaterThan(135);
    expect(seconds).toBeLessThan(240);
  });

  it('builds twice, opens twice and lets go in between', () => {
    expect(track.sections.map((section) => section.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'build', 'drop', 'outro']);
    const calmest = Math.max(...track.sections.filter((section) => !isDrop(section)).map((section) => section.intensity));
    expect(Math.min(...drops.map((section) => section.intensity))).toBeGreaterThan(calmest);
    expect(at(7).intensity).toBeGreaterThan(at(4).intensity);
    expect(at(5).intensity).toBeLessThan(at(1).intensity);
    expect(notes(at(5), 'hind')).toHaveLength(0);
  });

  describe('the tune', () => {
    const tune = written(at(2), 'reeds');
    const sung = notes(at(2), 'reeds');

    it('stays within a tenth, rests between its phrases and leaps higher in the answer than in the question', () => {
      const heights = sung.map((note) => note.note);
      expect(Math.max(...heights) - Math.min(...heights)).toBe(15);
      expect(tokens(tune).filter((token) => token.startsWith('-')).length).toBeGreaterThanOrEqual(4);
      const top = (from: number): number => Math.max(...sung.filter((note) => note.step >= from * BAR && note.step < (from + 4) * BAR).map((note) => note.note));
      expect(top(4)).toBeGreaterThan(top(0));
      expect(sung.at(-1)?.note).toBe(63);
    });

    it('is asked before it is answered, and comes back low, high and with a second voice', () => {
      const [question, answer] = [tokens(tune).slice(0, 11).join(' '), tokens(tune).slice(11).join(' ')];
      expect(tokens(written(at(1), 'reeds')).join(' ')).toBe(`${question} -:64`);
      expect(tokens(written(at(5), 'reeds')).join(' ')).toBe(`-:64 ${answer}`);
      expect(tokens(written(at(4), 'cello', 1)).join(' ')).toBe(`-:128 ${question} ${answer}`);
      expect(written(at(4), 'reeds', 1)).not.toContain(tune);
      const lowest = (section: SectionSpec, inst: string, from: number): number => Math.min(...notes(section, inst).filter((note) => note.step >= from).map((note) => note.note));
      expect(lowest(at(4), 'cello', 128)).toBe(51);
      expect(lowest(at(7), 'cello', 128)).toBe(63);
      expect(lowest(at(7), 'reeds', 128)).toBe(75);
    });

    it('lies over a bass that stays on the keynote until the drop', () => {
      for (const index of [0, 1, 2, 5, 8]) expect(new Set(notes(at(index), 'bass').map((note) => note.note)), at(index).name).toEqual(new Set([39]));
      for (const section of drops) expect(new Set(notes(section, 'bass').map((note) => note.note)).size, section.name).toBeGreaterThan(3);
      // The last chord of a build is the dominant of the first chord of the drop, a fourth below it.
      for (const index of [3, 6]) expect(notes(at(index), 'bass').at(-1)?.note).toBe((notes(at(index + 1), 'bass')[0]?.note ?? 0) - 5);
    });
  });

  describe('the walk', () => {
    const starts = track.sections.map((_, i) => track.sections.slice(0, i).reduce((sum, section) => sum + section.bars * BAR, 0));
    const start = (index: number): number => starts[index] as number;

    it('steps on the one only in the drops', () => {
      track.sections.forEach((section, i) => {
        const ones = notes(section, 'hind').filter((note) => note.step % BAR === 0).map((note) => note.step / BAR);
        if (!isDrop(section)) expect(ones, section.name).toEqual([]);
        // In step with the bar for eight bars, then for twelve, and one stride more before it parts from it.
        else expect(ones, section.name).toEqual(Array.from({ length: i === 4 ? 9 : 13 }, (_, bar) => bar));
      });
    });

    it('keeps its stride of seven eighths across every seam, stands still for a stride at most and arrives at the drop by arithmetic', () => {
      const STRIDE = 14;
      const heavy = track.sections.flatMap((section, i) => (isDrop(section) ? [] : notes(section, 'hind').map((note) => note.step + start(i))));
      const own = (from: number, to: number): number[] => heavy.filter((step) => step >= start(from) && step < start(to));
      for (const [from, to] of [[0, 4], [6, 7]] as const) {
        const steps = own(from, to);
        const first = steps[0] as number;
        for (const step of steps) expect([0, 7]).toContain((step - first) % STRIDE);
        for (let i = 1; i < steps.length; i++) expect((steps[i] as number) - (steps[i - 1] as number)).toBeLessThanOrEqual(7 + STRIDE);
        expect((start(to) - first) % STRIDE).toBe(0);
      }
      // The seam of the loop: from the last drop through the outro into the first verse.
      const length = start(8) + at(8).bars * BAR;
      const seam = [...own(8, 9), ...own(1, 2).map((step) => step - start(1) + length)];
      for (const step of seam) expect([0, 7]).toContain((step - (start(7) + 12 * BAR)) % STRIDE);
    });

    it('has a fore foot after every hind foot and the ferns closing behind each', () => {
      for (const section of track.sections.filter((s) => s.parts.hind)) {
        const steps = (inst: string): Set<number> => new Set(notes(section, inst).map((note) => note.step));
        const [fore, ferns] = [steps('fore'), steps('ferns')];
        for (const hind of steps('hind')) {
          if (hind + 3 < section.bars * BAR) expect(fore, `${section.name} ${hind}`).toContain(hind + 3);
          if (hind + 1 < section.bars * BAR) expect(ferns, `${section.name} ${hind}`).toContain(hind + 1);
        }
      }
    });

    it('has a calf beside it in the last drop, three beats to a stride against its four', () => {
      const calf = notes(at(7), 'fore', 1).map((note) => note.step);
      expect(calf.slice(0, 5)).toEqual([0, 3, 6, 9, 12]);
      expect(generators(at(4), 'fore')).toHaveLength(1);
    });
  });

  describe('the comet', () => {
    const question = degrees(written(at(2), 'reeds')).slice(0, 9);

    it('knows one more note of the question in every section', () => {
      expect(question).toHaveLength(9);
      track.sections.forEach((section, i) => expect(degrees(written(section, 'comet')), section.name).toEqual(question.slice(0, i + 1)));
    });

    it('sings it whole and alone at the end, in the rhythm of the reeds, and stops on the sixth', () => {
      const rhythm = (section: SectionSpec, inst: string): number[] => notes(section, inst, 0).slice(0, 9).map((note) => note.step);
      expect(rhythm(at(8), 'comet')).toEqual(rhythm(at(2), 'reeds'));
      for (const voice of ['reeds', 'cello', 'choir', 'bull', 'answer']) expect(at(8).parts).not.toHaveProperty(voice);
      expect(degrees(written(at(8), 'comet')).at(-1)).toBe('6');
    });
  });

  it('shares the sixteenths out between the two marimbas, which never strike together', () => {
    for (const section of track.sections.filter((s) => s.parts.undergrowth)) {
      const [left, right] = ['marimba', 'undergrowth'].map((inst) => new Set(notes(section, inst).map((note) => note.step))) as [Set<number>, Set<number>];
      for (const step of right) expect(left, `${section.name} ${step}`).not.toContain(step);
      if (isDrop(section)) expect(left.size + right.size).toBe(section.bars * BAR);
    }
  });

  it('lets the two horns answer each other, and sound together only at the end of the last drop', () => {
    track.sections.forEach((section, i) => {
      const [bull, answer] = [notes(section, 'bull'), notes(section, 'answer')];
      const together = bull.flatMap((a) => answer.filter((b) => a.step < b.step + b.dur && b.step < a.step + a.dur).map((b) => Math.max(a.step, b.step)));
      if (i !== 7) expect(together, section.name).toEqual([]);
      else expect(Math.min(...together)).toBeGreaterThanOrEqual(12 * BAR);
    });
  });

  it('holds in the mist what the harmony says', () => {
    const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
    const tones = (symbol: string): number[] => {
      const [, numeral = '', suffix = ''] = /^([ivIV]+)(.*)$/.exec(symbol) ?? [];
      const root = ROMAN.indexOf(numeral.toLowerCase());
      const above = suffix === 'sus4' ? [0, 3, 4] : suffix === 'add9' ? [0, 2, 4, 8] : suffix === '7' ? [0, 2, 4, 6] : [0, 2, 4];
      return above.map((step) => ((root + step) % 7) + 1);
    };
    for (const section of track.sections) {
      for (const voice of generators(section, 'mist')) {
        degrees(voice.text ?? '').forEach((degree, bar) => {
          const symbol = section.chords[bar % section.chords.length] as string;
          expect(tones(symbol), `${section.name}, bar ${bar + 1}: ${degree} in ${symbol}`).toContain(Number(degree.replace(/[',]/g, '')));
        });
      }
    }
  });
});
