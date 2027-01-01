import { describe, expect, it } from 'vitest';
import { EYE, airSchema, sunHeight } from './air';
import { Roars, SHAPE, balloonSchema } from './balloons';
import { bosqueSchema, onPlan, standOf } from './bosque';
import { lighterThanAir } from './effects';
import { Fleet, setField, type Balloon, type FleetInput } from './fleet';
import { HOURS, Palette, colorOf } from './hours';
import { GORES, LIVERIES, colorAt, meanColor, packLiveries, STRIDE } from './liveries';
import { sheet } from './mist';
import song from './music/balloon';
import box from './music/box';
import level from './music/main';
import { buildRelief, reader } from './relief';
import { BOX_CHORDS, CHORUS, CHORUS_CHORDS, FLOATING, LAUNCH, LAUNCH_CHORDS, LIFT, LIFT_CHORDS, LIFT_UNDER, OUT, VERSE, VERSE_CHORDS, backwards, lengthOf, slower, sung, type NoteEvent } from './songs';
import stage from './stage.json';
import land from './textures/relief.json';

const DEG = Math.PI / 180;
const layer = (id: string): Record<string, unknown> => stage.environment.layers.find((l) => l.id === id)!.params;
const params = balloonSchema.parse(layer('balloons')).fleet;
const air = airSchema.parse(layer('air'));
const woods = bosqueSchema.parse(layer('bosque'));

/** The edges of a picture of 21:9 and of one of 16:9, degrees from its middle, and how much of a distance the camera sees upwards. */
const EDGES = { wide: 42.4, narrow: 34.3, top: 0.366 } as const;

const input = (time: number, more: Partial<FleetInput> = {}): FleetInput => ({ time, dt: 1 / 30, progress: 0, intensity: 0.4, heat: 0, danger: 0, level: air.mist.level, ...more });
/** Lets a fleet fly for some seconds and says what it saw. */
function fly(fleet: Fleet, from: number, seconds: number, more: Partial<FleetInput> = {}, look: (time: number) => void = () => undefined): number {
  let time = from;
  for (const end = from + seconds; time < end; time += 1 / 30) {
    fleet.step(input(time, more));
    look(time);
  }
  return time;
}
const elevation = (b: Balloon, share: number): number => Math.atan2(b.y + b.place.tall * share - EYE.y, Math.hypot(b.x - EYE.x, b.z - EYE.z)) / DEG;
const side = (b: Balloon): number => Math.atan2(b.x - EYE.x, EYE.z - b.z) / DEG;
const burning = (fleet: Fleet): Balloon[] => fleet.balloons.filter((b) => b.burn > 0.3);

describe('the field', () => {
  const field = setField(params, LIVERIES.length);

  it('has the number of balloons it was asked for, the same every time', () => {
    expect(field).toHaveLength(params.field.count);
    expect(setField(params, LIVERIES.length)).toEqual(field);
  });

  it('leaves the board free, and no balloon stands before another one', () => {
    const all = [...params.near, ...field];
    for (const p of all) expect(Math.abs(p.azimuth) - ((p.tall * SHAPE.radius) / p.away) / DEG).toBeGreaterThan(10.4);
    const seen = all.map((p) => ({ az: p.azimuth, el: ((p.high + p.tall / 2 - EYE.y) / p.away) / DEG, r: ((p.tall * SHAPE.radius) / p.away) / DEG }));
    // The near ones may touch at their edges; a far one is never hidden by more than half.
    seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => expect(Math.hypot(a.az - b.az, a.el - b.el)).toBeGreaterThan(Math.max(a.r, b.r) * 0.9)));
    // At the left the score is written beside the board, at the right the next pieces hang there: a balloon that comes that close flies below them.
    for (const p of field) if (Math.abs(p.azimuth) < 17) expect((p.high + p.tall - EYE.y) / p.away).toBeLessThan(p.azimuth > 0 ? 0.09 : -1);
  });

  it('shows the balloon at each side whole on a narrower screen as well, and none over the top edge', () => {
    for (const [i, p] of params.near.slice(0, 2).entries()) {
      const half = ((p.tall * SHAPE.radius) / p.away) / DEG;
      expect(Math.abs(p.azimuth) + half, `near balloon ${i}`).toBeLessThan(EDGES.narrow + 3.2);
      expect((p.high + p.tall - EYE.y) / p.away).toBeLessThan(EDGES.top - 0.03);
    }
    expect(params.near[0]!.azimuth * params.near[1]!.azimuth).toBeLessThan(0);
  });

  it('grows with the run: a third of it is there at night, all of it in the morning', () => {
    const early = field.filter((p) => p.from === 0).length;
    expect(early / field.length).toBeCloseTo(params.field.early, 1);
    for (const p of field) expect(p.from).toBeLessThanOrEqual(params.field.until);
    const fleet = new Fleet(params, LIVERIES.length);
    fly(fleet, 100, 2);
    const night = fleet.balloons.filter((b) => b.risen > 0.9).length;
    fly(fleet, 102, 45, { progress: 1 });
    expect(fleet.balloons.filter((b) => b.risen > 0.9)).toHaveLength(fleet.balloons.length - 1);
    expect(night).toBeLessThan(fleet.balloons.length * 0.6);
  });
});

describe('the burners', () => {
  it('always let one of the near balloons be seen, and more of them the more there is in the music', () => {
    const count = (intensity: number): { mean: number; dark: number } => {
      const fleet = new Fleet(params, LIVERIES.length);
      let [sum, frames, dark, longest] = [0, 0, 0, 0];
      fly(fleet, 50, 150, { intensity }, () => {
        const lit = fleet.near.filter((b) => b.burn > 0.3).length;
        sum += lit;
        frames++;
        dark = lit === 0 ? dark + 1 / 30 : 0;
        longest = Math.max(longest, dark);
      });
      return { mean: sum / frames, dark: longest };
    };
    const [quiet, loud] = [count(0.1), count(1)];
    expect(quiet.dark).toBeLessThan(6);
    expect(quiet.mean).toBeGreaterThan(0.9);
    expect(loud.mean).toBeGreaterThan(quiet.mean * 1.6);
  });

  it('swell and die away, they do not switch', () => {
    const fleet = new Fleet(params, LIVERIES.length);
    let before = fleet.balloons.map((b) => b.burn);
    let most = 0;
    fly(fleet, 10, 40, {}, (time) => {
      if (Math.abs(time - 25) < 0.02) fleet.quad((away) => away / 260);
      fleet.balloons.forEach((b, i) => (most = Math.max(most, Math.abs(b.burn - before[i]!))));
      before = fleet.balloons.map((b) => b.burn);
    });
    expect(most).toBeLessThan(0.2);
  });

  it('answer a clear, more of them for more lines, the nearest first', () => {
    const after = (lines: number): Balloon[] => {
      const fleet = new Fleet(params, LIVERIES.length);
      const start = fly(fleet, 200, 40, { progress: 1 });
      const asked = new Map(fleet.balloons.map((b) => [b, b.asked.until]));
      fleet.answer(lines, (away) => away / 260);
      const answered = fleet.balloons.filter((b) => b.asked.until !== asked.get(b));
      for (const b of answered) if (b.asked.from > start) expect(b.asked.from - start).toBeCloseTo(b.place.away / 260, 0);
      return answered;
    };
    const [one, two, three] = [after(1), after(2), after(3)];
    expect(one.length).toBeGreaterThanOrEqual(3);
    expect(two.length).toBeGreaterThan(one.length);
    expect(three.length).toBeGreaterThan(two.length);
    // The answer runs to the horizon, not only through the first row.
    expect(Math.max(...three.map((b) => b.place.away))).toBeGreaterThan(400);
  });

  it('push the balloon on the side where a piece comes down', () => {
    const fleet = new Fleet(params, LIVERIES.length);
    fly(fleet, 0, 1);
    fleet.nudge(1, 1);
    const [left, right] = [fleet.near.find((b) => b.place.azimuth < 0)!, fleet.near.find((b) => b.place.azimuth > 0)!];
    expect(left.tiltX).toBeLessThan(0);
    expect(right.tiltX).toBe(0);
    fleet.nudge(8, 1);
    expect(right.tiltX).toBeGreaterThan(0);
    fly(fleet, 1, 10);
    expect(Math.abs(left.tiltX)).toBeLessThan(0.002);
  });
});

describe('a QUAD', () => {
  it('lights every burner in the valley', () => {
    const fleet = new Fleet(params, LIVERIES.length);
    const start = fly(fleet, 0, 40, { progress: 1 });
    fleet.quad((away) => away / 260);
    let most = 0;
    fly(fleet, start, 6, { progress: 1 }, () => (most = Math.max(most, burning(fleet).length)));
    expect(most).toBeGreaterThanOrEqual(fleet.balloons.length - 1);
  });

  it('lets the great balloon rise beside the board, out of the mist and out of the picture, once at a time', () => {
    const fleet = new Fleet(params, LIVERIES.length);
    let time = fly(fleet, 0, 20);
    const great = fleet.balloons[0]!;
    expect(great.y).toBeLessThan(-900);
    fleet.quad(() => 0);
    const half = ((params.quad.tall * SHAPE.radius) / params.quad.away) / DEG;
    let [first, last, before] = [Infinity, -Infinity, -Infinity];
    time = fly(fleet, time, 16, {}, () => {
      if (great.y < -900) return;
      first = Math.min(first, great.y + great.place.tall);
      last = Math.max(last, elevation(great, 0));
      expect(Math.abs(side(great)) - half).toBeGreaterThan(9.4);
      expect(great.y).toBeGreaterThanOrEqual(before);
      before = great.y;
    });
    // It begins under the mist and is gone over the top edge.
    expect(first).toBeLessThan(air.mist.level);
    expect(last).toBeGreaterThan(20);
    expect(great.y).toBeLessThan(-900);
    fleet.quad(() => 0);
    time = fly(fleet, time, 1);
    expect(great.y).toBeGreaterThan(-900);
    const was = Math.sign(side(great));
    // A second one straight after the first waits; the next comes up on the other side.
    time = fly(fleet, time, 20);
    fleet.quad(() => 0);
    fly(fleet, time, 1);
    expect(Math.sign(side(great))).toBe(-was);
  });

  it('is calm for who has asked for it', () => {
    for (const [still, events] of [[0.3, 1], [1, 0]] as const) {
      const fleet = new Fleet(params, LIVERIES.length);
      fleet.still = still;
      fleet.events = events;
      const time = fly(fleet, 0, 5);
      fleet.quad(() => 0);
      fly(fleet, time, 3);
      expect(fleet.balloons[0]!.y).toBeLessThan(-900);
      expect(burning(fleet).length).toBeGreaterThan(4);
    }
  });
});

describe('what one hears of the burners', () => {
  it('is the loudest four, and a voice stays with its balloon until it is out', () => {
    const fleet = new Fleet(params, LIVERIES.length);
    const roars = new Roars(85);
    let before: (Balloon | null)[] = [];
    let heard = 0;
    fly(fleet, 0, 90, { intensity: 0.9 }, (time) => {
      if (Math.abs(time - 40) < 0.02) fleet.quad((away) => away / 260);
      roars.step(fleet.balloons);
      expect(roars.voices).toHaveLength(4);
      expect(new Set(roars.voices.filter(Boolean)).size).toBe(roars.voices.filter(Boolean).length);
      // Nobody loses a voice while one can still hear the flame.
      before.forEach((b, i) => {
        if (b && roars.voices[i] !== b) expect(roars.loudness(b)).toBeLessThan(0.02);
      });
      before = [...roars.voices];
      if (roars.voices[0]) heard++;
    });
    expect(heard).toBeGreaterThan(300);
  });

  it('grows quieter with the distance', () => {
    const roars = new Roars(85);
    const at = (away: number): number => roars.loudness({ flame: 1, risen: 1, y: 0, place: { away } } as Balloon);
    expect(at(0)).toBe(1);
    expect(at(85)).toBeCloseTo(0.5, 6);
    expect(at(700)).toBeLessThan(0.04);
  });
});

describe('the liveries', () => {
  it('are different from each other, and every colour of each is worn', () => {
    const worn = LIVERIES.map((l) => {
      const seen = new Set<number>();
      for (let g = 0; g < GORES; g += 0.25) for (let up = 0.01; up < 1; up += 0.02) seen.add(colorAt(l, g, up));
      expect(seen.has(-1)).toBe(true);
      expect(seen.size).toBe(l.colors.length + 1);
      return l.colors.join();
    });
    expect(new Set(worn).size).toBe(LIVERIES.length);
    expect(packLiveries(LIVERIES)).toHaveLength(LIVERIES.length * STRIDE);
  });

  it('close round the envelope: the last gore meets the first without a tear', () => {
    // A pattern that is cut across the panels has to come round in whole colours.
    for (const l of LIVERIES) if (!l.steps) for (let up = 0.1; up < 0.9; up += 0.05) expect(colorAt(l, 0.001, up), l.name).toBe(colorAt(l, GORES + 0.001, up));
  });

  it('colour the light inside: none is grey, and none nearly dark', () => {
    for (const l of LIVERIES) {
      const [r, g, b] = meanColor(l);
      expect(Math.max(r, g, b), l.name).toBeGreaterThan(0.25);
      expect(Math.min(r, g, b) / Math.max(r, g, b), l.name).toBeLessThan(0.45);
    }
  });
});

describe('the morning', () => {
  const palette = new Palette(HOURS);
  const bright = (hour: number, name: 'crest' | 'shade' | 'zenith' | 'horizon'): number => {
    palette.set(hour);
    const c = palette.now[name];
    return 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
  };

  it('grows brighter from hour to hour, without a step', () => {
    for (const name of ['crest', 'shade', 'zenith', 'horizon'] as const) {
      let before = bright(0, name);
      for (let h = 0.01; h <= 1; h += 0.01) {
        const now = bright(h, name);
        expect(now).toBeGreaterThanOrEqual(before - 1e-9);
        expect(now - before).toBeLessThan(0.05);
        before = now;
      }
    }
    // The mist of the night is far darker than a block, and never black.
    expect(bright(0, 'crest')).toBeLessThan(0.13);
    expect(bright(0, 'shade')).toBeGreaterThan(0.005);
  });

  it('has the sun come over the hills in the second half of a run', () => {
    const { from, to, hills } = air.sun;
    expect(sunHeight(0, from, to)).toBeCloseTo(from, 6);
    expect(sunHeight(1, from, to)).toBeCloseTo(to, 6);
    let up = 0;
    while (sunHeight(up, from, to) < hills) up += 0.01;
    expect(up).toBeGreaterThan(0.55);
    expect(up).toBeLessThan(0.85);
    // The land knows where the sun comes up: its shadows were worked out for that side.
    expect(land.sun).toBe(air.sun.azimuth);
  });

  it('reads a colour as light', () => {
    const c = colorOf('#ffffff');
    expect([c.x, c.y, c.z]).toEqual([1, 1, 1]);
  });
});

describe('the mist', () => {
  it('repeats without a seam', async () => {
    const tile = await buildRelief(5, 64, () => Promise.resolve());
    const read = reader(tile);
    for (let v = 0; v < 1; v += 0.13)
      for (const channel of [0, 1, 2, 3] as const) {
        expect(read(0, v, channel)).toBeCloseTo(read(1, v, channel), 9);
        expect(read(v, 0, channel)).toBeCloseTo(read(v, 1, channel), 9);
      }
    let [most, sum] = [0, 0];
    for (let i = 0; i < tile.data.length; i += 4) {
      most = Math.max(most, Math.abs(tile.data[i]!));
      sum += tile.data[i]!;
    }
    expect(most).toBeCloseTo(1, 6);
    expect(Math.abs(sum / (64 * 64))).toBeLessThan(1e-6);
  });

  it('is one sheet without a hole or a fold', () => {
    const { position, index } = sheet(40, 60, 8, 1200);
    let wrong = 0;
    let turned = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
      const area = (position[b]! - position[a]!) * (position[c + 2]! - position[a + 2]!) - (position[b + 2]! - position[a + 2]!) * (position[c]! - position[a]!);
      if (!Number.isFinite(area)) wrong++;
      turned += Math.sign(area);
    }
    expect(wrong).toBe(0);
    expect(Math.abs(turned)).toBeGreaterThan((index.length / 3) * 0.98);
  });
});

describe('the cottonwoods', () => {
  const trees = standOf(woods);

  it('stand the farthest first, apart from each other, the same every time', () => {
    expect(trees.length).toBeGreaterThan(400);
    for (let i = 1; i < trees.length; i++) expect(trees[i]!.away).toBeLessThanOrEqual(trees[i - 1]!.away);
    const wood = trees.filter((t) => t.away > 200);
    wood.forEach((a, i) => wood.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(woods.apart)));
    expect(standOf(woods)).toEqual(trees);
  });

  it('leave the board free: whoever stands near stands at the side', () => {
    for (const t of trees) if (t.away < 300) expect(Math.abs(Math.atan2(t.x - EYE.x, EYE.z - t.z) / DEG)).toBeGreaterThan(29);
    const [x, z] = onPlan(90, 10);
    expect(x).toBeCloseTo(EYE.x + 10, 9);
    expect(z).toBeCloseTo(EYE.z, 9);
  });

  it('are fewer at a lower detail', () => {
    expect(standOf(woods, 0.45).length).toBeLessThan(trees.length * 0.55);
    expect(standOf(woods, 0.45).length).toBeGreaterThan(woods.single.length);
  });
});

describe('a clear', () => {
  it('rises: whatever leaves a cleared row goes up, and more of it after a QUAD', () => {
    const run = (lines: number, reducedMotion = false): { vy: number; gravity: number; life: number; delay: number }[] => {
      const sparks: { vy: number; gravity: number; life: number; delay: number }[] = [];
      const cells = Array.from({ length: lines * 10 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10), color: [1, 0.1, 0.4] }));
      const ctx = { bursts: { emit: (s: never) => void sparks.push(s), budget: (n: number) => Math.round(n) }, cols: 10, cellToWorld: (x: number, y: number) => ({ x: x - 4.5, y: y - 9.5, z: 0 }), intensityScale: 1, reducedMotion };
      lighterThanAir.trigger(ctx as never, { cells, lines, combo: 0, perfectClear: false, intensity: lines / 4, time: 0 } as never, {} as never);
      return sparks;
    };
    const [one, quad, calm] = [run(1), run(4), run(4, true)];
    for (const s of [...one, ...quad, ...calm]) {
      expect(s.vy).toBeGreaterThan(0);
      expect(s.gravity).toBeGreaterThan(0);
      expect(s.life + s.delay).toBeLessThan(2.7);
    }
    expect(quad.length / 4).toBeGreaterThan(one.length);
    expect(calm.length).toBeLessThan(quad.length * 0.7);
  });
});

describe('the music', () => {
  const tracks = [level, song, box];
  const context = (track: typeof level, bars: number): never => ({ inst: 'x', bars, beatsPerBar: track.beatsPerBar ?? 4, key: track.key, scale: track.scale, chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'i' })), rand: () => 0.5 }) as never;
  /** What an instrument plays in a section of a track, first to last. */
  const plays = (track: typeof level, section: string, inst: string): readonly NoteEvent[] => {
    const s = track.sections.find((x) => x.name === section)!;
    const part = s.parts[inst]!;
    return (Array.isArray(part) ? part : [part]).flatMap((p) => p(context(track, s.bars))).sort((a, b) => a.step - b.step);
  };

  it('is named as the manifest has it', () => {
    expect(stage.music.tracks.map((t) => t.id)).toEqual(tracks.map((t) => t.id));
    expect(stage.music.tracks.map((t) => t.title)).toEqual(tracks.map((t) => t.title));
    expect(stage.music.bpm).toBe(level.bpm);
    expect(stage.music.tracks.slice(1).map((t) => t.bpm)).toEqual([song.bpm, box.bpm]);
  });

  it('has phrases that fill their bars, and a chord for each', () => {
    for (const bar of [...LAUNCH, ...LIFT, ...LIFT_UNDER, ...OUT]) expect(lengthOf(bar), bar).toBe(16);
    for (const bar of [...VERSE, ...CHORUS, ...FLOATING]) expect(lengthOf(bar), bar).toBe(12);
    for (const [bars, chords] of [[LAUNCH, LAUNCH_CHORDS], [LIFT, LIFT_CHORDS], [LIFT, LIFT_UNDER], [VERSE, VERSE_CHORDS], [CHORUS, CHORUS_CHORDS], [CHORUS, FLOATING], [OUT, BOX_CHORDS]] as const) expect(bars).toHaveLength(chords.length);
    expect(lengthOf(slower(CHORUS[4], 2))).toBe(24);
  });

  it('plays the song as it was printed', () => {
    // "Up in a balloon, up in a balloon, all among the little stars, sailing round the moon": b flat major, and two notes from outside it.
    const tune = plays(song, 'up in a balloon', 'cornet');
    const names = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'g#', 'a', 'bb', 'b'];
    expect(tune.slice(0, 22).map((e) => names[e.note % 12]).join(' ')).toBe('f d f bb d d c b c eb g g a g# a bb c a g f bb a');
    expect(tune[0]!.note).toBe(65);
    // It ends on its key note.
    expect(names[tune.at(-1)!.note % 12]).toBe('bb');
  });

  it('comes home note for note backwards, and both ways fit', () => {
    const [out, home] = [plays(box, 'low, to the south', 'guitar'), plays(box, 'high, to the north', 'flute')];
    expect(home.map((e) => e.note - 24)).toEqual(out.map((e) => e.note).reverse());
    expect(BOX_CHORDS.map((c) => c.toLowerCase())).toEqual([...BOX_CHORDS].reverse().map((c) => c.toLowerCase()));
    // Wherever one of the two moves they stand a third, a fourth, a fifth, a sixth or an octave apart.
    const at = (voice: readonly NoteEvent[], step: number): number => voice.filter((e) => e.step <= step).at(-1)!.note;
    const steps = [...new Set([...out, ...home].map((e) => e.step))];
    expect(steps.length).toBeGreaterThan(24);
    for (const step of steps) expect([0, 3, 4, 5, 7, 8, 9], `step ${step}`).toContain((((at(home, step) - at(out, step)) % 12) + 12) % 12);
    expect(backwards('1:2 | 3:4').replace(' | ', ' ')).toContain('3:4');
  });

  it('may leave the scale where the song does', () => {
    const [plain, sharp] = [sung('1:4 2:4'), sung('1:4 2#:4')].map((p) => p(context(song, 1)));
    expect(sharp![0]!.note).toBe(plain![0]!.note);
    expect(sharp![1]!.note).toBe(plain![1]!.note + 1);
  });

  it('rises by a whole tone to its end', () => {
    for (const [track, first, last, inst] of [[level, 'lift-off', 'the whole field', 'high'], [song, 'the whole band', 'jolly to be up in a balloon', 'cornet'], [box, 'high, to the north', 'everyone finds it', 'bass']] as const)
      expect(plays(track, last, inst)[0]!.note - plays(track, first, inst)[0]!.note, track.title).toBe(2);
  });
});
