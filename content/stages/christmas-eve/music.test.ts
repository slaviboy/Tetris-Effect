import { describe, expect, test } from 'vitest';
import { JINGLE, STILLE, TIDINGS, later, line, own, plainHunt, slower, sung, turnedBy, until, type NoteEvent } from './carols';
import comfort, { APART } from './music/comfort-and-joy';
import sleigh, { BELLS, TEAM } from './music/main';
import silent from './music/silent-night';

const stepsIn = (bar: string): number => bar.split(/\s+/).reduce((n, t) => n + Number(t.split(':')[1]), 0);
/** The notes of some bars: when each begins, and its degree counted through the octaves. */
const notesOf = (bars: readonly string[]): { step: number; degree: number }[] => {
  let step = 0;
  return bars.flatMap((bar) =>
    bar.split(/\s+/).flatMap((t) => {
      const [name = '-', long = '0'] = t.split(':');
      const at = step;
      step += Number(long);
      return name === '-' ? [] : [{ step: at, degree: Number(name.replace(/[',]/g, '')) + 7 * ((name.match(/'/g) ?? []).length - (name.match(/,/g) ?? []).length) }];
    }),
  );
};
const context = (bars: number, beatsPerBar = 2): never => ({ inst: 'x', bars, beatsPerBar, key: 'F', scale: 'major', chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'I' })), rand: () => 0.5 }) as never;
/** What an instrument plays in a section of a track. */
const plays = (track: typeof sleigh, section: string, inst: string): readonly NoteEvent[] => {
  const s = track.sections.find((x) => x.name === section)!;
  const part = s.parts[inst];
  if (!part) return [];
  return (Array.isArray(part) ? part : [part]).flatMap((p) => p(context(s.bars, track.beatsPerBar)));
};

describe('the tunes', () => {
  test('every bar of them is as long as a bar', () => {
    for (const bar of [...JINGLE.verse, ...JINGLE.chorus]) expect(stepsIn(bar), bar).toBe(8);
    for (const bar of TIDINGS) expect(stepsIn(bar), bar).toBe(16);
    for (const bar of [...STILLE.high, ...STILLE.low]) expect(stepsIn(bar), bar).toBe(12);
    expect([JINGLE.verse.length, JINGLE.chorus.length, TIDINGS.length, STILLE.high.length, STILLE.low.length]).toEqual([16, 16, 20, 24, 24]);
  });

  test('the two voices of Silent Night never stand on neighbouring notes', () => {
    const [high, low] = [notesOf(STILLE.high), notesOf(STILLE.low)];
    for (const n of high) {
      const under = low.filter((m) => m.step <= n.step).pop()!;
      expect(under.degree, `at step ${n.step}`).toBeLessThanOrEqual(n.degree);
      expect((n.degree - under.degree) % 7, `at step ${n.step}`).not.toBe(1);
    }
  });

  test('a phrase can be made slower, turned round, begun later and broken off', () => {
    expect(slower('1:4 -:2', 2)).toBe('1:8 -:4');
    expect(turnedBy([1, 2, 3, 4, 5], -2)).toEqual([4, 5, 1, 2, 3]);
    const part = sung(['1:8', '2:8'], { octave: 4 });
    expect(later(2, part)(context(4)).map((e) => e.step)).toEqual([16, 24]);
    expect(until(1, part)(context(4)).map((e) => e.step)).toEqual([0]);
  });
});

describe('the bells of the team', () => {
  test('the chorus needs five notes, and the five bells have all of it between them', () => {
    const all = notesOf(JINGLE.chorus);
    expect([...new Set(all.map((n) => n.degree))].sort()).toEqual([1, 2, 3, 4, 5]);
    const shared = Object.values(BELLS).flatMap((n) => notesOf([own(line(JINGLE.chorus), n).replace(/ \| /g, ' ')]));
    expect(shared.sort((a, b) => a.step - b.step)).toEqual(all);
    expect(new Set(Object.values(BELLS)).size).toBe(5);
  });

  test('no bell ever rings another note than its own', () => {
    for (const [bell, note] of Object.entries(BELLS)) {
      const notes = sleigh.sections.flatMap((s) => plays(sleigh, s.name, bell).map((e) => e.note));
      expect(notes.length).toBeGreaterThan(20);
      expect(new Set(notes).size, bell).toBe(1);
      expect(notes[0], bell).toBe(77 + [0, 2, 4, 5, 7][note - 1]!);
    }
  });

  test('from far away only the leader is heard, and the key note comes last', () => {
    const heard = (section: string): string[] => Object.keys(BELLS).filter((b) => plays(sleigh, section, b).length > 0);
    expect(heard('a bell in the snow')).toEqual(['leader']);
    expect(heard('dashing through the snow')).toEqual(['leader']);
    expect(heard('bells on bobtail ring')).toHaveLength(3);
    expect(heard('four of them').sort()).toEqual([...TEAM].sort());
    expect(heard('up the hill')).not.toContain('sleigh');
    expect(heard('all five')).toHaveLength(5);
    // The four can play everything of the chorus but five notes, and the last one is among them.
    const missing = notesOf(JINGLE.chorus).filter((n) => n.degree === BELLS.sleigh);
    expect(missing).toHaveLength(3);
    expect(missing[2]!.step).toBe(15 * 8);
  });

  test('ringing the changes no row comes twice until they are back in rounds', () => {
    const rows = plainHunt(11);
    expect(rows[0]).toEqual([5, 4, 3, 2, 1]);
    expect(rows[10]).toEqual(rows[0]);
    expect(new Set(rows.slice(0, 10).map(String)).size).toBe(10);
    for (const [i, row] of rows.entries()) {
      expect([...row].sort()).toEqual([1, 2, 3, 4, 5]);
      // A heavy bell cannot be hurried: it moves by one place at most.
      if (i > 0) for (const bell of row) expect(Math.abs(row.indexOf(bell) - rows[i - 1]!.indexOf(bell))).toBeLessThanOrEqual(1);
    }
  });
});

describe('the answer from the mountain', () => {
  const tune = notesOf(TIDINGS);
  const at = (step: number): number => tune.filter((n) => n.step <= step).pop()!.degree;
  const LONG = TIDINGS.length * 16;

  test('the tune goes with itself two bars later', () => {
    // On the strong beats of a whole verse, sung as a canon that never ends.
    const strong = Array.from({ length: LONG / 8 }, (_, i) => i * 8);
    const apart = strong.map((s) => Math.abs(at(s) - at((s - APART * 16 + LONG) % LONG)) % 7);
    const harsh = apart.filter((d) => d === 1 || d === 6).length;
    expect(harsh / apart.length).toBeLessThan(0.13);
    // One bar apart it would not do.
    const wrong = strong.filter((s) => [1, 6].includes(Math.abs(at(s) - at((s - 16 + LONG) % LONG)) % 7)).length;
    expect(wrong).toBeGreaterThan(harsh);
  });

  test('it takes as long as sound needs to a wall of rock and back', () => {
    const seconds = (APART * comfort.beatsPerBar * 60) / comfort.bpm;
    expect((seconds * 322) / 2).toBeGreaterThan(560);
    expect((seconds * 322) / 2).toBeLessThan(620);
  });

  test('a verse that begins anew finds the answer still at the end of the last one', () => {
    const [first, second] = [plays(comfort, 'one voice', 'echo'), plays(comfort, 'the mountain answers', 'answer')];
    // The first echo of the new verse is what the old one ended with.
    expect(second[0]!.step).toBe(0);
    expect(second.filter((e) => e.step >= APART * 16 && e.step < APART * 16 + 64).map((e) => e.note)).toEqual(first.filter((e) => e.step < APART * 16 + 64).map((e) => e.note));
  });
});

test('each track rises to its loudest part and comes to rest again', () => {
  for (const track of [sleigh, comfort, silent]) {
    const loud = track.sections.map((s) => s.intensity);
    const peak = loud.indexOf(Math.max(...loud));
    expect(track.sections[peak]!.kind, track.id).toBe('drop');
    expect(peak, track.id).toBeGreaterThan(loud.length / 2);
    expect(loud[loud.length - 1], track.id).toBeLessThan(0.3);
    expect(track.sections.some((s) => s.kind === 'break'), track.id).toBe(true);
    const seconds = (track.sections.slice(track.loopFrom).reduce((n, s) => n + s.bars, 0) * track.beatsPerBar * 60) / track.bpm;
    expect(seconds, track.id).toBeGreaterThan(150);
    expect(seconds, track.id).toBeLessThan(260);
  }
});
