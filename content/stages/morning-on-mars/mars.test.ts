import { Color, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COPTER_STANDS, EDGE, GUST, ROVER_STANDS, gustAt, sunward } from './air';
import { DEVIL, devilAt } from './dust';
import { Flight } from './flight';
import { HOPS, clear, varied } from './helicopter';
import { AT, DUST, FOG, LAMP, PEARL, SUN_UP, along, hours } from './hours';
import living from './living.json';
import theirs from './music/fear-and-dread';
import { TUNE, sung } from './music/fear-and-dread';
import steps, { CALL, FIVE, GROUND } from './music/five-steps';
import sol, { CLOCK, DAY, NIGHT, SOL, clock } from './music/main';
import { named, pitchOf, ticking, type NoteEvent } from './notes';
import { CLIFF, COPTER, EYE, METRE, NEAR, ROVER, SUN, UP, WIND, inWorld, onSite, overCliff } from './place';
import { HEAD, Joint, LAMP as ARM, lookAt, onSite as ofRover } from './rover';
import stage from './stage.json';
import stands from './stands.json';

const DEG = Math.PI / 180;
/** Degrees to the right and up at which the viewer sees a place (metres). */
const sees = (x: number, y: number, zz: number): readonly [side: number, up: number] => [Math.atan2(x, -zz) / DEG, Math.atan2(y - UP, Math.hypot(x, zz)) / DEG];

describe('the place', () => {
  it('has its ground just under the board, and the viewer over it', () => {
    // The frame of the board ends at about -10.2.
    const ground = inWorld(0, 0, -EYE[2] / METRE);
    expect(ground[1]).toBeLessThan(-10.2);
    expect(ground[1]).toBeGreaterThan(-12);
    expect(ground[2]).toBeCloseTo(0, 9);
    expect(inWorld(0, UP, 0)).toEqual([...EYE]);
    const p = [3.3, 0.7, -12.1] as const;
    onSite(...inWorld(...p)).forEach((v, i) => expect(v).toBeCloseTo(p[i]!, 9));
  });

  it('keeps rover and helicopter clear of the board and inside every screen', () => {
    // The board is nine degrees wide to each side; a 16:9 screen ends at thirty-four.
    for (const [s, reach] of [[ROVER, 1.45], [COPTER, 0.6]] as const) {
      const side = (d: number): number => Math.abs(Math.atan2(s.x + d, -s.z)) / DEG;
      expect(Math.min(side(-reach), side(reach))).toBeGreaterThan(14);
      expect(Math.max(side(-reach), side(reach))).toBeLessThan(34);
    }
    expect(Math.hypot(ROVER.x - COPTER.x, ROVER.z - COPTER.z)).toBeGreaterThan(5);
  });

  it('stands them where the ground was found to carry them', () => {
    for (const on of [stands.rover, stands.copter]) {
      expect(Math.abs(on.high)).toBeLessThan(0.6);
      for (const l of on.lean) expect(Math.abs(l) / DEG).toBeLessThan(8);
    }
    expect(ROVER_STANDS.at.y).toBe(stands.rover.high);
    expect(COPTER_STANDS.at.y).toBe(stands.copter.high);
  });

  it('paints the ground for more than any screen shows', () => {
    // At 21:9 the picture is forty-two degrees wide to each side, and it goes down to twenty-two.
    expect(NEAR.side).toBeGreaterThan(45);
    expect(Math.atan(NEAR.from) / DEG).toBeLessThan(-23);
    expect(Math.hypot(...WIND)).toBeCloseTo(1, 2);
  });
});

describe('the hours', () => {
  it('go from night to day without a step back', () => {
    for (let i = 1; i < AT.length; i++) expect(AT[i]!).toBeGreaterThan(AT[i - 1]!);
    let last = -90;
    for (let d = 0; d <= 1; d += 0.01) {
      const up = along(SUN_UP, d);
      expect(up).toBeGreaterThanOrEqual(last);
      last = up;
    }
    expect(along(SUN_UP, 0)).toBeLessThan(-10);
    // By day it has climbed out of the picture, which reaches twenty degrees up.
    expect(along(SUN_UP, 1)).toBeGreaterThan(22);
  });

  it('let the sun shine only once it is over the canyon, and the rover put out its lamp by then', () => {
    const light = hours();
    const of = (name: 'sun' | 'night' | 'sky', d: number): number => {
      light.set(d);
      const v = light.color[name].value as unknown as Vector3 | Color;
      const [r, g, b] = v instanceof Color ? [v.r, v.g, v.b] : [v.x, v.y, v.z];
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    };
    for (let d = 0; d <= 1; d += 0.02) if (along(SUN_UP, d) < 0) expect(of('sun', d) * Math.max(0, along(SUN_UP, d) - EDGE)).toBe(0);
    expect(of('sun', 0)).toBeCloseTo(0, 6);
    expect(of('night', 0)).toBeGreaterThan(0.1);
    expect(of('night', 1)).toBeCloseTo(0, 6);
    expect(of('sun', 1) + of('sky', 1)).toBeGreaterThan(4 * (of('night', 0) + of('sky', 0)));
    expect(along(LAMP, 0)).toBe(1);
    expect(along(LAMP, 0.6)).toBe(0);
  });

  it('keep every course inside sensible bounds', () => {
    for (const course of [PEARL, FOG, DUST, LAMP])
      for (let d = -0.2; d <= 1.2; d += 0.05) {
        expect(along(course, d)).toBeGreaterThanOrEqual(0);
        expect(along(course, d)).toBeLessThanOrEqual(1.5);
      }
    expect(sunward(0).length()).toBeCloseTo(1, 9);
    expect(Math.atan2(sunward(5).x, -sunward(5).z) / DEG).toBeCloseTo(SUN, 6);
  });
});

describe('the wind', () => {
  it('comes up, blows, and dies down', () => {
    expect(gustAt(0)).toBe(0);
    expect(gustAt(GUST.up + 0.5 * GUST.stay)).toBe(1);
    expect(gustAt(GUST.up + GUST.stay + GUST.out)).toBe(0);
    expect(gustAt(1e4)).toBe(0);
    // Never a jump from one picture to the next.
    for (let t = 0; t < 6; t += 1 / 60) expect(Math.abs(gustAt(t + 1 / 60) - gustAt(t))).toBeLessThan(0.08);
  });

  it('walks its pillar of dust through the open canyon, beside the board, and lets it go before it is there', () => {
    expect(devilAt(0).much).toBe(0);
    expect(devilAt(DEVIL.lives).much).toBe(0);
    expect(devilAt(1e4).much).toBe(0);
    expect(devilAt(DEVIL.lives / 2).much).toBe(1);
    for (let t = 0; t < DEVIL.lives; t += 0.25) {
      const [a, b] = [devilAt(t), devilAt(t + 0.25)];
      const side = Math.atan2(a.x, -a.z) / DEG;
      // The next pieces hang between eleven and seventeen degrees: only its last breath gets there.
      if (a.much > 0.95) expect(side).toBeGreaterThan(17);
      expect(side).toBeLessThan(36);
      // Dust devils on Mars go as fast as the wind that drives them: some metres to some tens of metres a second.
      const pace = Math.hypot(b.x - a.x, b.z - a.z) / 0.25;
      if (t + 0.25 < DEVIL.lives) expect(pace).toBeGreaterThan(5);
      expect(pace).toBeLessThan(30);
      expect(Math.abs(b.much - a.much)).toBeLessThan(0.2);
    }
  });
});

describe('the helicopter', () => {
  const fly = (flight: Flight, seconds: number, each: (t: number) => void = () => {}): void => {
    for (let t = 0; t < seconds; t += 0.02) {
      flight.step(0.02);
      each(t);
    }
  };

  it('spins its rotors up first, visits its places, comes home and sets down where it stood', () => {
    for (const way of Object.values(HOPS)) {
      const flight = new Flight();
      flight.send(way, 1.6);
      fly(flight, 0.7);
      expect(flight.at.y).toBe(0);
      expect(flight.spin).toBeGreaterThan(0.5);
      const near = way.map(() => Infinity);
      fly(flight, 45, () => way.forEach((q, i) => (near[i] = Math.min(near[i]!, flight.at.distanceTo(q)))));
      for (const d of near) expect(d).toBeLessThan(0.45);
      expect(flight.flying).toBe(false);
      expect(flight.at.toArray()).toEqual([0, 0, 0]);
      expect(flight.spin).toBe(0);
      expect(flight.lean.length()).toBeLessThan(0.01);
    }
  });

  it('flies smoothly, never under the ground, and leans no further than such a machine does', () => {
    const flight = new Flight();
    const last = new Vector3();
    let k = 0;
    flight.send(HOPS.far, 0.9);
    fly(flight, 60, (t) => {
      // One clear after another while it is up there.
      if (k < 6 && t > (k + 1) * 4) flight.send([HOPS.low, HOPS.wide, HOPS.mid, HOPS.far, HOPS.low, HOPS.wide][k++]!, 1.2);
      expect(flight.at.y).toBeGreaterThanOrEqual(0);
      expect(flight.at.distanceTo(last)).toBeLessThan(0.075);
      expect(Math.abs(flight.lean.x)).toBeLessThan(0.75);
      expect(Math.abs(flight.lean.y)).toBeLessThan(0.75);
      last.copy(flight.at);
    });
    expect(flight.flying).toBe(false);
    expect(flight.at.length()).toBe(0);
  });

  it('comes home when it is called', () => {
    const flight = new Flight();
    flight.send(HOPS.far, 30);
    fly(flight, 9);
    expect(flight.at.y).toBeGreaterThan(3);
    flight.call();
    fly(flight, 40);
    expect(flight.flying).toBe(false);
  });

  /** The nth flight along one of its ways, as the level sends it: every hundredth of a second or two. */
  const watched = (way: readonly Vector3[], n: number, see: (x: number, y: number, away: number, top: number) => void): void => {
    const flight = new Flight(clear);
    flight.send(varied(way, n), 0.9);
    // The highest point is the mast, or an end of the rotor when it leans to a side.
    fly(flight, 60, () => see(COPTER.x + flight.at.x, flight.at.y, -(COPTER.z + flight.at.z), flight.at.y + 0.49 + 0.605 * Math.abs(Math.sin(flight.lean.x))));
    expect(flight.flying).toBe(false);
  };

  it('stays in the picture on every screen, beside the board', () => {
    // At one metre before the eye a picture of 16:9 is 0.682 m wide to each side, and 0.366 m high over the horizon
    // while the camera is at rest: as it sways and shakes, a little less.
    for (const [name, way] of Object.entries(HOPS)) {
      let [left, right, top, held] = [0, -Infinity, 0, -Infinity];
      for (let n = 1; n < 14; n++)
        watched(way, n, (x, y, away, high) => {
          left = Math.min(left, (x - 0.61) / away);
          right = Math.max(right, sees(x + 0.61, y, -away)[0]);
          top = Math.max(top, (high - UP) / away);
          // Up there hangs the piece that is held.
          if ((high - UP) / away > 0.2) held = Math.max(held, (x + 0.61) / away);
        });
      expect(left, name).toBeGreaterThan(-0.67);
      expect(right, name).toBeLessThan(-10.5);
      expect(top, name).toBeLessThan(0.32);
      expect(held, name).toBeLessThan(-0.29);
    }
  });

  it('is seen over the cliff when it flies out into the canyon, and never flies through the rock', () => {
    for (let n = 1; n < 14; n++) {
      let [far, room, seen] = [0, Infinity, Infinity];
      watched(HOPS.far, n, (_x, y, away) => {
        far = Math.max(far, away);
        room = Math.min(room, y - overCliff(-away));
        // Behind the crest it stands over it as the eye sees it.
        if (away > CLIFF.crest + 4) seen = Math.min(seen, (y - UP) / away - (4.8 - UP) / 16);
      });
      expect(far).toBeGreaterThan(22);
      expect(room).toBeGreaterThan(-0.25);
      expect(seen).toBeGreaterThan(-0.001);
    }
  });

  it('climbs over the cliff when it is sent elsewhere from beyond it', () => {
    for (const next of [HOPS.low, HOPS.mid, HOPS.wide, HOPS.far, undefined])
      for (const when of [7, 9, 10.5, 12, 14]) {
        const flight = new Flight(clear);
        flight.send(HOPS.far, 0.9);
        fly(flight, when);
        if (next) flight.send(next, 1);
        else flight.call();
        let room = Infinity;
        fly(flight, 60, () => (room = Math.min(room, flight.at.y - clear(0, flight.at.z))));
        expect(room).toBeGreaterThan(-0.25);
        expect(flight.at.length()).toBe(0);
      }
  });
});

describe('the rover', () => {
  it('turns its head to what it looks at', () => {
    for (const place of [new Vector3(0, 0.1, -5.6), new Vector3(-3.2, 3.4, -8.5), new Vector3(60, 26, -180), new Vector3(0, 1.8, 0)]) {
      const [turn, nod] = lookAt(ROVER_STANDS, place);
      // The way the head looks, as its two joints and the rover's own turn make it.
      const way = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(1, 0, 0), nod).applyAxisAngle(new Vector3(0, 1, 0), turn + ROVER_STANDS.turn);
      const want = place.clone().sub(ofRover(ROVER_STANDS, HEAD.at)).normalize();
      expect(way.dot(want)).toBeGreaterThan(0.99);
    }
    // It cannot look through its own neck.
    const [turn, nod] = lookAt(ROVER_STANDS, new Vector3(4.1, 90, -9.5));
    expect(Math.abs(turn)).toBeLessThanOrEqual(HEAD.turns);
    expect(nod).toBeGreaterThanOrEqual(HEAD.nods[0]);
  });

  it('moves its joints as motors do: no faster than they can, without a jerk, and to the place', () => {
    const joint = new Joint(0, 1.1, 2.6);
    let last = 0;
    let speed = 0;
    for (let t = 0; t < 8; t += 1 / 60) {
      const now = joint.step(2.2, 1 / 60);
      const pace = (now - last) * 60;
      expect(pace).toBeLessThan(1.11);
      expect(Math.abs(pace - speed)).toBeLessThan(0.15);
      expect(now).toBeLessThan(2.2 * 1.03);
      [last, speed] = [now, pace];
    }
    expect(joint.now).toBeCloseTo(2.2, 2);
  });

  it('shines its lamp on the ground before it', () => {
    const [from, to] = [ofRover(ROVER_STANDS, ARM.at), ofRover(ROVER_STANDS, ARM.to)];
    expect(from.y - to.y).toBeGreaterThan(1.2);
    expect(from.distanceTo(to)).toBeLessThan(2.5);
    expect(sees(to.x, to.y, to.z)[0]).toBeGreaterThan(12);
  });
});

describe('its music', () => {
  const ctx = (bars: number, beatsPerBar: number, key: string, scale: 'lydian' | 'dorian'): Parameters<ReturnType<typeof named>>[0] => ({ inst: 'x', bars, beatsPerBar, key, scale, chords: [], rand: () => 0.5 });
  const starts = (notes: readonly NoteEvent[]): number[] => notes.map((n) => n.step);

  it('two clocks begin together and strike as one again after thirty-seven days, which are thirty-six sols', () => {
    expect(SOL * 36).toBe(DAY * 37);
    const bars = NIGHT.reduce((s, n) => s + n, 0);
    expect(bars * 12).toBe(DAY * 37);
    // The sections of the night are exactly that long.
    expect(sol.sections.slice(0, NIGHT.length).map((s) => s.bars)).toEqual([...NIGHT]);
    const [ours, their] = [DAY, SOL].map((round) => clock(round, 0, { octave: 4, vel: 0.5 })(ctx(bars, 3, 'D', 'lydian')));
    // The same eighteen notes in either of them.
    expect(ours!.slice(0, 18).map((n) => n.note)).toEqual(their!.slice(0, 18).map((n) => n.note));
    expect(starts(ours!.slice(0, 18))).toEqual(starts(their!.slice(0, 18)));
    const rounds = (notes: readonly NoteEvent[]): number[] => notes.filter((_, i) => i % CLOCK.length === 0).map((n) => n.step);
    const [a, b] = [rounds(ours!), rounds(their!)];
    expect([a.length, b.length]).toEqual([37, 36]);
    b.forEach((s, k) => expect(s - a[k]!).toBe(k));
    // Cut into sections it is the same as in one piece.
    let from = 0;
    const cut = NIGHT.flatMap((n) => {
      const part = clock(SOL, from, { octave: 4, vel: 0.5 })(ctx(n, 3, 'D', 'lydian')).map((e) => ({ ...e, step: e.step + from }));
      from += n * 12;
      return part;
    });
    expect(starts(cut)).toEqual(starts(their!));
    expect(cut.map((n) => n.note)).toEqual(their!.map((n) => n.note));
  });

  it('one moon sings the tune four times while the other gets through it once', () => {
    const long = (s: string): number => s.split(' ').reduce((n, t) => n + Number(t.split(':')[1]), 0);
    expect(long(sung(8))).toBe(4 * long(sung(2)));
    expect(long(sung(8)) / 16).toBe(8);
    expect(TUNE).toHaveLength(16);
    // Every section holds whole tunes.
    for (const s of theirs.sections) expect(s.bars % 8).toBe(0);
  });

  it('five beats in a bar, and three notes that climb by thirds until they are back', () => {
    // Three in the first beat, two whole beats, two halves, one more.
    expect(FIVE.map(([at]) => at / 4).map((b) => Math.round(b * 6) / 6)).toEqual([0, 1 / 3, 2 / 3, 1, 2, 3, 3.5, 4].map((b) => Math.round(b * 6) / 6));
    expect(steps.beatsPerBar).toBe(5);
    const call = named(CALL)(ctx(16, 5, 'G', 'lydian'));
    const heard = [0, 1, 2, 3].map((k) => call.filter((n) => n.step >= k * 80 && n.step < (k + 1) * 80).map((n) => n.note));
    for (const [first, fifth, down] of heard as [number, number, number][]) expect([fifth - first, down - fifth]).toEqual([7, -1]);
    for (let k = 1; k < 4; k++) expect(heard[k]![0]! - heard[k - 1]![0]!).toBe(3);
    // One more step would be the first an octave higher.
    expect(heard[3]![0]! + 3).toBe(heard[0]![0]! + 12);
    // The third note stands on ground of its own.
    GROUND.forEach((g, bar) => expect(Math.abs(pitchOf(g) - heard[Math.floor(bar / 4)]![bar % 4 === 0 ? 0 : 2]!) % 12).toBe(0));
  });

  it('writes notes by their names', () => {
    expect([pitchOf('C4'), pitchOf('Db3'), pitchOf('F#5'), pitchOf('B1')]).toEqual([60, 49, 78, 35]);
    expect(() => pitchOf('H2')).toThrow();
    const notes = named('C3+E3:8 -:4 G3:4', { gate: 1, up: 12 })(ctx(2, 4, 'D', 'dorian'));
    expect(notes.map((n) => [n.step, n.note, n.dur])).toEqual([[0, 60, 8], [0, 64, 8], [12, 67, 4], [16, 60, 8], [16, 64, 8], [28, 67, 4]]);
    const drum = ticking([[0, 1], [6, 0.5]], 8, { vel: 0.8, notes: ['C2', 'G2'] })(ctx(1, 4, 'D', 'dorian'));
    expect(drum.map((n) => [n.step, n.note])).toEqual([[0, 36], [6, 36], [8, 43], [14, 43]]);
  });
});

describe('what answers the music', () => {
  it('belongs to layers of this level', () => {
    const layers = new Set(stage.environment.layers.map((l) => l.id));
    for (const m of living.music) expect(layers.has(m.layer)).toBe(true);
    for (const e of living.events) expect(layers.has(e.layer)).toBe(true);
    for (const track of stage.music.tracks) expect([sol.id, theirs.id, steps.id]).toContain(track.id);
  });
});
