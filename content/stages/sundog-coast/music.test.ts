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

// Every melody and pattern keeps the text it was written from, so that the tests can count it.
vi.mock('@prismfall/sdk', async (importOriginal) => {
  const sdk = await importOriginal<typeof Sdk>();
  const melody: typeof sdk.melody = (phrase, opts) => Object.assign(sdk.melody(phrase, opts), { text: phrase, sixteenths: lengthOf(phrase) });
  const beat: typeof sdk.beat = (pattern, opts) => Object.assign(sdk.beat(pattern, opts), { text: pattern, sixteenths: pattern.replace(/[\s|]/g, '').length });
  return { ...sdk, melody, beat };
});

const BAR = track.beatsPerBar * 4;
/** The tune: sixteen bars. */
const TUNE = 16 * BAR;
/** The raised fourth of B lydian, E sharp, as a pitch class. */
const GLINT = 5;

const generators = (section: SectionSpec, inst: string): readonly Part[] => {
  const part = section.parts[inst];
  return part === undefined ? [] : typeof part === 'function' ? [part] : part;
};
const notes = (section: SectionSpec, inst: string): Note[] =>
  generators(section, inst)
    .flatMap((generator) => generator({ inst, bars: section.bars, beatsPerBar: track.beatsPerBar, key: track.key, scale: track.scale, chords: [], rand: () => 0.5 }))
    .sort((a, b) => a.step - b.step);
/** Where the notes of a part start and which pitch class they have, `from` and `to` in sixteenths. */
const line = (section: SectionSpec, inst: string, from = 0, to = section.bars * BAR): { at: number; pitch: number }[] =>
  notes(section, inst).filter((note) => note.step >= from && note.step < to).map((note) => ({ at: note.step - from, pitch: note.note % 12 }));
const at = (index: number): SectionSpec => track.sections[index] as SectionSpec;
const isDrop = (section: SectionSpec): boolean => section.kind === 'drop';
const drops = track.sections.filter(isDrop);
/** The true sun's tune as it is first heard. */
const tune = line(at(1), 'sun');

describe('Three Suns', () => {
  it('is the track the world was promised', () => {
    expect(track).toMatchObject({ id: 'sundog-coast-main', title: 'Three Suns', bpm: 142, beatsPerBar: 3, key: 'B', scale: 'lydian' });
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
          expect(note.note).toBeLessThanOrEqual(96);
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

  it('builds twice, opens twice, and lets go in between', () => {
    expect(track.sections.map((section) => section.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'bridge', 'build', 'drop', 'outro']);
    const calmest = Math.max(...track.sections.filter((section) => !isDrop(section)).map((section) => section.intensity));
    expect(Math.min(...drops.map((section) => section.intensity))).toBeGreaterThan(calmest);
    expect(at(8).intensity).toBeGreaterThan(at(4).intensity);
    expect(at(5).intensity).toBeLessThan(at(1).intensity);
    for (const drum of ['kick', 'brush', 'bass', 'ice']) expect(at(5).parts).not.toHaveProperty(drum);
  });

  it('has a tune within a tenth, with a breath in every phrase, and the raised fourth in every phrase', () => {
    const heights = notes(at(1), 'sun').map((note) => note.note);
    expect(Math.max(...heights) - Math.min(...heights)).toBe(16);
    expect(tokens(generators(at(1), 'sun')[0]?.text ?? '').filter((token) => token.startsWith('-')).length).toBeGreaterThanOrEqual(4);
    for (let phrase = 0; phrase < TUNE; phrase += 4 * BAR) expect(tune.filter((note) => note.at >= phrase && note.at < phrase + 4 * BAR).map((note) => note.pitch)).toContain(GLINT);
  });

  describe('the images', () => {
    /** For every note of an image, the note of the tune it is an image of: the one of its pitch that lies `away` from it. */
    const imaged = (image: readonly { at: number; pitch: number }[], away: number): number[] =>
      image.map((note) => tune.findIndex((true_) => true_.pitch === note.pitch && (true_.at + away + TUNE) % TUNE === note.at));

    it('show the tune a quarter of a bar early on the left and a quarter of a bar late on the right', () => {
      for (const [section, from] of [[at(2), 0], [at(4), 0], [at(4), TUNE], [at(6), 0], [at(8), 0]] as const) {
        const [left, right] = [imaged(line(section, 'left', from, from + TUNE), -BAR / 4), imaged(line(section, 'right', from, from + TUNE), BAR / 4)];
        expect(left, section.name).not.toContain(-1);
        expect(right, section.name).not.toContain(-1);
        // A few notes are missing in each, never the same ones and never a raised fourth.
        for (const image of [left, right]) {
          expect(image.length).toBeLessThanOrEqual(tune.length - 6);
          expect(image.length).toBeGreaterThanOrEqual(tune.length - 9);
          expect(image.filter((i) => tune[i]?.pitch === GLINT)).toHaveLength(tune.filter((note) => note.pitch === GLINT).length);
        }
        expect(new Set([...left, ...right]).size).toBe(tune.length);
      }
      expect(track.instruments.left?.pan).toBeLessThan(-0.5);
      expect(track.instruments.right?.pan).toBeGreaterThan(0.5);
      expect(track.instruments.sun?.pan ?? 0).toBe(0);
    });

    it('are heard as glints before the sun is, and not at all with the lone sun', () => {
      for (const inst of ['left', 'right']) {
        expect(new Set(line(at(0), inst).map((note) => note.pitch))).toEqual(new Set([GLINT]));
        expect(at(1).parts).not.toHaveProperty(inst);
        expect(at(9).parts).not.toHaveProperty(inst);
      }
      expect(at(0).parts).not.toHaveProperty('sun');
    });

    it('play alone in the bridge, around a hole of the shape of the tune', () => {
      const bridge = at(6);
      for (const voice of ['sun', 'glass', 'deep', 'arc', 'kick']) expect(bridge.parts).not.toHaveProperty(voice);
      const struck = new Set(tune.map((note) => note.at));
      // The sky only swells; everything else that sounds keeps off the places of the tune's notes.
      for (const inst of Object.keys(bridge.parts).filter((name) => name !== 'sky')) {
        for (const note of line(bridge, inst)) expect(struck, `${inst} at ${note.at}`).not.toContain(note.at);
      }
    });

    it('close in on the sun at the very end, until all three strike as one', () => {
      const phrase = 4 * BAR;
      const sun = line(at(8), 'sun', TUNE);
      const ofLastPhrase = (note: { at: number }): boolean => note.at >= 3 * phrase;
      for (const [inst, side] of [['left', -1], ['right', 1]] as const) {
        const image = line(at(8), inst, TUNE);
        const places = sun.map((note) => ({ ...note, at: note.at + side * (3 - Math.floor(note.at / phrase)) }));
        for (const note of image) expect(places, `${inst} at ${note.at}`).toContainEqual(note);
        expect(image.filter(ofLastPhrase)).toEqual(sun.filter(ofLastPhrase));
      }
    });
  });

  it('has the same tune in the low strings, four times as slow, half of it under each drop', () => {
    const slow = [...line(at(4), 'deep'), ...line(at(8), 'deep').map((note) => ({ ...note, at: note.at + 2 * TUNE }))];
    expect(slow).toEqual(tune.map((note) => ({ ...note, at: note.at * 4 })));
    expect(line(at(5), 'deep')).toEqual(slow.slice(0, 3));
    for (const section of track.sections) section.chords.forEach((chord, bar) => expect(chord, `${section.name}, bar ${bar + 1}`).toBe(section.chords[bar - (bar % 4)]));
  });

  it('climbs a chain of fifths into the tune', () => {
    for (const index of [3, 7]) {
      // The stair's last four steps and the first three notes of the tune are the seven notes of the scale, a fifth apart.
      const chain = [...line(at(index), 'sun').slice(-4), ...line(at(index + 1), 'sun').slice(0, 3)].map((note) => note.pitch);
      for (let i = 1; i < chain.length; i++) expect(((chain[i] as number) - (chain[i - 1] as number) + 12) % 12).toBe(7);
      expect(chain.at(-1)).toBe(GLINT);
    }
  });

  it('never dances a waltz: bass and drum go two to the bar and leave the second and third beats alone', () => {
    for (const section of track.sections) {
      for (const inst of ['kick', 'bass']) {
        const steps = notes(section, inst).filter((note) => inst === 'bass' || note.vel > 0.5).map((note) => note.step % BAR);
        // The bass has one note of its own before a new chord, on the way to it.
        for (const step of steps) expect([0, 2, 3, 6, 9, 10], `${section.name}, ${inst}`).toContain(step);
      }
    }
    for (const section of drops) expect(line(section, 'kick').filter((note) => note.at % BAR === 0 || note.at % BAR === BAR / 2)).toHaveLength(section.bars * 2);
  });

  it('draws one arc over the last drop: up to a single top note and down again', () => {
    const arc = notes(at(8), 'arc').map((note) => note.note);
    const top = arc.indexOf(Math.max(...arc));
    expect(arc.filter((note) => note === arc[top])).toHaveLength(1);
    expect(arc.slice(0, top + 1)).toEqual([...arc.slice(0, top + 1)].sort((a, b) => a - b));
    expect(arc.slice(top)).toEqual([...arc.slice(top)].sort((a, b) => b - a));
    expect(top).toBeGreaterThan(arc.length / 2);
    expect(at(4).parts).not.toHaveProperty('arc');
  });
});
