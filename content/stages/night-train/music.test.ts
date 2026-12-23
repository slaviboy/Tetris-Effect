import type { PartGenerator, SectionSpec } from '@prismfall/sdk';
import { describe, expect, it } from 'vitest';
import track, { AXLES, BELL, DESCENT, KNOCK, REACH, SLOW, WHOLE, WIRES } from './music/main';

type Context = Parameters<PartGenerator>[0];
type Chord = Context['chords'][number];
interface Note {
  readonly step: number;
  readonly note: number;
  readonly dur: number;
  readonly vel: number;
}

const BAR = track.beatsPerBar * 4;
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
const CHORD: Readonly<Record<string, readonly number[]>> = { '': [0, 2, 4], '7': [0, 2, 4, 6], sus2: [0, 1, 4], sus4: [0, 3, 4], add9: [0, 2, 4, 8] };

/** A chord as the sequencer reads it, for the kinds this piece uses. */
function chordOf(symbol: string): Chord {
  const [, roman = '', kind = ''] = /^([ivIV]+)(.*)$/.exec(symbol) ?? [];
  const degree = ROMAN.indexOf(roman.toLowerCase()) + 1;
  const steps = CHORD[kind];
  if (!degree || !steps) throw new Error(`${symbol}: not a chord of this piece`);
  return { degree, tones: steps.map((s) => degree + s), symbol };
}

const generatorsOf = (section: SectionSpec, inst: string): PartGenerator[] => [section.parts[inst] ?? []].flat() as PartGenerator[];
/** What one generator plays in a section; for `times` as long, to hear whether it comes round. */
function perform(section: SectionSpec, inst: string, generator: PartGenerator, times = 1): Note[] {
  const bars = section.bars * times;
  const chords = Array.from({ length: bars }, (_, bar) => chordOf(section.chords[(bar % section.bars) % section.chords.length] as string));
  const ctx: Context = { inst, bars, beatsPerBar: track.beatsPerBar, key: track.key, scale: track.scale, chords, rand: () => 0.5 };
  return generator(ctx);
}
/** Everything a part plays in a section, in order. */
const play = (section: SectionSpec, inst: string): Note[] =>
  generatorsOf(section, inst)
    .flatMap((generator) => perform(section, inst, generator))
    .sort((a, b) => a.step - b.step || a.note - b.note);

const lengthOf = (phrase: string): number => phrase.split(/[\s|]+/).reduce((sum, token) => sum + Number(token.split(':')[1]), 0);
/** The sixteenths of the bar a part falls on, from one bar to another. */
const places = (notes: readonly Note[], from: number, to: number): number[] => [...new Set(notes.filter((n) => n.step >= from * BAR && n.step < to * BAR).map((n) => n.step % BAR))].sort((a, b) => a - b);
const pair = (at: number): number[] => [at % BAR, (at + 1) % BAR].sort((a, b) => a - b);

const named = (name: string): SectionSpec => track.sections.find((s) => s.name === name) as SectionSpec;
const fields = named('dark fields');
const villages = named('villages');
const lake = named('the frozen lake');
const pass = named('the pass');
const summit = named('the summit');
const tunnel = named('the tunnel');
const coast = named('the coast at dawn');
const sea = named('the sea');
const home = named('the next night');

/** Four bars, a phrase of the tune: as many beats as the bar has sixteenths. */
const PHRASE = SLOW * BAR;
/** The tune wherever it is: on the lake it is on the two bells. */
const sing = (section: SectionSpec): Note[] =>
  (section === lake ? [...play(lake, 'bellComing'), ...play(lake, 'bellGoing')] : play(section, 'voice')).sort((a, b) => a.step - b.step);
/** Where its phrases begin: at the heavy one of the first two notes. */
const heads = (section: SectionSpec, knock: number): number[] => {
  const heavy = (SLOW * (knock + 1)) % PHRASE;
  return sing(section).flatMap((n) => (n.step % PHRASE === heavy ? [n.step] : []));
};
const at = (notes: readonly Note[], step: number): Note | undefined => notes.find((n) => n.step === step);

describe('Sleeper to the Coast', () => {
  it('is the piece the world was written against', () => {
    expect(track).toMatchObject({ id: 'night-train-main', title: 'Sleeper to the Coast', bpm: 152, beatsPerBar: 4, key: 'G', scale: 'mixolydian' });
  });

  it('plays every instrument it declares and no other', () => {
    const played = new Set(track.sections.flatMap((s) => Object.keys(s.parts)));
    expect([...played].sort()).toEqual(Object.keys(track.instruments).sort());
    expect(Object.keys(track.instruments)).toContain(track.stinger);
  });

  it('has phrases of four bars, and every part comes round at the end of its section', () => {
    for (const reach of REACH) expect(lengthOf(`${BELL} ${reach}`), reach).toBe(PHRASE);
    for (const line of [WHOLE, DESCENT]) expect(lengthOf(line)).toBe(coast.bars * BAR);
    for (const section of track.sections) {
      expect(section.bars % section.chords.length, `${section.name}: chords`).toBe(0);
      const steps = section.bars * BAR;
      for (const inst of Object.keys(section.parts)) {
        // The wires hang between their poles, not between the bars, so only their rhythm has to come round.
        const heard = (n: Note, later = 0): string => (inst === 'wires' ? `${n.step + later}` : `${n.step + later}:${n.note}`);
        for (const generator of generatorsOf(section, inst)) {
          const once = perform(section, inst, generator);
          expect(once.length, `${section.name}/${inst}`).toBeGreaterThan(0);
          for (const n of once) expect(n.step >= 0 && n.step < steps && n.note >= 12 && n.note <= 110, `${section.name}/${inst} at ${n.step}`).toBe(true);
          // Played for twice as many bars, a part that fits its section starts again where the section ends. (A crossing goes by only once.)
          const twice = perform(section, inst, generator, 2);
          if (twice.every((n) => n.step < steps)) continue;
          const again = new Set(twice.map((n) => heard(n)));
          for (const n of once) expect(again.has(heard(n, steps)), `${section.name}/${inst} at ${n.step}`).toBe(true);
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

  it('climbs to the summit, is swallowed by the tunnel and comes out at the coast', () => {
    expect(track.sections.map((s) => s.kind)).toEqual(['intro', 'verse', 'verse', 'bridge', 'build', 'build', 'break', 'drop', 'drop', 'outro']);
    expect(track.sections.reduce((a, b) => (b.intensity > a.intensity ? b : a))).toBe(sea);
    expect(tunnel.intensity).toBeLessThan(0.25);
    for (const section of track.sections) if (section.kind !== 'drop') expect(section.intensity).toBeLessThan(coast.intensity);
    // Only the knock and the hum in there, the light at its end, and in the very last beat the first note of the tune.
    expect(Object.keys(tunnel.parts).sort()).toEqual(['back', 'front', 'hum', 'riser', 'voice', 'wall']);
    expect(play(tunnel, 'voice').map((n) => n.step)).toEqual([tunnel.bars * BAR - 4]);
  });

  it('has a tune within a twelfth that rests twice in every phrase, while the brushes run', () => {
    const tune = track.sections.flatMap((s) => play(s, 'voice'));
    const notes = tune.map((n) => n.note);
    expect(Math.max(...notes) - Math.min(...notes)).toBeLessThanOrEqual(19);
    for (const section of [fields, villages, coast, sea]) {
      const sung = play(section, 'voice');
      expect(Math.min(...sung.map((n) => n.dur)), section.name).toBeGreaterThan(3);
      expect(sung.filter((n, i) => (sung[i + 1]?.step ?? section.bars * BAR) - (n.step + n.dur) >= 4).length, section.name).toBeGreaterThanOrEqual(4);
      expect(places(play(section, 'brush'), 0, section.bars).length).toBeGreaterThan(12);
    }
    // The backbeat falls once in a bar of four, on the third beat.
    for (const section of [villages, coast, sea]) expect(places(play(section, 'slap').filter((n) => n.dur && n.vel > 0.25), 0, 7)).toContain(2 * 4);
  });

  it('sings the knock of the wheels four times slower, wherever the points have thrown them', () => {
    // Light, heavy, and the same again as far behind as the back wheels are.
    for (const [section, knock] of [[fields, KNOCK.fields], [villages, KNOCK.villages], [lake, KNOCK.lake], [coast, KNOCK.coast], [sea, KNOCK.coast]] as const) {
      const sung = sing(section);
      const found = heads(section, knock);
      expect(found.length, section.name).toBe(section === coast || section === sea ? 4 : 2);
      for (const head of found) {
        // The light note before a first beat is still in the section before.
        if (head > 0) expect(at(sung, head - SLOW)?.dur, `${section.name} at ${head}`).toBeLessThanOrEqual(SLOW);
        expect(at(sung, head)?.dur, `${section.name} at ${head}`).toBeGreaterThan(3 * SLOW);
        expect(at(sung, head + SLOW * (AXLES - 1))?.dur, `${section.name} at ${head}`).toBeLessThanOrEqual(SLOW);
        expect(at(sung, head + SLOW * AXLES)?.dur, `${section.name} at ${head}`).toBeGreaterThan(3 * SLOW);
      }
    }
    // In the pass both walk through the bars: a heavy knock every six sixteenths, a heavy note every six beats.
    expect(play(pass, 'voice').filter((n) => n.dur > 3 * SLOW).map((n) => n.step)).toEqual(Array.from({ length: 8 }, (_, i) => i * SLOW * AXLES));
    // The light note before each of these first beats.
    for (const before of [lake, tunnel, coast, sea]) expect(play(before, 'voice').at(-1), before.name).toMatchObject({ step: before.bars * BAR - SLOW, note: 72 });
  });

  it('begins every phrase with the two notes of the crossing bell and reaches further each time', () => {
    const bell = [play(fields, 'bellComing')[0]?.note ?? 0, play(fields, 'bellGoing')[0]?.note ?? 0].map((n) => n % 12);
    const reaches = (section: SectionSpec, knock: number): number[] =>
      heads(section, knock).map((head) => {
        const sung = sing(section);
        const heavy = at(sung, head) as Note;
        expect([72 % 12, heavy.note % 12], `${section.name} at ${head}`).toEqual(bell);
        if (head > 0) expect(at(sung, head - SLOW)?.note, `${section.name} at ${head}`).toBe(heavy.note + 1);
        return (at(sung, head + SLOW * (AXLES - 1)) as Note).note - heavy.note;
      });
    // A fourth, a sixth, a seventh; all four only at the coast.
    expect(reaches(fields, KNOCK.fields)).toEqual([5, 5]);
    expect(reaches(villages, KNOCK.villages)).toEqual([5, 8]);
    expect(reaches(lake, KNOCK.lake)).toEqual([10, 10]);
    for (const section of [coast, sea]) expect(reaches(section, KNOCK.coast)).toEqual([5, 8, 10, 13]);
    // The last answer is the first two notes an octave higher. At the summit they hung there the wrong way up.
    const last = 3 * PHRASE + SLOW * AXLES;
    expect([at(sing(coast), last - SLOW)?.note, at(sing(coast), last)?.note]).toEqual([84, 83]);
    expect(play(summit, 'voice').map((n) => n.note)).toEqual([84, 83, 84, 83, 84, 83, 84]);
  });

  it('lets each two notes go by on the lake as the crossing did, from left to right', () => {
    const left = play(lake, 'bellComing').map((n) => ({ step: n.step, side: 'left' }));
    const right = play(lake, 'bellGoing').map((n) => ({ step: n.step, side: 'right' }));
    const both = [...left, ...right].sort((a, b) => a.step - b.step);
    expect(both.length).toBe(12);
    expect(both.map((n) => n.side)).toEqual(both.map((_, i) => (i % 2 ? 'right' : 'left')));
  });

  it('falls into another chord each time, and never rubs a semitone against the strings', () => {
    const under = (section: SectionSpec): (string | undefined)[] => heads(section, KNOCK.coast).map((head) => section.chords[head / BAR]);
    expect(under(coast)).toEqual(['I', 'vi7', 'I', 'vi7']);
    expect(under(sea)).toEqual(['vi7', 'I', 'vi7', 'I']);
    for (const section of [fields, villages, pass, summit, coast, sea, home]) {
      const strings = play(section, 'strings');
      for (const n of [...play(section, 'voice'), ...play(section, 'horn')]) {
        for (const s of strings) {
          if (Math.min(n.step + n.dur, s.step + s.dur) - Math.max(n.step, s.step) < 0.5) continue;
          expect([1, 13], `${section.name} at ${n.step}: ${n.note} over ${s.note}`).not.toContain(Math.abs(n.note - s.note));
        }
      }
    }
  });

  it('knocks in pairs, light and heavy, and every set of points throws them a beat on', () => {
    const { front, back } = track.instruments;
    expect(front?.pan ?? 0).toBeLessThan(0);
    expect(back?.pan ?? 0).toBeGreaterThan(0);
    for (const [section, at] of [[fields, KNOCK.fields], [villages, KNOCK.villages], [lake, KNOCK.lake], [tunnel, KNOCK.tunnel], [coast, KNOCK.coast], [sea, KNOCK.coast], [home, KNOCK.coast]] as const) {
      const bars = section.bars - 1;
      expect(places(play(section, 'front'), 0, bars), section.name).toEqual(pair(at));
      expect(places(play(section, 'back'), 0, bars), section.name).toEqual(pair(at + AXLES));
      const light = play(section, 'front').filter((n) => n.step % BAR === at);
      const heavy = play(section, 'front').filter((n) => n.step % BAR === (at + 1) % BAR && n.step > 0);
      expect(Math.max(...light.slice(0, 5).map((n) => n.vel)), section.name).toBeLessThan(Math.min(...heavy.slice(0, 5).map((n) => n.vel)));
    }
    expect([KNOCK.villages - KNOCK.fields, KNOCK.lake - KNOCK.villages, KNOCK.coast - KNOCK.tunnel, (KNOCK.fields - KNOCK.coast + BAR) % BAR]).toEqual([4, 4, 4, 4]);
  });

  it('comes to rest on the downbeat only at the coast, after walking right through the bar in the pass', () => {
    const knock = (section: SectionSpec): Note[] => [...play(section, 'front'), ...play(section, 'back')];
    for (const section of [fields, villages, lake, tunnel]) expect(places(knock(section), 0, section.bars - 1), section.name).not.toContain(0);
    for (const section of [coast, sea]) for (let bar = 0; bar < section.bars; bar++) expect(places(knock(section), bar, bar + 1)).toContain(0);
    const heavy = knock(pass).filter((n) => n.step % AXLES === 0);
    expect(heavy.length).toBe((pass.bars * BAR) / AXLES);
    expect(places(heavy, 0, pass.bars)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
  });

  it('lets a level crossing go by: louder, then a semitone lower on the other side, and away', () => {
    const { bellComing, bellGoing } = track.instruments;
    expect(bellComing?.pan ?? 0).toBeLessThan(-0.5);
    expect(bellGoing?.pan ?? 0).toBeGreaterThan(0.5);
    expect({ ...bellComing, pan: 0 }).toEqual({ ...bellGoing, pan: 0 });
    for (const section of [fields, villages, home]) {
      const coming = play(section, 'bellComing');
      const going = play(section, 'bellGoing');
      expect(new Set(coming.map((n) => n.note)).size, section.name).toBe(1);
      expect(new Set(going.map((n) => (coming[0] as Note).note - n.note)), section.name).toEqual(new Set([1]));
      const bell = [...coming, ...going];
      bell.slice(1).forEach((n, i) => expect(n.step - (bell[i] as Note).step).toBe(3));
      const rises = coming.map((n) => n.vel);
      const falls = going.map((n) => n.vel);
      expect(rises).toEqual([...rises].sort((a, b) => a - b));
      expect(falls).toEqual([...falls].sort((a, b) => b - a));
      // It passes on a bar line, where the held fourth of the chord becomes its third.
      const passes = (going[0] as Note).step / BAR;
      expect(section.chords[passes - 1]).toMatch(/sus4$/);
      expect(section.chords[passes]).not.toMatch(/sus4$/);
    }
  });

  it('hangs the wires on the notes of each chord, a span of six notes over the bar of eight', () => {
    for (const [symbol, notes] of Object.entries(WIRES)) {
      const tones = chordOf(symbol).tones.map((t) => ((t - 1) % 7) + 1);
      for (const degree of notes) expect(tones, `${symbol}: ${degree}`).toContain(Number(degree.replace(/\D/g, '')));
    }
    for (const section of track.sections) {
      if (section.parts.wires && section !== track.sections[0]) for (const symbol of section.chords) expect(Object.keys(WIRES), section.name).toContain(symbol);
    }
    // Two bars of one chord, sixteen notes of the wires.
    const heights = play(coast, 'wires').filter((n) => n.step >= BAR && n.step < 3 * BAR).map((n) => n.note);
    expect(heights.length).toBe(16);
    expect(heights.slice(6)).toEqual(heights.slice(0, -6));
  });

  it('is met at the sea by a horn that comes down the scale while the tune reaches up', () => {
    const landings = play(sea, 'horn').filter((n) => n.dur > 14).map((n) => n.note);
    const down = landings.slice(0, 5);
    expect(down).toEqual([...down].sort((a, b) => b - a));
    expect(new Set(down).size).toBe(5);
    expect(play(coast, 'horn')).toEqual([]);
  });
});
