import type { PartGenerator } from '@prismfall/sdk';

/** What the tracks of Morning on Mars share: parts written in the names of their notes, for harmony that leaves the scale. */

export type NoteEvent = ReturnType<PartGenerator>[number];

const TONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "Db3" as a number, 60 being C4. */
export function pitchOf(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`no note is called "${name}"`);
  return (Number(m[3]) + 1) * 12 + TONES[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/**
 * A part in the names of its notes: "G2:12 D3:8 | Db3:20", `-` a rest, `C3+E3+G3:20` a chord. It repeats to
 * fill the section. `up`: half tones it is moved.
 */
export function named(text: string, o: { readonly vel?: number; readonly gate?: number; readonly up?: number; readonly ramp?: readonly [number, number] } = {}): PartGenerator {
  const tokens = text.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map((t) => {
    const [what, long] = t.split(':') as [string, string];
    return { notes: what === '-' ? [] : what.split('+').map((n) => pitchOf(n) + (o.up ?? 0)), long: Number(long) };
  });
  const whole = tokens.reduce((s, t) => s + t.long, 0);
  if (!(whole > 0)) throw new Error('a part needs notes');
  return (ctx) => {
    const total = ctx.bars * ctx.beatsPerBar * 4;
    const out: NoteEvent[] = [];
    let step = 0;
    for (let k = 0; step < total; k++) {
      const t = tokens[k % tokens.length]!;
      const swell = o.ramp ? o.ramp[0] + (o.ramp[1] - o.ramp[0]) * Math.min(1, step / total) : 1;
      for (const note of t.notes) out.push({ inst: ctx.inst, step, note, dur: t.long * (o.gate ?? 0.95), vel: (o.vel ?? 0.5) * swell * (0.95 + 0.1 * ctx.rand()) });
      step += t.long;
    }
    return out;
  };
}

/** The same rhythm on one drum or one note, bar for bar: where each stroke falls (in sixteenths, thirds of a beat too) and how hard. `notes`: the note of each bar, in turn. */
export function ticking(strokes: readonly (readonly [step: number, hard: number])[], bar: number, o: { readonly vel: number; readonly notes?: readonly string[]; readonly long?: number; readonly ramp?: readonly [number, number] }): PartGenerator {
  const notes = (o.notes ?? ['C4']).map(pitchOf);
  return (ctx) => {
    const total = ctx.bars * ctx.beatsPerBar * 4;
    const out: NoteEvent[] = [];
    for (let b = 0; b * bar < total; b++)
      for (const [at, hard] of strokes) {
        const step = b * bar + at;
        if (step >= total) continue;
        const swell = o.ramp ? o.ramp[0] + (o.ramp[1] - o.ramp[0]) * (step / total) : 1;
        out.push({ inst: ctx.inst, step, note: notes[b % notes.length]!, dur: o.long ?? 1, vel: Math.min(1.1, o.vel * hard * swell * (0.94 + 0.12 * ctx.rand())) });
      }
    return out;
  };
}
