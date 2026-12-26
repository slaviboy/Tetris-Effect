import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Vector3, Vector4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { CLEARING, CROWN, WAKES, carriedAt, clearAir, clearingAt, gatheredAt, strayed, wake, type Wood } from './air';
import { GLANCE, Giant, LOOKS, PACE, SPEED, STRIDE } from './giant';
import { AT, MIST, SUN_AT, SUN_UP, along } from './hours';
import { perches } from './lights';
import living from './living.json';
import { CURTAINS } from './mist';
import { EYE, FREE, GIANT, LANTERNS, LONG, MOON, NEAR, OVER, RESTS, ROUND, WATER, offRound, roundAt, worldOf, type Spot } from './place';
import stage from './stage.json';
import { HIGH, SLICES, curtainOrder, orderOf, sliceOf, treesOf } from './wood';

const DEG = 180 / Math.PI;
/** Degrees to the right of straight ahead of a place in the wood. */
const side = (p: Spot): number => Math.atan2(p.x, p.ahead) * DEG;
const away = (p: Spot): number => Math.hypot(p.x, p.ahead);

describe('the wood in the world', () => {
  it('has its water under the board', () => {
    // The lowest row of the board stands at -9.3.
    expect(WATER).toBeLessThan(-9.6);
    worldOf(0, 0, OVER).forEach((v, i) => expect(v).toBeCloseTo([EYE.x, EYE.y, EYE.z][i]!, 9));
    expect(worldOf(2, 10)[0]).toBeGreaterThan(0);
    expect(worldOf(2, 10)[2]).toBeLessThan(EYE.z);
  });

  it('leaves the middle, the giant’s way and the light free of trees', () => {
    const trees = treesOf(210);
    expect(trees.length).toBeGreaterThan(170);
    for (const t of trees) {
      if (away(t) < 170) expect(Math.abs(side(t))).toBeGreaterThan(12);
      expect(offRound(t)).toBeGreaterThanOrEqual(FREE);
      if (side(t) > 11 && side(t) < 34 && away(t) < 150) expect(HIGH[t.kind]).toBeLessThan(12);
    }
    for (const t of NEAR) expect(offRound(t)).toBeGreaterThan(FREE);
  });

  it('is always the same wood, the furthest tree first', () => {
    const [a, b] = [treesOf(120), treesOf(120)];
    expect(a).toEqual(b);
    for (let i = 1; i < a.length; i++) expect(away(a[i]!)).toBeLessThanOrEqual(away(a[i - 1]!));
  });

  it('draws every curtain of mist after the trees behind it and before those in front', () => {
    for (const c of CURTAINS) {
      const front = SLICES.findIndex((s) => s > c.away);
      // The trees just behind the curtain, and those just before it.
      expect(orderOf(sliceOf(c.away + 6))).toBeLessThan(curtainOrder(front));
      if (c.away > SLICES[0]) expect(orderOf(sliceOf(c.away - 6))).toBeGreaterThan(curtainOrder(front));
    }
    expect(sliceOf(20)).toBe(0);
    expect(sliceOf(9999)).toBe(SLICES.length - 2);
  });
});

describe('the giant’s way', () => {
  it('is a round walked at one pace', () => {
    expect(LONG).toBeGreaterThan(2 * Math.PI * ROUND.deep);
    for (let m = 0; m < LONG; m += 3) {
      const [a, b] = [roundAt(m), roundAt(m + 0.5)];
      expect(Math.hypot(b.x - a.x, b.ahead - a.ahead)).toBeCloseTo(0.5, 2);
      // He looks where he goes.
      const step = [(b.x - a.x) / 0.5, (b.ahead - a.ahead) / 0.5] as const;
      expect(step[0] * a.dx + step[1] * a.dAhead).toBeGreaterThan(0.99);
      expect(Math.hypot(a.dx, a.dAhead)).toBeCloseTo(1, 9);
    }
    expect(roundAt(LONG + 7)).toEqual(roundAt(7));
    expect(roundAt(-5).x).toBeCloseTo(roundAt(LONG - 5).x, 9);
  });

  it('starts every run with his antlers before the moon', () => {
    const p = roundAt(RESTS[0]!);
    // His head, a stag's 0.72 metres ahead of his middle, and the middle of his antlers over the water.
    const head = { x: p.x + 0.72 * GIANT * p.dx, ahead: p.ahead + 0.72 * GIANT * p.dAhead };
    const high = 2.05 * GIANT - 1.9 - OVER;
    expect(Math.abs(side(head) - MOON.at)).toBeLessThan(1.5);
    expect(Math.abs(Math.atan2(high, away(head)) * DEG - MOON.up)).toBeLessThan(1.6);
    // Beside the board and on every screen, and he looks into the picture.
    expect(side(head)).toBeGreaterThan(14);
    expect(side(head)).toBeLessThan(32);
    expect(p.dx).toBeLessThan(0);
  });

  it('has its other place at the left', () => {
    const p = roundAt(RESTS[1]!);
    expect(side(p)).toBeLessThan(-14);
    expect(side(p)).toBeGreaterThan(-33);
  });
});

describe('the giant', () => {
  const run = (g: Giant, seconds: number, each?: (g: Giant) => void): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      g.step(1 / 60);
      each?.(g);
    }
  };

  it('walks as slowly as something of his size', () => {
    expect(PACE).toBeCloseTo(0.3, 1);
    // His feet stay where he puts them: a round of the clip is as long as his way in it.
    expect(SPEED * (STRIDE.seconds / PACE)).toBeCloseTo(STRIDE.metres * GIANT, 6);
  });

  it('stands first, then goes from place to place and stands exactly there', () => {
    const g = new Giant();
    expect(g.metres).toBe(RESTS[0]);
    run(g, 14, () => expect(g.speed).toBe(0));
    const stood = new Set<number>();
    let before = g.metres;
    let walked = 0;
    run(g, 400, () => {
      const step = (g.metres - before + LONG) % LONG;
      expect(step).toBeLessThanOrEqual(SPEED / 60 + 1e-6 + 0.03);
      walked += step;
      before = g.metres;
      if (g.speed === 0) stood.add(Math.round(g.metres * 100));
    });
    expect(walked).toBeGreaterThan(LONG);
    expect([...stood].sort()).toEqual(RESTS.map((r) => Math.round(r * 100)).sort());
  });

  it('never drinks while he walks, and his clips always add up to one', () => {
    const g = new Giant();
    let [drank, waded] = [0, 0];
    run(g, 200, () => {
      const [stand, drink, walk] = g.shares();
      expect(stand + drink + walk).toBeCloseTo(1, 9);
      for (const s of [stand, drink, walk]) expect(s).toBeGreaterThanOrEqual(0);
      if (g.speed > SPEED * 0.8) expect(drink).toBe(0);
      drank = Math.max(drank, drink);
      waded = Math.max(waded, walk);
    });
    expect(drank).toBeGreaterThan(0.95);
    expect(waded).toBeGreaterThan(0.95);
  });

  it('raises his head and looks when he is called, wherever he is, and then goes on', () => {
    for (const before of [3, 24, 100]) {
      const g = new Giant();
      run(g, before);
      g.called();
      run(g, 5);
      expect(g.look).toBe(1);
      expect(g.drink).toBeLessThan(0.05);
      expect(g.speed).toBeLessThan(0.05);
      run(g, LOOKS);
      expect(g.look).toBeLessThanOrEqual(GLANCE);
      const at = g.metres;
      run(g, 130);
      expect(g.metres).not.toBe(at);
    }
  });

  it('is sent on by the music only when he has stood for a while', () => {
    const g = new Giant();
    run(g, 2);
    expect(g.go()).toBe(false);
    run(g, 6);
    expect(g.go()).toBe(true);
    expect(g.go()).toBe(false);
    run(g, 6);
    expect(g.walk).toBeCloseTo(1, 2);
  });
});

describe('the air of the wood', () => {
  it('knows the hours from the moon to a clear morning', () => {
    expect(AT[0]).toBe(0);
    expect(AT.at(-1)).toBe(1);
    expect(along(SUN_UP, 0)).toBeLessThan(-10);
    expect(along(SUN_UP, 1)).toBeGreaterThan(10);
    // The sun comes up where the moon stood.
    expect(Math.abs(along(SUN_AT, 0.4) - MOON.at)).toBeLessThan(4);
    expect(along(MIST, 1)).toBeLessThan(0.6 * along(MIST, 0));
    expect(along(MIST, 0.46)).toBeGreaterThan(along(MIST, 0));
  });

  it('clears as a front from the board, and closes again', () => {
    expect(clearingAt(-1, 1, 5)).toEqual({ front: 0, gone: 0 });
    expect(clearingAt(5, 1, 5).gone).toBe(0);
    expect(clearingAt(1, 0.8, 5).front).toBeCloseTo(CLEARING.speed, 9);
    expect(clearingAt(1, 0.8, 5).gone).toBeCloseTo(0.8, 9);
    let before = 1;
    for (let age = 0.5; age < 5; age += 0.1) {
      const { gone } = clearingAt(age, 0.8, 5);
      expect(gone).toBeLessThanOrEqual(before);
      before = gone;
    }
  });

  it('does not let a small clear take away what a large one has opened', () => {
    const g = { clearAge: 1, clearLong: 9, clearPower: 0.92, gone: { value: 0.92 } } as unknown as Wood;
    clearAir(g, 0.5, 4);
    expect(g.clearPower).toBe(0.92);
    g.gone.value = 0.3;
    clearAir(g, 0.5, 4);
    expect([g.clearPower, g.clearLong, g.clearAge]).toEqual([0.5, 4, 0]);
  });

  it('lets the lights come to him, stay, and go home', () => {
    expect(gatheredAt(-1)).toBe(0);
    expect(gatheredAt(Infinity)).toBe(0);
    expect(gatheredAt(CROWN.come)).toBe(1);
    expect(gatheredAt(CROWN.come + CROWN.stay)).toBe(1);
    expect(gatheredAt(CROWN.come + CROWN.stay + CROWN.leave)).toBe(0);
    expect(gatheredAt(CROWN.come / 2)).toBeCloseTo(0.5, 6);
    // He still looks at the viewer when they have arrived.
    expect(LOOKS).toBeGreaterThan(CROWN.come + CROWN.stay);
  });

  it('keeps the wandering lights over the water, beside the board, and near the place they belong to', () => {
    LANTERNS.forEach((l, i) => {
      for (let t = 0; t < 300; t += 1.7) {
        const [x, high, ahead] = strayed(i, t);
        expect(high).toBeGreaterThan(0.6);
        expect(Math.hypot(x - l.x, ahead - l.ahead)).toBeLessThan(l.stray * 1.5);
        expect(Math.abs(side({ x, ahead }))).toBeGreaterThan(14);
      }
    });
  });

  it('remembers his last steps', () => {
    const wakes = Array.from({ length: WAKES.most }, () => new Vector4());
    const g = { wakes, nextWake: WAKES.most - 1, time: { value: 12 } } as unknown as Wood;
    wake(g, 3, 90, 0.7);
    expect(wakes.at(-1)!.toArray()).toEqual([3, 90, 12, 0.7]);
    expect(g.nextWake).toBe(0);
  });
});

describe('the crown', () => {
  it('burns low before the moon and behind the board, and shows him in the dark', () => {
    const at = RESTS.map((m) => side(roundAt(m)));
    expect(carriedAt(at[0]!)).toBe(0);
    expect(carriedAt(at[1]!)).toBe(1);
    for (const deg of [-7, 0, 7]) expect(carriedAt(deg)).toBe(0);
    expect(carriedAt(-14)).toBe(1);
  });

  it('spreads its lights over the antlers, the highest point first', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from([0, 0, 0, 1, 0, 0, 1.01, 0, 0, 0, 3, 0, 1, 1, 0]), 3));
    const mesh = new Mesh(geometry, new MeshBasicMaterial());
    mesh.name = 'Chifre_Chifre_0';
    const root = new Group();
    const joint = new Group();
    joint.position.set(0, 2, 0);
    root.add(joint);
    joint.add(mesh);
    root.position.set(50, 0, 0);
    const at = perches(root, 3);
    const spots = [0, 1, 2].map((i) => new Vector3().fromArray(at, i * 3).toArray().map((v) => +v.toFixed(3)));
    // Where they are in the stag's own metres, however he stands in the world; two that lie together do not both get one.
    expect(spots[0]).toEqual([0, 5, 0]);
    expect(spots[1]).toEqual([1.01, 2, 0]);
    expect(spots[2]).not.toEqual([1, 2, 0]);
  });
});

describe('what the music does', () => {
  it('calls only what the layers can do', () => {
    const layers = new Set(stage.environment.layers.map((l) => l.id));
    for (const m of living.music) expect(layers).toContain(m.layer);
    for (const e of living.events) {
      expect(e.layer).toBe('stag');
      expect(['pass', 'reveal']).toContain(e.action);
    }
  });
});
