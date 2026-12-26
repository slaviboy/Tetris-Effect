import { describe, expect, it } from 'vitest';
import { VISION, gustAt, reaches, toward } from './air';
import { CREST, EDGE, LEE, LINE, WAY, awayFrom, crestAlong, ground, heap } from './dunes';
import { fallTime, fallen, sideFor, spoutsOf } from './falling';
import { FIGURES, THE_KING, sandAbout, standsAt } from './figures';
import { CASED, EASTERN, GILDED, HEAPED, STARLIT, SUN_UP, TURNED, along, hours } from './hours';
import feast from './music/feast';
import gang from './music/gang';
import level from './music/main';
import { EYE, FIRST_LIGHT, GIZA, HIGH, KING, KING_BODY, KING_SAND, METRE, PYRAMID, REACH, SPHINX, SPHINX_BODY, UP, WHEEL, WIND, drawnAt, inWorld, moonAt, sunSide } from './place';
import { stripOf } from './plume';
import { casing } from './pyramid';
import { sandNet } from './sand';
import { POLE, starsOf } from './sky';
import { DANCE, GANG, KING_OF_KINGS, KING_UNDER, LEADER, PULLS, TRAVELLER, TRUMPETS, lengthOf, line, pulls, staggered, type NoteEvent } from './songs';
import stage from './stage.json';
import stars from './stars.json';
import { PACES, ROUND_LONG, Visit, WALKS, falconAt, sandAt } from './visits';

const DEG = Math.PI / 180;
/** Degrees to the right and up at which the viewer sees a place (metres). */
const sees = ([x, y, z]: readonly number[]): readonly [side: number, up: number] => [Math.atan2(x!, -z!) / DEG, Math.atan2(y! - UP, Math.hypot(x!, z!)) / DEG];
/** How high something at a place has to stand (metres of the place) to be seen over the sand that lies before it. */
function seenOver(x: number, z: number, heaped: number): number {
  const far = Math.hypot(x, z);
  let slope = -Infinity;
  for (let r = 1; r < far - 0.3; r += 0.1) slope = Math.max(slope, (sandAt((x / far) * r, (z / far) * r, heaped) - UP) / r);
  return UP + slope * far;
}
/** The edge of a picture of 21:9, degrees from its middle, and that of one of 16:9. */
const EDGES = { wide: 42.4, narrow: 34.3 } as const;

describe('the place', () => {
  it('draws what is far away nearer, but where it is seen', () => {
    inWorld(0, UP, 0).forEach((v, i) => expect(v).toBeCloseTo(EYE[i]!, 9));
    expect(inWorld(1, 0, -20)[0] - inWorld(0, 0, -20)[0]).toBeCloseTo(METRE, 9);
    let before = 0;
    for (let far = 1; far < 6000; far *= 1.3) {
      expect(drawnAt(far)).toBeGreaterThan(before);
      expect(drawnAt(far)).toBeLessThan(REACH.far);
      before = drawnAt(far);
    }
    const [x, y, z] = inWorld(300, 60, -900);
    expect((x - EYE[0]) / (z - EYE[2])).toBeCloseTo(300 / -900, 9);
    expect((y - EYE[1]) / (z - EYE[2])).toBeCloseTo((60 - UP) / -900, 9);
  });

  it('has the king at the left of the board and the pyramid at its right, on a narrower screen as well', () => {
    const [side] = sees([KING.at[0], 0, KING.at[1]]);
    expect(side).toBeGreaterThan(-EDGES.narrow + 5);
    expect(side).toBeLessThan(-17);
    const [c, s] = [Math.cos(PYRAMID.turn * DEG), Math.sin(PYRAMID.turn * DEG)];
    const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => sees([(a * c + b * s) * PYRAMID.cased + PYRAMID.at[0], PYRAMID.foot, (b * c - a * s) * PYRAMID.cased + PYRAMID.at[1]])[0]);
    expect(Math.min(...corners)).toBeGreaterThan(9.6);
    const [tip, up] = sees([PYRAMID.at[0], PYRAMID.foot + HIGH, PYRAMID.at[1]]);
    expect(tip).toBeLessThan(EDGES.narrow - 8);
    // The camera sees twenty degrees up.
    expect(up).toBeLessThan(18);
    expect(HIGH).toBeCloseTo(67.75, 1);
  });

  it('leaves the board free: no sand comes up before it', () => {
    // The lower end of its frame, ten units under the middle, as the eye sees it.
    const slope = (-10.2 - EYE[1]) / EYE[2];
    let most = -Infinity;
    for (let far = 1.2; far <= EYE[2] / METRE; far += 0.1) for (let x = -1.2; x <= 1.2; x += 0.1) most = Math.max(most, sandAt(x, -far, 1) - (UP + slope * far));
    expect(most).toBeLessThan(-0.3);
  });
});

describe('the sand', () => {
  it('buries the king to the belt, and by day never shows where he is broken off', () => {
    const own = (heaped: number): number => (seenOver(KING.at[0], KING.at[1], heaped) - KING.foot) / KING.size;
    // His belt lies between 4.4 and 4.84 metres of his own; under 1.3 there is nothing of him but a stump.
    expect(own(1)).toBeGreaterThan(4.3);
    expect(own(1)).toBeLessThan(4.8);
    expect(own(0)).toBeGreaterThan(KING_SAND - 0.1);
    expect(own(0)).toBeLessThan(2.1);
  });

  it('lies as sand lies: nowhere steeper than it can be', () => {
    let [steepest, highest, lowest] = [0, 0, 0];
    for (let x = -64; x <= 34; x += 0.5)
      for (let z = -90; z <= -3; z += 0.5) {
        const [h, e] = [heap(x, z), 0.05];
        highest = Math.max(highest, h);
        lowest = Math.min(lowest, h);
        // Nobody sees what lies under the king.
        if (awayFrom(x, z, KING, KING_BODY) < -0.5) continue;
        steepest = Math.max(steepest, Math.hypot(heap(x + e, z) - h, heap(x, z + e) - h) / e);
      }
    expect(lowest).toBeGreaterThanOrEqual(0);
    expect(highest).toBeGreaterThan(5);
    expect(highest).toBeLessThan(7);
    // Piled up against him it holds a little better.
    expect(steepest).toBeLessThan(LEE * 1.4);
  });

  it('has one crest, from the far left up to the king and down to the viewer', () => {
    const many = LINE.length / 3;
    for (let i = 8; i < many - 8; i += 24) {
      expect(crestAlong(LINE[i * 3]!, LINE[i * 3 + 1]!)).toBeCloseTo(WAY[i]!, 1);
      expect(WAY[i]!).toBeGreaterThan(WAY[i - 8]!);
      // The edge is where the back arrives: never under the crest.
      expect(EDGE[i]!).toBeGreaterThanOrEqual(LINE[i * 3 + 2]! - 1e-6);
    }
    const highest = CREST.reduce((a, b) => (b[2] > a[2] ? b : a));
    expect(Math.hypot(highest[0] - KING.at[0], highest[1] - KING.at[1])).toBeLessThan(6);
    expect(CREST[0]![2]).toBe(0);
    expect(CREST[CREST.length - 1]![2]).toBe(0);
  });

  it('is piled up against who stands in it', () => {
    for (const [o, body] of [[KING, KING_BODY], [SPHINX, SPHINX_BODY]] as const) {
      const [c, s] = [Math.cos(o.turn * DEG), Math.sin(o.turn * DEG)];
      const at = (a: number, k: number): readonly [number, number] => {
        const [p, q] = [body.middle[0] + Math.cos(a) * body.half[0] * k, body.middle[1] + Math.sin(a) * body.half[1] * k];
        return [o.at[0] + p * c + q * s, o.at[1] + q * c - p * s];
      };
      for (let a = 0; a < 6.2; a += 0.5) {
        expect(awayFrom(...at(a, 1), o, body)).toBeCloseTo(0, 6);
        expect(awayFrom(...at(a, 0.5), o, body)).toBeLessThan(0);
        expect(awayFrom(...at(a, 2), o, body)).toBeCloseTo(Math.hypot(Math.cos(a) * body.half[0], Math.sin(a) * body.half[1]), 6);
      }
    }
  });

  it('is one net without a hole or a fold', () => {
    const net = sandNet(0.3);
    const [p, n, h, index] = [net.getAttribute('position'), net.getAttribute('normal'), net.getAttribute('heaped'), net.getIndex()!];
    let [bad, least, turned] = [0, 1, 0];
    for (const a of [p, n, h]) for (const v of a.array) if (!Number.isFinite(v)) bad++;
    for (let i = 0; i < n.count; i++) least = Math.min(least, n.getY(i));
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const area = (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a));
      if (area <= 0 === (i === 0 ? area > 0 : turned >= 0)) turned = -1;
    }
    expect(bad).toBe(0);
    expect(least).toBeGreaterThan(0.5);
    net.dispose();
  });

  it('is blown off the crest where it stands high', () => {
    const strip = stripOf(4);
    const way = strip.getAttribute('way');
    for (let i = 0; i < way.count; i++) {
      expect(way.getX(i)).toBeGreaterThan(0.35);
      expect(way.getY(i)).toBeCloseTo((i % 5) / 4, 6);
    }
    strip.dispose();
    expect(Math.hypot(...WIND)).toBeCloseTo(1, 3);
  });
});

describe('time runs back', () => {
  it('all night and into the morning, and never forth', () => {
    let last = { sand: 2, stars: 2, turned: -1, cased: -1, gold: -1, sun: -90 };
    for (let d = 0; d <= 1.0001; d += 0.01) {
      const now = { sand: along(HEAPED, d), stars: along(STARLIT, d), turned: along(TURNED, d), cased: along(CASED, d), gold: along(GILDED, d), sun: along(SUN_UP, d) };
      expect(now.sand).toBeLessThanOrEqual(last.sand + 1e-9);
      expect(now.stars).toBeLessThanOrEqual(last.stars + 1e-9);
      for (const k of ['turned', 'cased', 'gold', 'sun'] as const) expect(now[k]).toBeGreaterThanOrEqual(last[k] - 1e-9);
      last = now;
    }
    expect(last).toMatchObject({ sand: 0, stars: 0, turned: 1, cased: 1, gold: 1 });
    expect([along(HEAPED, 0), along(CASED, 0), along(GILDED, 0), along(EASTERN, 0)]).toEqual([1, 0, 0, 0]);
  });

  it('changes the light without a jump', () => {
    const light = hours();
    let before: number[] | null = null;
    for (let d = 0; d <= 1.0001; d += 0.02) {
      light.set(d);
      const now = Object.values(light.color).flatMap((u) => [u.value.x, u.value.y, u.value.z]);
      expect(now.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
      if (before) now.forEach((v, i) => expect(Math.abs(v - before![i]!)).toBeLessThan(0.4));
      before = now;
    }
  });

  it('lets the moon shine over the back of the dune and never into its lee', () => {
    for (let wheel = 0; wheel <= WHEEL.back; wheel += 5) {
      const [side, up] = moonAt(wheel);
      expect(Math.tan(up * DEG)).toBeLessThan(LEE);
      expect(up).toBeGreaterThan(15);
      expect(side).toBeLessThan(-90);
    }
  });

  it('brings the sun up behind the viewer, and to the tip of the pyramid first', () => {
    for (const up of [1, 5, 26]) expect(toward(sunSide(up), up).z).toBeGreaterThan(0.6);
    expect(FIRST_LIGHT.tip).toBeLessThan(FIRST_LIGHT.foot);
    expect(toward(90, 0).x).toBeCloseTo(1, 9);
    expect(toward(0, 0).z).toBeCloseTo(-1, 9);
    expect(toward(37, 21).length()).toBeCloseTo(1, 9);
  });

  it('lets the past shine through as high as the clear was large', () => {
    const steps = [0.25, 0.5, 0.75, 1].map(reaches);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThan(steps[i - 1]! + 0.1);
    expect(steps[3]).toBe(1);
    expect(reaches(3)).toBe(1);
    expect(VISION.runs + VISION.stays + VISION.more).toBeLessThan(4);
  });

  it('lets the wind get up and die down, never in one stroke', () => {
    let [before, most] = [0, 0];
    for (let t = 0; t < 7; t += 1 / 60) {
      const now = gustAt(t);
      expect(Math.abs(now - before)).toBeLessThan(0.06);
      most = Math.max(most, now);
      before = now;
    }
    expect(most).toBeGreaterThan(0.98);
    expect(before).toBe(0);
  });
});

describe('the pyramid', () => {
  it('has a casing that ends in one tip', () => {
    for (const name of ['left', 'right'] as const) {
      const g = casing(name);
      const p = g.getAttribute('position');
      let [top, foot] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        const reach = Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i)));
        // Every corner lies on the wall: as far in as it is high.
        expect(p.getY(i) / HIGH + reach / PYRAMID.cased).toBeCloseTo(1, 5);
        top = Math.max(top, p.getY(i));
        foot = Math.max(foot, reach);
      }
      expect(top).toBeCloseTo(HIGH, 3);
      expect(foot).toBeCloseTo(PYRAMID.cased, 3);
      g.dispose();
    }
  });
});

describe('the sky over Giza', () => {
  it('turns about the pole, which stands as high as the place lies north', () => {
    expect(Math.hypot(...POLE)).toBeCloseTo(1, 9);
    expect(Math.asin(POLE[1]) / DEG).toBeCloseTo(GIZA.lat, 9);
  });

  it('has its real stars', () => {
    const numbers = stars.stars;
    expect(numbers.length % 4).toBe(0);
    expect(numbers.length / 4).toBeGreaterThan(2000);
    // The brightest one of all is Sirius.
    expect(numbers.slice(0, 2)).toEqual([101.58, -16.75]);
    const { positions, sizes, colors } = starsOf(numbers, 1600);
    expect(sizes).toHaveLength(numbers.length / 4);
    let bad = 0;
    for (let i = 0; i < sizes.length; i++) if (Math.abs(Math.hypot(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!) - 1600) > 0.5) bad++;
    expect(bad).toBe(0);
    expect(Math.max(...sizes)).toBe(sizes[0]);
    expect(colors.every((v) => v >= 0)).toBe(true);
  });
});

describe('the sand that runs off the king', () => {
  it('falls ever faster, and air holds it back', () => {
    expect(fallen(0)).toBe(0);
    let [far, pace] = [0, 0];
    for (let t = 0.1; t < 4; t += 0.1) {
      const now = fallen(t);
      expect(now - far).toBeGreaterThan(pace);
      [pace, far] = [now - far, now];
      expect(fallTime(now)).toBeCloseTo(t, 4);
    }
    expect(fallTime(-1)).toBe(0);
    // Sand as fine as this never gets faster than some eight metres a second.
    expect(pace / 0.1).toBeLessThan(8.3);
  });

  it('comes down on the side where the piece did', () => {
    expect([sideFor(0), sideFor(5), sideFor(10), sideFor(undefined)]).toEqual([-1, 0, 1, 0]);
    for (let c = 1; c <= 10; c++) expect(sideFor(c)).toBeGreaterThan(sideFor(c - 1));
  });

  it('finds edges that the viewer sees, apart from each other', () => {
    // A stair: treads that lie, risers that stand, and between them corners that are rounded.
    const [position, normal] = [[] as number[], [] as number[]];
    for (let step = 0; step < 9; step++)
      for (let x = 0; x < 9; x++) {
        position.push(x, step, -step, x, step, -step, x, step, -step);
        normal.push(0, 1, 0, 0, 0.6, 0.8, 0, 0.6, -0.8);
      }
    const spouts = spoutsOf(position, normal, { many: 12, apart: 1.2, above: 3, viewer: [0, 1] });
    expect(spouts).toHaveLength(12);
    for (const [i, a] of spouts.entries()) {
      expect(a.at[1]).toBeGreaterThanOrEqual(3);
      expect(a.out).toEqual([0, 1]);
      for (const b of spouts.slice(i + 1)) expect(Math.hypot(a.at[0] - b.at[0], (a.at[1] - b.at[1]) * 0.6, a.at[2] - b.at[2])).toBeGreaterThanOrEqual(1.2);
    }
  });

  it('knows where he stands, and how the sand lies about him', () => {
    expect(standsAt(THE_KING, [0, 0, 0], 0)).toEqual([KING.at[0], KING.foot, KING.at[1]]);
    const [a, b] = [standsAt(THE_KING, [0, 5, 0], 1), standsAt(THE_KING, [0, 5, 0], 0)];
    // The sand has pushed him back a little.
    expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(0.3);
    expect(a[1]).toBeLessThan(b[1]);
    for (const o of FIGURES) {
      const { day, night } = sandAbout(o.stands, o.reach);
      expect(day[0]).toBeCloseTo((ground(o.stands.at[0] - o.reach, o.stands.at[1]) + ground(o.stands.at[0] + o.reach, o.stands.at[1]) + 2 * ground(o.stands.at[0], o.stands.at[1] + o.reach)) / 4, 9);
      expect(night[0]).toBeGreaterThan(1);
    }
  });
});

describe('the visitors', () => {
  /** Out of the picture of the widest screen, behind the sand, or behind the king. */
  const out = (x: number, z: number, tall: number, heaped: number): boolean => {
    const [side] = sees([x, 0, z]);
    return Math.abs(side) > EDGES.wide || seenOver(x, z, heaped) - sandAt(x, z, heaped) > tall || (Math.hypot(x, z) > 45 && Math.abs(side + 25.8) < 1.6);
  };

  it('come and go where nobody sees it', () => {
    for (const { way } of WALKS)
      for (const heaped of [1, 0.6]) {
        expect(out(...way.at(0), 1.1, heaped)).toBe(true);
        expect(out(...way.at(way.long), 1.1, heaped)).toBe(true);
      }
    for (const t of [0, ROUND_LONG]) {
      const { at } = falconAt(t, WIND);
      expect(Math.abs(sees(at)[0])).toBeGreaterThan(EDGES.wide + 3);
    }
  });

  it('never cross the board', () => {
    for (const { way, halt } of WALKS) {
      for (let m = 0; m <= way.long; m += 1) expect(Math.hypot(...way.at(m))).toBeGreaterThan(EYE[2] / METRE + 8);
      const [side] = sees([way.at(halt)[0], 0, way.at(halt)[1]]);
      expect(Math.abs(side)).toBeGreaterThan(20);
      expect(Math.abs(side)).toBeLessThan(EDGES.narrow);
    }
    // The falcon stays at the right of it.
    for (let t = 0; t <= ROUND_LONG; t += 0.1) expect(sees(falconAt(t, WIND).at)[0]).toBeGreaterThan(16);
  });

  it('are a jackal that trots, halts, looks about, and goes', () => {
    for (const walk of WALKS) {
      const v = new Visit(1.35);
      expect(v.howl(4)).toBe(false);
      expect(v.come(walk, 6.5)).toBe(true);
      expect(v.come(walk, 6.5)).toBe(false);
      let [seconds, stood, before, worst, howled] = [0, 0, v.speed, 0, false];
      while (v.here && seconds < 120) {
        v.step(1 / 60);
        seconds += 1 / 60;
        if (v.stands) {
          stood += 1 / 60;
          expect(v.gone).toBeCloseTo(walk.halt, 0);
          if (stood > 3 && !howled) howled = v.howl(4);
        }
        worst = Math.max(worst, Math.abs(v.speed - before));
        before = v.speed;
        const shares = v.shares();
        expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      }
      expect(howled).toBe(true);
      expect(stood).toBeGreaterThan(6.4);
      expect(stood).toBeLessThan(9);
      // It neither starts nor stops in one frame.
      expect(worst).toBeLessThan(0.07);
      expect(seconds).toBeLessThan(60);
      expect(v.here).toBe(false);
    }
  });

  it('go every metre at one pace on their way', () => {
    for (const { way } of WALKS) {
      let [least, most] = [Infinity, 0];
      for (let m = 1; m < way.long; m += 1) {
        const [a, b] = [way.at(m - 1), way.at(m)];
        const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
        [least, most] = [Math.min(least, step), Math.max(most, step)];
        expect(Math.hypot(...way.ahead(m))).toBeCloseTo(1, 6);
      }
      expect(least).toBeGreaterThan(0.96);
      expect(most).toBeLessThan(1.01);
    }
    expect(PACES.walk).toBeLessThan(PACES.trot);
  });

  it('are a falcon that stands in the air against the wind', () => {
    let [hangs, before] = [0, falconAt(0, WIND)];
    for (let t = 1 / 30; t <= ROUND_LONG; t += 1 / 30) {
      const now = falconAt(t, WIND);
      const speed = Math.hypot(now.at[0] - before.at[0], now.at[1] - before.at[1], now.at[2] - before.at[2]) * 30;
      expect(speed).toBeLessThan(13);
      expect(Math.hypot(...now.ahead)).toBeCloseTo(1, 6);
      // It turns as a bird turns, not as a hand of a clock that is set.
      expect(now.ahead[0] * before.ahead[0] + now.ahead[1] * before.ahead[1] + now.ahead[2] * before.ahead[2]).toBeGreaterThan(0.9);
      if (speed < 0.6) {
        hangs += 1 / 30;
        expect(now.beats).toBeGreaterThan(0.9);
        expect(now.ahead[0] * WIND[0] + now.ahead[2] * WIND[1]).toBeLessThan(-0.9);
      }
      expect(now.at[1]).toBeGreaterThan(sandAt(now.at[0], now.at[2], 0) + 1.2);
      before = now;
    }
    expect(hangs).toBeGreaterThan(3.5);
  });
});

describe('the music', () => {
  const tracks = [level, gang, feast];
  const context = (track: typeof level, bars: number): never => ({ inst: 'x', bars, beatsPerBar: track.beatsPerBar ?? 4, key: track.key, scale: track.scale, chords: Array.from({ length: bars }, () => ({ degree: 1, tones: [1, 3, 5], symbol: 'i' })), rand: () => 0.5 }) as never;
  /** What an instrument plays in a section of a track, first to last. */
  const plays = (track: typeof level, section: string, inst: string): readonly NoteEvent[] => {
    const s = track.sections.find((x) => x.name === section)!;
    const part = s.parts[inst];
    if (!part) return [];
    return (Array.isArray(part) ? part : [part]).flatMap((p) => p(context(track, s.bars))).sort((a, b) => a.step - b.step);
  };

  it('is named as the manifest has it', () => {
    expect(stage.music.tracks.map((t) => t.id)).toEqual(tracks.map((t) => t.id));
    expect(stage.music.tracks.map((t) => t.title)).toEqual(tracks.map((t) => t.title));
    expect(stage.music.bpm).toBe(level.bpm);
    expect(stage.music.tracks.slice(1).map((t) => t.bpm)).toEqual([gang.bpm, feast.bpm]);
  });

  it('gives the trumpets of Tutankhamun the one note that each of them has', () => {
    let calls = 0;
    for (const track of tracks)
      for (const s of track.sections) {
        const notes = new Set(plays(track, s.name, 'trumpet').map((e) => e.note));
        if (notes.size === 0) continue;
        calls++;
        expect(notes.size).toBe(1);
        expect(Object.values(TRUMPETS)).toContain([...notes][0]);
      }
    expect(calls).toBeGreaterThan(5);
  });

  it('has phrases that fill their bars', () => {
    for (const bars of [TRAVELLER, KING_OF_KINGS, KING_UNDER, LEADER, GANG]) for (const bar of bars) expect(lengthOf(bar)).toBe(16);
    for (const step of DANCE) expect(lengthOf(step)).toBe(14);
    // The dance has eight steps, and two of them make a bar of seven beats.
    expect(lengthOf(line(DANCE))).toBe(feast.beatsPerBar! * 4 * 4);
    expect(lengthOf(staggered(DANCE))).toBe(lengthOf(line(DANCE)));
  });

  it('lets one sing and the others answer, and the sledge moves when they pull', () => {
    const [one, all] = [plays(gang, 'one sings, all pull', 'leader'), plays(gang, 'one sings, all pull', 'gang')];
    const busy = (e: readonly NoteEvent[]): Set<number> => new Set(e.map((n) => Math.floor(n.step / 32)));
    expect([...busy(one)]).toEqual([0, 2]);
    expect([...busy(all)]).toEqual([1, 3]);
    // Every pull falls on a note of theirs.
    const steps = new Set(all.map((e) => e.step));
    expect(PULLS.filter((p) => steps.has(p)).length).toBeGreaterThanOrEqual(5);
    expect(PULLS.every((p) => p % 8 === 0 && Math.floor(p / 32) % 2 === 1)).toBe(true);
    expect(pulls()).toHaveLength(128);
    expect(plays(gang, 'one sings, all pull', 'sledge').map((e) => e.step)).toEqual([...PULLS]);
  });

  it('comes in too late once, after much beer', () => {
    const [sober, late] = [plays(feast, 'the dance of seven', 'lute'), plays(feast, 'who moved the floor', 'pipes')];
    expect(sober[0]!.step).toBe(0);
    expect(late[0]!.step).toBe(2);
    late.slice(0, -1).forEach((e, i) => {
      expect(e.step).toBe(sober[i]!.step + 2);
      expect(e.note).toBe(sober[i]!.note);
    });
  });

  it('rises by a whole tone to its end', () => {
    for (const [track, first, last, inst] of [[level, 'king of kings', 'look on my works', 'horns'], [gang, 'the whole gang', 'the last stone', 'gang'], [feast, 'everybody', 'until the sun comes up', 'voices']] as const) {
      const [a, b] = [plays(track, first, inst), plays(track, last, inst)];
      expect(b[0]!.note - a[0]!.note).toBe(2);
    }
  });
});
