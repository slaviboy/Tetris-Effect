import { degreeToMidi, voiceChord, type Chord, type ScaleName } from '../sequencer/theory';

/** A gameplay moment the music can answer with notes of its own (play-along). */
export type TouchKind = 'move' | 'rotate' | 'softDrop' | 'hardDrop' | 'lock' | 'hold' | 'clear' | 'spin' | 'levelUp';

export interface TouchOptions {
  /** Where the piece is across the well: 0 (left wall) .. 1 (right wall). Sets how high the note is. */
  readonly column?: number;
  /** -1 or 1: the way the piece moved or turned. */
  readonly direction?: number;
  /** 0..1: how big the moment is (drop distance, clear size). */
  readonly strength?: number;
  readonly lines?: number;
  readonly combo?: number;
  /** Overall level of the play-along notes, 0..1 (the player's setting). */
  readonly level?: number;
}

export interface TouchNote {
  readonly note: number;
  /** Sixteenths after the phrase's grid line. */
  readonly at: number;
  /** Length in sixteenths. */
  readonly steps: number;
  readonly vel: number;
}

export interface TouchPhrase {
  /** The grid the phrase starts on: thirty-seconds for the player's own moves, sixteenths for answers. */
  readonly grid: 'fine' | 'groove';
  /** Least distance to the previous phrase of the same kind, in sixteenths (0 = none). */
  readonly gap: number;
  readonly notes: readonly TouchNote[];
}

/** Two octaves of the chord, low to high, capped by its root two octaves up: the play-along ladder. */
export function chordLadder(key: string, scale: ScaleName, chord: Chord): number[] {
  const tones = [...voiceChord(key, scale, chord, 4, 'close'), ...voiceChord(key, scale, chord, 5, 'close')].sort((a, b) => a - b);
  return [...tones, degreeToMidi(key, scale, chord.degree, 6)];
}

/**
 * The notes a gameplay moment plays over `chord`: every one belongs to the harmony, so whatever
 * the player does is in tune. Moving right climbs the chord and moving left descends; a turn
 * flicks to the next chord tone; a drop lands on the root, heavier the further it fell; a clear runs
 * up the chord, longer for more lines and starting higher with each combo step, and a QUAD rings
 * the whole chord at the top.
 */
export function touchPhrase(kind: TouchKind, key: string, scale: ScaleName, chord: Chord, o: TouchOptions = {}): TouchPhrase {
  const ladder = chordLadder(key, scale, chord);
  const rung = Math.round(Math.max(0, Math.min(1, o.column ?? 0.5)) * (ladder.length - 2));
  const pick = (i: number): number => ladder[Math.max(0, Math.min(ladder.length - 1, i))] as number;
  const strength = Math.max(0, Math.min(1, o.strength ?? 0.5));
  const root = (octave: number, offset = 0): number => degreeToMidi(key, scale, chord.degree + offset, octave);
  switch (kind) {
    case 'move':
      return { grid: 'fine', gap: 0.45, notes: [{ note: pick(rung), at: 0, steps: 1, vel: 0.26 }] };
    case 'rotate': {
      const dir = (o.direction ?? 1) >= 0 ? 1 : -1;
      return {
        grid: 'fine',
        gap: 0.45,
        notes: [
          { note: pick(rung), at: 0, steps: 1, vel: 0.24 },
          { note: pick(rung + dir), at: 0.5, steps: 1.5, vel: 0.3 },
        ],
      };
    }
    case 'softDrop':
      return { grid: 'groove', gap: 1.9, notes: [{ note: root(3), at: 0, steps: 1, vel: 0.16 }] };
    case 'lock':
      return { grid: 'fine', gap: 0, notes: [{ note: pick(1), at: 0, steps: 2, vel: 0.2 }] };
    case 'hardDrop':
      return {
        grid: 'fine',
        gap: 0,
        notes: [
          { note: root(3), at: 0, steps: 3, vel: 0.34 + strength * 0.36 },
          { note: root(3, 4), at: 0, steps: 3, vel: 0.2 + strength * 0.25 },
          { note: pick(rung), at: 0.5, steps: 2, vel: 0.22 + strength * 0.2 },
        ],
      };
    case 'hold':
      return {
        grid: 'fine',
        gap: 0,
        notes: [
          { note: pick(rung + 2), at: 0, steps: 1, vel: 0.26 },
          { note: pick(rung), at: 1, steps: 2, vel: 0.24 },
        ],
      };
    case 'spin':
      return { grid: 'groove', gap: 0, notes: [0, 1, 2, 3, 2].map((d, i) => ({ note: pick(1 + d), at: i * 0.5, steps: 1.5, vel: 0.3 + i * 0.03 })) };
    case 'levelUp':
      return { grid: 'groove', gap: 0, notes: Array.from({ length: 8 }, (_, i) => ({ note: root(5, i), at: i, steps: 2, vel: 0.34 + i * 0.03 })) };
    case 'clear': {
      const lines = Math.max(1, Math.min(4, Math.round(o.lines ?? 1)));
      const combo = Math.max(0, o.combo ?? 0);
      const count = 2 + lines * 2;
      const from = Math.min(3, combo);
      const pace = lines >= 3 ? 0.5 : 1;
      const notes: TouchNote[] = Array.from({ length: count }, (_, i) => ({ note: pick(from + i), at: i * pace, steps: 2, vel: 0.3 + strength * 0.25 + (i / count) * 0.2 }));
      if (lines >= 4) {
        const top = count * pace;
        for (const n of voiceChord(key, scale, chord, 5, 'open')) notes.push({ note: n, at: top, steps: 8, vel: 0.5 + strength * 0.25 });
        notes.push({ note: root(6), at: top, steps: 8, vel: 0.45 });
      }
      return { grid: 'groove', gap: 0, notes };
    }
  }
}
