import { describe, expect, it } from 'vitest';
import { beastsSchema } from './beasts';
import { addScaled3, angleBetween, cross3, dot3, length3, normalize3, placeAt, seen, type Vec3 } from './celestial';
import { Course, Passage, inTime, newStance, type Moment, type Stance, type Stand } from './pass';
import stage from './stage.json';

/** The run past the board, laid with the manifest's own moments for animals of several builds, on either side. */
const layers = (stage as unknown as { environment: { layers: { id: string; params: unknown }[] } }).environment.layers;
const { pass, timing, beasts } = beastsSchema.parse(layers.find((l) => l.id === 'beasts')?.params);
const COMMON = new Course(pass.moments);
/** One frame at sixty a second, as a share of the run. */
const FRAME = 1 / 60 / timing.run;

const stand = (side: -1 | 1, more: Partial<Stand> = {}): Stand => {
  const forward = normalize3([-0.95 * side, 0.05, -0.2]);
  return { origin: placeAt(31 * side, 3, 189), forward, up: normalize3(addScaled3([0, 1, 0], forward, -forward[1])), length: 51, side, middle: 0.3, wide: 0.12, grow: 1, bank: 0, ...more };
};
const laid = (s: Stand, share = 1, course = COMMON): Passage => {
  const p = new Passage();
  p.lay(s, course, pass, share);
  return p;
};
/** A place on the body: forward from its middle, up from its feet, to its right, in body lengths. */
const on = (b: Stance, x: number, y: number, z = 0): Vec3 => {
  const right = cross3([b.fx, b.fy, b.fz], [b.ux, b.uy, b.uz]);
  const at = (k: 0 | 1 | 2): number => ([b.x, b.y, b.z][k] as number) + (([b.fx, b.fy, b.fz][k] as number) * x + ([b.ux, b.uy, b.uz][k] as number) * y + right[k] * z) * b.length;
  return [at(0), at(1), at(2)];
};
const angles = (from: number, to: number, s: Stand, each: (b: Stance, t: number) => void, p = laid(s)): void => {
  for (let t = from; t <= to; t += FRAME) each(p.at(t, newStance()), t);
};

/** Animals of several builds: how they stand, and how much more they grow. */
const BUILDS: [string, Partial<Stand>][] = [
  ['a lion', {}],
  ['a small one that comes nearer', { length: 21, middle: 0.16, grow: 1.7 }],
  ['a long low one', { length: 62, middle: 0.14, wide: 0.2, grow: 0.86 }],
];
const eachBuild = (check: (s: Stand, name: string) => void): void => {
  for (const side of [-1, 1] as const) for (const [name, more] of BUILDS) check(stand(side, more), `${name}, ${side < 0 ? 'left' : 'right'}`);
};

describe('the moments of the run as a curve', () => {
  it('goes through every one of them, and starts and ends at rest', () => {
    for (const m of pass.moments) for (const c of ['ahead', 'up', 'size', 'turn', 'pitch'] as const) expect(COMMON.at(m.at)[c], `${c} at ${m.at}`).toBeCloseTo(m[c], 9);
    expect(COMMON.end).toBe(1.3);
    const slope = (t: number): number => (COMMON.at(t + 1e-4).size - COMMON.at(t - 1e-4).size) / 2e-4;
    expect(Math.abs(slope(2e-4))).toBeLessThan(0.02);
    expect(Math.abs(slope(COMMON.end - 2e-4))).toBeLessThan(0.02);
  });

  it('never swings past a mark: between two moments every value lies between theirs', () => {
    const wild: Moment[] = [0, 0.1, 0.13, 0.6, 0.62, 1].map((at, i) => ({ at, ahead: i % 2, up: [0, 5, 5, -3, -3.1, 0][i] as number, size: 1 + 0.4 * i, turn: [0, 40, 0, 0, 12, 12][i] as number, pitch: 0 }));
    for (const moments of [pass.moments, wild, ...beasts.flatMap((b) => (b.moments ? [b.moments] : []))]) {
      const course = new Course(moments);
      for (let i = 0; i + 1 < moments.length; i++) {
        const [a, b] = [moments[i] as Moment, moments[i + 1] as Moment];
        for (let k = 0; k <= 20; k++) {
          const m = course.at(a.at + ((b.at - a.at) * k) / 20);
          for (const c of ['ahead', 'up', 'size', 'turn', 'pitch'] as const) {
            expect(m[c], `${c} after ${a.at}`).toBeGreaterThanOrEqual(Math.min(a[c], b[c]) - 1e-9);
            expect(m[c], `${c} after ${a.at}`).toBeLessThanOrEqual(Math.max(a[c], b[c]) + 1e-9);
          }
        }
      }
    }
  });

  it('asks for two moments at least', () => {
    expect(() => new Course([pass.moments[0] as Moment])).toThrow(/two moments/);
  });
});

describe('the run past the board', () => {
  it('begins exactly as the animal stands', () => {
    eachBuild((s, name) => {
      for (const t of [-0.3, 0]) {
        const b = laid(s).at(t, newStance());
        expect(length3(addScaled3([b.x, b.y, b.z], s.origin, -1)), name).toBeLessThan(1e-6);
        expect(b.length, name).toBeCloseTo(s.length, 6);
        expect(angleBetween([b.fx, b.fy, b.fz], s.forward), name).toBeLessThan(1e-4);
        expect(angleBetween([b.ux, b.uy, b.uz], s.up), name).toBeLessThan(1e-4);
      }
    });
  });

  it('is one movement: from frame to frame it moves, grows and turns by a little, and never with a jerk', () => {
    eachBuild((s, name) => {
      let a: Stance | null = null;
      let speed: [number, number] | null = null;
      angles(-0.05, COMMON.end, s, (b, t) => {
        if (a) {
          const [was, is] = [seen(on(a, 0, s.middle)), seen(on(b, 0, s.middle))];
          const now: [number, number] = [is.azimuth - was.azimuth, is.elevation - was.elevation];
          expect(Math.hypot(...now), `${name} at ${t.toFixed(3)}`).toBeLessThan(0.35);
          if (speed) expect(Math.hypot(now[0] - speed[0], now[1] - speed[1]), `${name} at ${t.toFixed(3)}`).toBeLessThan(0.035);
          speed = now;
          expect(Math.abs(Math.log(b.length / is.distance / (a.length / was.distance))), `${name} at ${t.toFixed(3)}`).toBeLessThan(0.02);
          expect(angleBetween([a.fx, a.fy, a.fz], [b.fx, b.fy, b.fz]), `${name} at ${t.toFixed(3)}`).toBeLessThan(2);
          expect(angleBetween([a.ux, a.uy, a.uz], [b.ux, b.uy, b.uz]), `${name} at ${t.toFixed(3)}`).toBeLessThan(2);
        }
        a = b;
      });
    });
  });

  it('holds the body in an upright, right-handed frame', () => {
    eachBuild((s, name) => {
      angles(0, COMMON.end, s, (b) => {
        const [ahead, up]: [Vec3, Vec3] = [
          [b.fx, b.fy, b.fz],
          [b.ux, b.uy, b.uz],
        ];
        expect(length3(ahead), name).toBeCloseTo(1, 6);
        expect(length3(up), name).toBeCloseTo(1, 6);
        expect(dot3(ahead, up), name).toBeCloseTo(0, 6);
        expect(up[1], name).toBeGreaterThan(0.75);
        // It never turns round: it runs towards the board all the way, and leaps home facing it.
        expect(ahead[0] * -s.side, name).toBeGreaterThan(0.7);
      });
    });
  });

  it('shows the animal from the side, not from the front', () => {
    eachBuild((s, name) => {
      angles(0, COMMON.end, s, (b, t) => {
        const to = normalize3(on(b, 0, s.middle));
        expect(Math.abs(dot3([b.fx, b.fy, b.fz], to)), `${name} at ${t.toFixed(2)}`).toBeLessThan(Math.sin((32 * Math.PI) / 180));
      });
    });
  });

  it('keeps its nose at one place beside the board, however long the animal is and however large it looks', () => {
    eachBuild((s, name) => {
      angles(0.29, 0.86, s, (b, t) => {
        const nose = Math.abs(seen(on(b, 0.5, s.middle)).azimuth);
        expect(nose, `${name} at ${t.toFixed(2)}`).toBeGreaterThan(pass.nose - 1.2);
        expect(nose, `${name} at ${t.toFixed(2)}`).toBeLessThan(pass.nose + 1.6);
        expect(Math.abs(seen(on(b, 0, s.middle)).elevation - pass.level), `${name} at ${t.toFixed(2)}`).toBeLessThan(2.6);
        expect(length3(on(b, 0, s.middle)), name).toBeCloseTo(pass.distance, 4);
      });
    });
  });

  it('comes in front of the land without seeming to: it is made smaller by as much as it comes nearer', () => {
    const s = stand(-1);
    const before = laid(s).at(0, newStance());
    const looks = (b: Stance): number => b.length / length3(on(b, 0, s.middle));
    angles(0, COMMON.end, s, (b, t) => expect(looks(b) / looks(before), `at ${t.toFixed(2)}`).toBeCloseTo(COMMON.at(t).size, 6));
    // At its largest it fills far more of the picture than before its stars.
    expect(Math.max(...pass.moments.map((m) => m.size))).toBeGreaterThan(1.6);
  });

  it('gives a bird its wings: its back is turned away, and the wing tip keeps the distance the nose would', () => {
    const eagle = beasts.find((b) => b.figure === 'aquila');
    const s = stand(1, { length: 30, middle: 0.1, wide: 0.72, bank: eagle?.bank ?? 0 });
    const p = laid(s, 1, new Course(eagle?.moments ?? []));
    angles(
      0.3,
      0.86,
      s,
      (b, t) => {
        const to = normalize3(on(b, 0, s.middle));
        expect(Math.abs(dot3([b.ux, b.uy, b.uz], to)), `at ${t.toFixed(2)}`).toBeGreaterThan(0.8);
        for (const [x, z] of [[0.5, 0], [0, 0.72], [0, -0.72]] as const) expect(Math.abs(seen(on(b, x, s.middle, z)).azimuth), `at ${t.toFixed(2)}`).toBeGreaterThan(pass.nose - 1.5);
      },
      p,
    );
  });

  it('is carried out only in part under reduced motion', () => {
    for (const side of [-1, 1] as const) {
      const s = stand(side);
      const away = (share: number): { moved: number; grown: number } => {
        const from = seen(addScaled3(s.origin, s.up, s.middle * s.length));
        const size = s.length / from.distance;
        let [moved, grown] = [0, 1];
        angles(
          0,
          COMMON.end,
          s,
          (b) => {
            const at = seen(on(b, 0, s.middle));
            moved = Math.max(moved, Math.hypot(at.azimuth - from.azimuth, at.elevation - from.elevation));
            grown = Math.max(grown, b.length / at.distance / size);
          },
          laid(s, share),
        );
        return { moved, grown };
      };
      const [full, calm] = [away(1), away(0.35)];
      expect(calm.moved).toBeLessThan(full.moved * 0.45);
      expect(calm.grown - 1).toBeLessThan((full.grown - 1) * 0.4);
      expect(calm.grown).toBeGreaterThan(1.1);
    }
  });

  it('can be asked before it is laid', () => {
    const b = new Passage().at(0.5, newStance());
    for (const v of Object.values(b)) expect(Number.isFinite(v)).toBe(true);
    expect(new Passage().end).toBe(1);
  });
});

describe('a gallop in time with the music', () => {
  it('takes a stride no shorter and no longer than an animal of this size does, a whole or halved number of beats', () => {
    for (let bpm = 34; bpm < 240; bpm += 1) {
      const { seconds, beats: taken } = inTime(bpm, 1);
      expect(seconds, `${bpm}`).toBeGreaterThanOrEqual(0.68);
      expect(seconds, `${bpm}`).toBeLessThan(1.36);
      expect(Math.log2(taken) % 1, `${bpm}`).toBeCloseTo(0, 12);
      expect(seconds, `${bpm}`).toBeCloseTo((taken * 60) / bpm, 9);
    }
    // The track of this world: a stride a beat.
    expect(inTime(stage.music.bpm, 1)).toEqual({ seconds: 60 / 62, beats: 1 });
  });

  it('gives a loop of several beats their time, and goes on when there is no music', () => {
    expect(inTime(62, 6)).toEqual({ seconds: (60 / 62) * 6, beats: 6 });
    for (const none of [0, Number.NaN, 9999]) expect(inTime(none, 1).seconds).toBeCloseTo(60 / 62, 9);
  });
});
