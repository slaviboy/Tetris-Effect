import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import { describe, expect, it } from 'vitest';
import track, { ANSWERING, CALLS, DROPS, DROPS_CHANGED, LAST_WORDS, OVERLAPPED, THOUGHTS, spaced } from './music/main';

type Context = Parameters<PartGenerator>[0];
type Chord = Context['chords'][number];
interface Note {
  readonly step: number;
  readonly note: number;
  readonly dur: number;
  readonly vel: number;
}

const BAR = track.beatsPerBar * 4;
const OCTAVE = 12;
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

/** A chord as the sequencer reads it, for the kinds this piece uses. */
function chordOf(symbol: string): Chord {
  const [, roman = '', kind = ''] = /^([ivIV]+)(.*)$/.exec(symbol) ?? [];
  const degree = ROMAN.indexOf(roman.toLowerCase()) + 1;
  const steps = { '': [0, 2, 4], '7': [0, 2, 4, 6], '9': [0, 2, 4, 6, 8], sus2: [0, 1, 4], sus4: [0, 3, 4], add9: [0, 2, 4, 8] }[kind];
  if (!degree || !steps) throw new Error(`${symbol}: not a chord of this piece`);
  return { degree, tones: steps.map((s) => degree + s), symbol };
}
const symbolAt = (section: SectionSpec, bar: number): string => section.chords[(bar % section.bars) % section.chords.length] as string;

const generatorsOf = (section: SectionSpec, inst: string): PartGenerator[] => [section.parts[inst] ?? []].flat() as PartGenerator[];
/** What one generator plays in a section; for `times` as long, to hear whether it comes round. */
function perform(section: SectionSpec, inst: string, generator: PartGenerator, times = 1): Note[] {
  const bars = section.bars * times;
  const ctx: Context = { inst, bars, beatsPerBar: track.beatsPerBar, key: track.key, scale: track.scale, chords: Array.from({ length: bars }, (_, bar) => chordOf(symbolAt(section, bar))), rand: () => 0.5 };
  return generator(ctx);
}
/** Everything a part plays in a section, in order. */
const play = (section: SectionSpec, inst: string): Note[] =>
  generatorsOf(section, inst)
    .flatMap((generator) => perform(section, inst, generator))
    .sort((a, b) => a.step - b.step || a.note - b.note);
/** What is heard of it: without the silent notes that only start a glide, on whole sixteenths. */
const heard = (section: SectionSpec, inst: string): Note[] => play(section, inst).filter((n) => n.vel > 0.1).map((n) => ({ ...n, step: Math.floor(n.step) }));

/** Notes as "step:pitch", moved by some steps and semitones: two parts are in canon when these are equal. */
const line = (notes: readonly Note[], later = 0, higher = 0): string[] => notes.map((n) => `${n.step + later}:${n.note + higher}`);
const lengthOf = (phrase: string): number => phrase.split(/[\s|]+/).reduce((sum, token) => sum + Number(token.split(':')[1]), 0);
const endOf = (notes: readonly Note[], before: number): Note => notes.filter((n) => n.step < before).at(-1) as Note;

/** C Phrygian, in semitones above C. */
const SCALE = [0, 1, 3, 5, 7, 8, 10];
/** The note of the ground under a moment. */
const groundAt = (section: SectionSpec, step: number): number => (play(section, 'ground').filter((n) => n.step <= step).at(-1) as Note).note;
/** Whether a note is at home: the octave, third or fifth of the ground, or a note of the chord in the air above it. */
const atHome = (section: SectionSpec, note: Note): boolean => {
  const bar = Math.floor(note.step / BAR) * BAR;
  if ([0, 3, 4, 7].includes((note.note - groundAt(section, note.step)) % OCTAVE)) return true;
  return play(section, 'pad').some((n) => n.step <= bar && n.step + n.dur > bar && (n.note - note.note) % OCTAVE === 0);
};
/** How many steps of the scale the ground goes up from one moment to another (0 to 6). */
const climb = (section: SectionSpec, from: number, to: number): number => {
  const degree = (step: number): number => SCALE.indexOf(groundAt(section, step) % OCTAVE);
  return (degree(to) - degree(from) + 7) % 7;
};

const named = (name: string): SectionSpec => track.sections.find((s) => s.name === name) as SectionSpec;
const first = named('a voice, and the same voice');
const second = named('it knows the words');
const drop = named('the whole hall sings');
const silence = named('nothing answers');
const bridge = named('something is thinking about it');
const last = named('the dark speaks first');

describe('What the Dark Says Back', () => {
  it('is the piece the world was written against', () => {
    expect(track).toMatchObject({ id: 'echo-hollow-main', title: 'What the Dark Says Back', bpm: 86, beatsPerBar: 4, key: 'C', scale: 'phrygian' });
  });

  it('plays every instrument it declares and no other', () => {
    const played = new Set(track.sections.flatMap((s) => Object.keys(s.parts)));
    expect([...played].sort()).toEqual(Object.keys(track.instruments).sort());
    expect(Object.keys(track.instruments)).toContain(track.stinger);
  });

  it('gives every phrase six beats, and every part comes round at the end of its section', () => {
    for (const phrase of [...CALLS, ...THOUGHTS, ...OVERLAPPED, ...ANSWERING, ...LAST_WORDS]) expect(lengthOf(phrase), phrase).toBe(24);
    for (const drops of [DROPS, DROPS_CHANGED]) expect(lengthOf(drops)).toBe(2 * BAR);
    expect(lengthOf(spaced(CALLS, 48))).toBe(second.bars * BAR);
    for (const section of track.sections) {
      expect(section.bars % section.chords.length, `${section.name}: chords`).toBe(0);
      const steps = section.bars * BAR;
      for (const inst of Object.keys(section.parts)) {
        for (const generator of generatorsOf(section, inst)) {
          const once = perform(section, inst, generator);
          expect(once.length, `${section.name}/${inst}`).toBeGreaterThan(0);
          for (const n of once) expect(n.step >= 0 && n.step < steps && n.note >= 12 && n.note <= 110, `${section.name}/${inst} at ${n.step}`).toBe(true);
          // Played for twice as many bars, a part that fits its section starts again where the section ends. (A breath is drawn only once.)
          const twice = perform(section, inst, generator, 2);
          if (twice.every((n) => n.step < steps)) continue;
          const again = new Set(line(twice));
          for (const n of line(once, steps)) expect(again.has(n), `${section.name}/${inst} at ${n}`).toBe(true);
        }
      }
    }
  });

  it('loops for between two and a quarter and four minutes, without its intro', () => {
    expect(track.loopFrom).toBe(1);
    const bars = track.sections.slice(track.loopFrom).reduce((sum, s) => sum + s.bars, 0);
    const seconds = (bars * track.beatsPerBar * 60) / track.bpm;
    expect(seconds).toBeGreaterThan(135);
    expect(seconds).toBeLessThan(240);
  });

  it('builds twice, arrives twice, lets go in between, and is fullest at the end', () => {
    expect(track.sections.map((s) => s.kind)).toEqual(['intro', 'verse', 'verse', 'build', 'drop', 'break', 'bridge', 'build', 'drop', 'outro']);
    expect(track.sections.reduce((a, b) => (b.intensity > a.intensity ? b : a))).toBe(last);
    expect(silence.intensity).toBeLessThan(0.25);
    track.sections.forEach((s, i) => {
      if (s.kind === 'build') expect(s.intensity, s.name).toBeGreaterThan(track.sections[i - 1]?.intensity ?? 1);
    });
  });

  it('has a tune within a twelfth, with room to listen in it, and keeps the highest note for the end', () => {
    const notes = track.sections.flatMap((s) => heard(s, 'near').map((n) => n.note));
    const top = Math.max(...notes);
    expect(top - Math.min(...notes)).toBeLessThanOrEqual(19);
    expect(track.sections.filter((s) => heard(s, 'near').some((n) => n.note === top))).toEqual([last]);
    for (const [section, phrases] of [[first, 2], [second, 4], [bridge, 4]] as const) {
      const sung = heard(section, 'near');
      const rests = sung.filter((n, i) => (sung[i + 1]?.step ?? section.bars * BAR) - (n.step + n.dur) >= 16);
      expect(rests.length, section.name).toBe(phrases);
    }
  });

  it('is answered by the cave in the same words, an octave lower, from the other side, and sooner each time', () => {
    const { near, cave } = track.instruments;
    expect(near?.pan ?? 0).toBeLessThan(0);
    expect(cave?.pan ?? 0).toBeGreaterThan(0);
    expect(cave?.reverb ?? 0).toBeGreaterThan(3 * (near?.reverb ?? 1));
    // Eight beats behind, then six: note for note.
    expect(line(heard(first, 'cave'))).toEqual(line(heard(first, 'near'), 32, -OCTAVE));
    expect(line(heard(second, 'cave'))).toEqual(line(heard(second, 'near'), 24, -OCTAVE));
    // Four beats behind the two overlap: held notes give way, but how a phrase begins is still what comes back.
    const heads = (notes: readonly Note[], from: number): Note[] => notes.filter((n) => n.step >= from && (n.step - from) % 32 < 12);
    expect(line(heads(heard(drop, 'cave'), 16))).toEqual(line(heads(heard(drop, 'near'), 0), 16, -OCTAVE));
    // And once nothing does.
    expect(heard(silence, 'near').length).toBeGreaterThan(0);
    expect(play(silence, 'cave')).toEqual([]);
  });

  it('asks a question with every call, and the ground goes up a step to answer it', () => {
    for (const [section, every, behind] of [[first, 64, 32], [second, 48, 24]] as const) {
      for (let at = 0; at < section.bars * BAR; at += every) {
        const call = endOf(heard(section, 'near'), at + 24);
        const answer = endOf(heard(section, 'cave'), at + behind + 24);
        expect(atHome(section, call), `${section.name}: the call at ${at}`).toBe(false);
        expect(atHome(section, answer), `${section.name}: its answer`).toBe(true);
        expect(climb(section, call.step, answer.step)).toBe(1);
      }
    }
  });

  it('thinks about it: in the bridge the rhythm stays and one or two notes of every answer do not', () => {
    const calls = heard(bridge, 'near');
    const answers = heard(bridge, 'cave');
    expect(answers.map((n) => n.step - 24)).toEqual(calls.map((n) => n.step));
    expect(line(heard(bridge, 'throat'))).toEqual(line(answers));
    const changed = calls.map((n, i) => n.note - OCTAVE !== answers[i]?.note);
    for (let phrase = 0; phrase < 4; phrase++) {
      const notes = changed.filter((different, i) => different && Math.floor((calls[i] as Note).step / 48) === phrase).length;
      expect(notes >= 1 && notes <= 2, `answer ${phrase + 1}: ${notes} changed`).toBe(true);
    }
  });

  it('lets the cave speak first at the end; the near voice follows in its words, and is at home', () => {
    const leads = heard(last, 'cave');
    const follows = heard(last, 'near');
    const steps = last.bars * BAR;
    expect(leads[0]?.step).toBe(0);
    expect(line(follows)).toEqual(line(leads.filter((n) => n.step + 16 < steps), 16, OCTAVE));
    for (let at = 16; at < steps; at += 32) expect(atHome(last, endOf(follows, at + 24)), `the phrase at ${at}`).toBe(true);
    // The first time through, the ground comes down a step to every phrase that follows (six up is one down).
    for (let bar = 0; bar < 8; bar += 2) expect(climb(last, bar * BAR, (bar + 1) * BAR)).toBe(6);
    // The roof is the third voice: two bars behind the cave, two octaves up.
    const words = new Set(line(leads, 32, 2 * OCTAVE));
    const roof = line(heard(last, 'roof'));
    expect(roof.length).toBeGreaterThan(8);
    expect(roof.filter((n) => !words.has(n))).toEqual([]);
  });

  it('never lets the two voices rub: no minor second or ninth while both sound', () => {
    for (const section of [drop, last]) {
      for (const a of heard(section, 'near')) {
        for (const b of heard(section, 'cave')) {
          const together = Math.min(a.step + a.dur, b.step + b.dur) - Math.max(a.step, b.step);
          if (together >= 1) expect(Math.abs(a.note - b.note) % OCTAVE, `${section.name}: ${a.step} against ${b.step}`).not.toBe(1);
        }
      }
    }
  });

  it('leaves the tune room: nothing held is a semitone away from it for longer than an eighth', () => {
    for (const section of track.sections) {
      const held = [...play(section, 'pad'), ...play(section, 'glow')];
      for (const voice of ['near', 'cave', 'throat', 'roof']) {
        for (const a of heard(section, voice)) {
          for (const b of held) {
            const together = Math.min(a.step + a.dur, b.step + b.dur) - Math.max(a.step, b.step);
            if (together > 2) expect([1, OCTAVE + 1], `${section.name}: ${voice} at ${a.step}, ${a.note} against ${b.note}`).not.toContain(Math.abs(a.note - b.note));
          }
        }
      }
    }
  });

  it('closes the water drops up into one rhythm when the echo is four beats behind, and not before', () => {
    const rhythm = (section: SectionSpec, bar: number): string => {
      const steps = ['drip', 'farDrip'].flatMap((inst) => heard(section, inst)).filter((n) => Math.floor(n.step / BAR) === bar).map((n) => n.step % BAR);
      return [...new Set(steps)].sort((a, b) => a - b).join(' ');
    };
    for (const section of [drop, last]) for (let bar = 1; bar < section.bars; bar++) expect(rhythm(section, bar), `${section.name}, bar ${bar + 1}`).toBe('0 3 6 10 13');
    for (const section of [first, second, bridge]) for (let bar = 0; bar < section.bars; bar++) expect(rhythm(section, bar), `${section.name}, bar ${bar + 1}`).not.toBe('0 3 6 10 13');
  });
});
