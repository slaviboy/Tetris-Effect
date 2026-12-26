import { describe, expect, it } from 'vitest';
import { leapAt, signalNow, sunward } from './air';
import { AT, FIRES_BURN, MIST, SUN_UP, along, hours } from './hours';
import shine from './music/main';
import threads3 from './music/spin-measure-cut';
import nine from './music/three-times-nine';
import { ARCHES, EYE, FIRES, GALLEY, HOUSES, METRE, NIGHT, QUAY, RIGHT, ROUND, TREES, UP, WATER, WINDOWS, aboard, archAt, inWorld, laid, shoreAt, signalPlace, towardsSky } from './place';
import { OAR, PACE, Voyage, WAITS, WAY, oarAt } from './rowing';
import { starsOf } from './sky';
import { ADONIC, SAPPHIC, SHINE, SILENCE, STRANDS, cut, strand, sung, threads, type NoteEvent } from './songs';
import stage from './stage.json';
import stars from './stars.json';
import { ROUGH, SMOOTH, WAVES } from './waves';

const DEG = Math.PI / 180;
/** Degrees to the right and up at which the viewer sees a place (metres). */
const sees = ([x, y, z]: readonly number[]): readonly [side: number, up: number] => [Math.atan2(x!, -z!) / DEG, Math.atan2(y! - UP, Math.hypot(x!, z!)) / DEG];

const context = (track: typeof shine, bars: number): never => ({ inst: 'x', bars, beatsPerBar: track.beatsPerBar ?? 4, key: track.key, scale: track.scale, chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'i' })), rand: () => 0.5 }) as never;
/** What an instrument plays in a section of a track, first to last. */
const plays = (track: typeof shine, section: string, inst: string): readonly NoteEvent[] => {
  const s = track.sections.find((x) => x.name === section)!;
  const part = s.parts[inst];
  if (!part) return [];
  return (Array.isArray(part) ? part : [part]).flatMap((p) => p(context(track, s.bars))).sort((a, b) => a.step - b.step);
};

describe('the two banks', () => {
  it('lie in the world so that the board hangs over the river', () => {
    // The lowest row of the board stands at -9.3, its frame ends at about -10.2.
    expect(WATER).toBeLessThan(-10.2);
    expect(WATER).toBeGreaterThan(-13);
    inWorld(0, UP, 0).forEach((v, i) => expect(v).toBeCloseTo(EYE[i]!, 9));
    expect(inWorld(0, 0, 0)[1]).toBeCloseTo(WATER, 9);
    expect(inWorld(1, 0, 0)[0] - inWorld(0, 0, 0)[0]).toBeCloseTo(METRE, 9);
  });

  it('are turned, not bent', () => {
    for (const l of [RIGHT, HOUSES, ROUND]) {
      const at = laid(l, ...l.pivot);
      expect(at[0]).toBeCloseTo(l.at[0], 9);
      expect(at[1]).toBeCloseTo(l.at[1], 9);
      const [a, b] = [laid(l, 3, 7), laid(l, -4, 31)];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(Math.hypot(7, 24), 9);
    }
  });

  it('have both temples in view on a narrower screen as well', () => {
    const inside = FIRES.filter((o) => o.kind === 'jove' || o.kind === 'vesta').map((o) => sees(o.at));
    expect(inside).toHaveLength(2);
    // The board is nine degrees wide to each side, a picture of 16:9 thirty-four.
    for (const [side, up] of inside) {
      expect(Math.abs(side)).toBeGreaterThan(18);
      expect(Math.abs(side)).toBeLessThan(32);
      expect(up).toBeGreaterThan(2);
      expect(up).toBeLessThan(18);
    }
  });

  it('burn a fire on every post, four metres from one to the next', () => {
    const quay = FIRES.filter((o) => o.kind === 'quay');
    expect(quay.length).toBeGreaterThan(12);
    for (const o of quay) expect(o.at[1]).toBeCloseTo(QUAY.flame + 1.08, 9);
    for (const bank of [-1, 1] as const) {
      const way = quay.filter((o) => o.bank === bank).map((o) => o.along).sort((a, b) => a - b);
      for (let i = 1; i < way.length; i++) expect(way[i]! - way[i - 1]!).toBeGreaterThan(2);
    }
    // Nothing burns in the water, and the windows look out over the quay.
    for (const o of FIRES) expect(o.at[1]).toBeGreaterThan(2);
    for (const w of WINDOWS) expect(w.at[1]).toBeGreaterThan(6);
  });

  it('leave the sky over the board to itself', () => {
    for (const t of TREES) expect(Math.abs(sees(t.at)[0])).toBeGreaterThan(17);
  });
});

describe('the aqueduct and the far shore', () => {
  it('run from left to right behind everything else', () => {
    const [first, last] = [archAt(0), archAt(ARCHES.many)];
    expect(Math.atan2(first[0], -first[1]) / DEG).toBeLessThan(-45);
    expect(Math.atan2(last[0], -last[1]) / DEG).toBeGreaterThan(20);
    for (let i = 0; i <= ARCHES.many; i++) expect(archAt(i)[1]).toBeLessThan(-200);
    // A signal fire stands over every pier.
    for (let k = 1; k < 2 * ARCHES.many; k++) {
      const [a, b] = [signalPlace(k - 1), signalPlace(k)];
      expect(Math.hypot(b[0] - a[0], b[2] - a[2])).toBeCloseTo((ARCHES.piece * ARCHES.size) / 2, 6);
    }
  });

  it('keep apart: the shore begins behind the last pier', () => {
    for (let degrees = -44; degrees <= 44; degrees += 4) {
      const far = shoreAt(degrees);
      const [x, z] = [Math.sin(degrees * DEG) * far, -Math.cos(degrees * DEG) * far];
      // How far behind the line of the arches that is.
      const behind = (x - ARCHES.x) * Math.sin(ARCHES.turn * DEG) + (z - ARCHES.z) * Math.cos(ARCHES.turn * DEG);
      expect(behind).toBeLessThan(-20);
    }
  });
});

describe('the hours', () => {
  it('bring the sun up once, and put the fires out for it', () => {
    let [sun, fires] = [-90, 2];
    for (let d = 0; d <= 1.0001; d += 0.01) {
      const [s, f] = [along(SUN_UP, d), along(FIRES_BURN, d)];
      expect(s).toBeGreaterThanOrEqual(sun);
      expect(f).toBeLessThanOrEqual(fires + 1e-9);
      if (s > 8) expect(f).toBeLessThan(0.55);
      [sun, fires] = [s, f];
      expect(along(MIST, d)).toBeGreaterThanOrEqual(0);
    }
    expect(along(FIRES_BURN, 0)).toBe(1);
    expect(along(FIRES_BURN, 1)).toBe(0);
    expect(sun).toBeGreaterThan(20);
    // It comes from behind the viewer's left shoulder.
    const up = sunward(12);
    expect(up.length()).toBeCloseTo(1, 9);
    expect(up.x).toBeLessThan(-0.5);
    expect(up.z).toBeGreaterThan(0);
  });

  it('change the light without a jump', () => {
    const light = hours();
    let before: number[] | null = null;
    for (let d = 0; d <= 1.0001; d += 0.02) {
      light.set(d);
      const now = Object.values(light.color).flatMap((u) => [u.value.x, u.value.y, u.value.z]);
      expect(now.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
      if (before) now.forEach((v, i) => expect(Math.abs(v - before![i]!)).toBeLessThan(0.45));
      before = now;
    }
    expect(AT[0]).toBe(0);
    expect(AT[AT.length - 1]).toBe(1);
  });
});

describe('fire', () => {
  it('swells and never flashes', () => {
    let before = 0;
    let most = 0;
    for (let t = 0; t < 8; t += 1 / 60) {
      const now = leapAt(t);
      expect(Math.abs(now - before)).toBeLessThan(0.12);
      most = Math.max(most, now);
      before = now;
    }
    expect(most).toBeGreaterThan(0.95);
    expect(before).toBeLessThan(0.02);
    expect(leapAt(-1)).toBe(0);
  });

  it('runs along the aqueduct, and goes out by itself', () => {
    expect(signalNow(0.2, 330)).toBe(0);
    expect(signalNow(1.6, 330)).toBeCloseTo(1, 6);
    expect(signalNow(3, 0)).toBeCloseTo(1, 6);
    expect(signalNow(30, 330)).toBeLessThan(0.001);
  });
});

describe('the galley', () => {
  const run = (v: Voyage, seconds: number, watch?: (v: Voyage, t: number) => void): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      v.step(1 / 60);
      watch?.(v, t);
    }
  };

  it('lies for a while before she leaves, unless it is an order', () => {
    const v = new Voyage();
    expect(v.leave()).toBe(false);
    run(v, WAITS.lying + 0.1);
    expect(v.leave()).toBe(true);
    expect(new Voyage().leave(true)).toBe(true);
  });

  it('rows away, stays away, and comes back to the very place she left', () => {
    const v = new Voyage();
    v.leave(true);
    const been = new Set<string>();
    let [way, speed] = [v.way, 0];
    run(v, 190, () => {
      been.add(v.now);
      expect(v.speed).toBeLessThanOrEqual(PACE.most + 1e-9);
      // She is never seen to jump: only out of sight, from the far end of her way to its beginning.
      if (v.now !== 'away' && way < WAY.gone - 1) expect(Math.abs(v.way - way)).toBeLessThan(0.08);
      if (v.now === 'leaving' || v.now === 'lying') expect(Math.abs(v.speed - speed)).toBeLessThan(0.02);
      [way, speed] = [v.way, v.speed];
    });
    expect([...been]).toEqual(['leaving', 'away', 'coming', 'lying']);
    expect(Math.abs(v.way - WAY.rests)).toBeLessThan(0.12);
    expect(v.speed).toBeLessThan(0.01);
    expect(v.rowed).toBeLessThan(0.02);
  });

  it('is out of sight where she turns', () => {
    const middle = (way: number): number => sees(aboard(0, 0, 0, way))[0];
    // Behind the temple's bank on the right, behind the houses on the left.
    expect(middle(WAY.gone)).toBeGreaterThan(18);
    expect(middle(WAY.from)).toBeLessThan(-22);
    expect(aboard(0, 0, 0)[0]).toBeCloseTo(GALLEY.rest[0], 9);
    expect(aboard(0, 0, 0)[2]).toBeCloseTo(GALLEY.rest[1], 9);
  });

  it('greets with all oars up, and only while she lies still', () => {
    const v = new Voyage();
    expect(v.greet()).toBe(true);
    let most = 0;
    let before = 0;
    run(v, 9, () => {
      expect(Math.abs(v.raised - before)).toBeLessThan(0.06);
      most = Math.max(most, v.raised);
      before = v.raised;
    });
    expect(most).toBeGreaterThan(0.97);
    expect(v.raised).toBeLessThan(0.02);
    v.leave(true);
    run(v, 6);
    expect(v.greet()).toBe(false);
  });

  it('pulls her oars through the water and brings them back over it', () => {
    const over = 1.4;
    const tip = (stroke: number): number => over - OAR * Math.sin(oarAt(stroke, 1, 0, over).dipped);
    for (const p of [0.08, 0.2, 0.36]) {
      expect(tip(p)).toBeLessThan(-0.15);
      expect(oarAt(p, 1, 0, over).upright).toBeGreaterThan(0.95);
    }
    for (const p of [0.55, 0.7, 0.88]) {
      expect(tip(p)).toBeGreaterThan(0.2);
      expect(oarAt(p, 1, 0, over).upright).toBeLessThan(0.1);
    }
    // Swung from the bow to the stern in the water, back in the air.
    expect(oarAt(0.02, 1, 0, over).swung).toBeLessThan(-0.4);
    expect(oarAt(0.42, 1, 0, over).swung).toBeGreaterThan(0.4);
    // Nothing jumps, not where a stroke begins anew either.
    for (let p = 0; p < 1; p += 0.01) {
      const [a, b] = [oarAt(p, 1, 0, over), oarAt(p + 0.01, 1, 0, over)];
      expect(Math.abs(a.swung - b.swung)).toBeLessThan(0.06);
      expect(Math.abs(a.dipped - b.dipped)).toBeLessThan(0.06);
    }
    expect(oarAt(0.3, 0, 1, over).dipped).toBeCloseTo(-1.36, 2);
  });

  it('is drawn to the drum, not thrown', () => {
    const v = new Voyage();
    v.leave(true);
    run(v, 3.1);
    for (let i = 0; i < 30; i++) {
      const before = v.stroke;
      v.drum(0);
      const moved = Math.abs(v.stroke - before);
      expect(Math.min(moved, 1 - moved)).toBeLessThanOrEqual(0.1501);
    }
    expect(Math.min(v.stroke, 1 - v.stroke)).toBeLessThan(0.01);
  });
});

describe('the river', () => {
  it('has waves of every length, and is choppy, not stormy', () => {
    for (let i = 1; i < WAVES.length; i++) expect(WAVES[i]!.long).toBeLessThan(WAVES[i - 1]!.long * 0.6);
    expect(ROUGH).toBeGreaterThan(SMOOTH * 3);
    expect(ROUGH).toBeLessThan(0.1);
  });
});

describe('the stars', () => {
  it('are those that stood there: Antares low in the south, in orange', () => {
    expect(stars.length % 4).toBe(0);
    expect(stars.length / 4).toBeGreaterThan(600);
    for (let i = 0; i < stars.length; i += 4) {
      expect(Math.abs(stars[i]!)).toBeLessThan(NIGHT.side + 5);
      expect(stars[i + 1]!).toBeGreaterThan(0);
      expect(stars[i + 1]!).toBeLessThan(NIGHT.up + 3);
    }
    // The brightest comes first. It stood a little to the left of south, 27 degrees up.
    const [side, up, mag, bv] = stars as [number, number, number, number];
    expect(side).toBeGreaterThan(-10);
    expect(side).toBeLessThan(-4);
    expect(up).toBeGreaterThan(24);
    expect(up).toBeLessThan(30);
    expect(mag).toBeLessThan(1.1);
    expect(bv).toBeGreaterThan(1.5);
    const { positions, sizes, colors } = starsOf(stars);
    const there = towardsSky(side, up);
    there.forEach((v, i) => expect(positions[i]! / 1600).toBeCloseTo(v, 5));
    expect(colors[0]!).toBeGreaterThan(colors[2]! * 2);
    const last = sizes.length - 1;
    expect(sizes[0]!).toBeGreaterThan(sizes[last]! * 1.8);
    expect(Math.max(...colors)).toBeLessThan(2.2);
  });
});

describe('the gulls', () => {
  it('go round over the left bank, clear of the board and of the edge of the picture', () => {
    const rounds = stage.environment.layers.find((l) => l.id === 'gulls')!.params as unknown as { instances: readonly { position: readonly number[]; walk: { to: readonly number[]; via: readonly (readonly number[])[] } }[] };
    expect(rounds.instances.length).toBeGreaterThan(2);
    for (const bird of rounds.instances)
      for (const [x, y, z] of [bird.position, ...bird.walk.via, bird.walk.to] as unknown as readonly (readonly [number, number, number])[]) {
        const side = Math.atan2(x - EYE[0], EYE[2] - z) / DEG;
        const up = Math.atan2(y - EYE[1], Math.hypot(x - EYE[0], EYE[2] - z)) / DEG;
        expect(side).toBeLessThan(-10.5);
        expect(side).toBeGreaterThan(-42);
        expect(up).toBeGreaterThan(8);
        expect(up).toBeLessThan(21);
      }
  });
});

describe('the song of Seikilos', () => {
  // Half tones over the a in the middle, and how long each note is (short units), as it stands on the stone.
  const STONE = [
    [0, 1], [7, 2], [7, 3], [4, 1], [5, 1], [7, 1], [5, 3],
    [4, 2], [5, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 2], [2, 1], [-2, 2],
    [0, 1], [4, 1], [7, 1], [5, 1], [4, 1], [5, 1], [4, 1], [0, 2], [2, 1], [-2, 2],
    [0, 1], [4, 1], [2, 1], [5, 1], [7, 1], [4, 1], [0, 1], [0, 2], [0, 1], [-3, 1], [-5, 1],
  ] as const;

  it('is played note for note', () => {
    const lyre = plays(shine, 'on the stone', 'lyre');
    expect(lyre.map((e) => e.note - 69)).toEqual(STONE.map(([note]) => note));
    lyre.forEach((e, i) => expect(((lyre[i + 1]?.step ?? 96) - e.step) / 2).toBe(STONE[i]![1]));
    for (const bar of SHINE) expect(bar.split(' ').reduce((s, t) => s + Number(t.split(':')[1]), 0)).toBe(12);
  });

  it('comes back a whole tone higher at the end', () => {
    const [before, after] = [plays(shine, 'the whole city', 'aulos'), plays(shine, 'shine', 'aulos')];
    expect(before.length).toBe(2 * STONE.length);
    expect(after.map((e) => e.note)).toEqual(before.map((e) => e.note + 2));
  });
});

describe('three times nine', () => {
  it('goes in the metre of the hymn, long and short', () => {
    // Long, short, long, long, long, short, short, long, short, long, and a last one that is held.
    expect(SAPPHIC.slice(0, 10).map((n) => (n === 4 ? '-' : 'u')).join('')).toBe('-u---uu-u-');
    expect(ADONIC.map((n) => (n === 4 ? '-' : 'u')).join('')).toBe('-uu--');
    expect(SAPPHIC.reduce((s: number, n) => s + n, 0)).toBe(48);
    expect(ADONIC.reduce((s: number, n) => s + n, 0)).toBe(16);
    expect(() => sung('1 2 3', SAPPHIC)).toThrow(/3 notes for 11 syllables/);
  });

  it('lets both halves of the choir sing the last line together', () => {
    const at = (inst: string, from: number, to: number): number => plays(nine, 'the boys begin', inst).filter((e) => e.step >= from && e.step < to).length;
    expect([at('boys', 0, 48), at('boys', 48, 96), at('boys', 96, 144), at('boys', 144, 160)]).toEqual([11, 0, 11, 5]);
    expect([at('girls', 0, 48), at('girls', 48, 96), at('girls', 96, 144), at('girls', 144, 160)]).toEqual([0, 11, 0, 5]);
  });
});

describe('the thread of the Fates', () => {
  it('is spun of three strands that never lie the same way twice within one thread', () => {
    const lengths = [6, 4];
    const all = ([0, 1, 2] as const).flatMap((k) => strand(k, lengths, { octave: 3, vel: 0.6 })(context(threads3, 10))).sort((a, b) => a.step - b.step);
    const [first, second] = threads(lengths);
    const steps = all.map((e) => e.step);
    // One note on every sixteenth, until the cut.
    expect(steps.slice(0, first!.to - SILENCE)).toEqual(Array.from({ length: first!.to - SILENCE }, (_, i) => i));
    expect(steps.some((s) => s >= first!.to - SILENCE && s < first!.to)).toBe(false);
    expect(steps[steps.length - 1]).toBe(second!.to - SILENCE - 1);
    // Both threads begin alike.
    const of = (from: number, many: number): number[] => all.filter((e) => e.step >= from && e.step < from + many).map((e) => e.note);
    expect(of(0, 40)).toEqual(of(first!.to, 40));
    // Three, four and five notes come together again after sixty rounds, which is more than any thread has.
    const [a, b, c] = STRANDS.map((s) => s.length) as [number, number, number];
    expect([a, b, c]).toEqual([3, 4, 5]);
    expect(a * b * c * 3).toBeGreaterThan(8 * 16);
  });

  it('is cut, and everything else with it', () => {
    const lengths = [2, 1];
    const part = cut(lengths, () => [0, 10, 24, 27, 32, 40, 43].map((step) => ({ inst: 'x', step, note: 60, dur: 12, vel: 0.5 })));
    const left = part(context(threads3, 3));
    expect(left.map((e) => [e.step, e.dur])).toEqual([[0, 12], [10, 12], [24, 2], [32, 10], [40, 2]]);
  });

  it('gets shorter every time, and falls silent for a moment each time', () => {
    for (const s of threads3.sections) {
      const ends = plays(threads3, s.name, 'blade').map((e) => e.step + SILENCE);
      expect(ends.length).toBeGreaterThan(0);
      expect(ends[ends.length - 1]).toBe(s.bars * 16);
      for (const inst of Object.keys(s.parts)) {
        // The stroke itself, its echo in the ground, what grows towards a drop, and the last drum of the night go on.
        if (['blade', 'knell', 'swell'].includes(inst) || s.kind === 'outro') continue;
        for (const e of plays(threads3, s.name, inst)) {
          const end = ends.find((t) => e.step < t)!;
          expect(e.step).toBeLessThan(end - SILENCE + 1e-6);
          expect(e.step + e.dur).toBeLessThan(end - SILENCE + 1e-6);
        }
      }
      if (s.kind === 'build') expect(ends.map((t, i) => (t - (ends[i - 1] ?? 0)) / 16)).toEqual([6, 4, 3, 2, 1]);
    }
  });
});
