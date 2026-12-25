import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Group, Points } from 'three/webgpu';
import { FIRES, FIRST_SUN, STORM, flicker, stormAt } from './air';
import { hangAt, strandsOf } from './cherry';
import { AT, MIST, MOON, SUN_AT, SUN_UP, along, hours } from './hours';
import { groundAt, shoreAt, worldGround } from './land';
import { NEAREST, fallingPetals, restAt, shakenPetals, stormPetals } from './petals';
import { TILE, petalTile } from './petalTile';
import { EYE, LANTERNS, OVER, PAGODA, POND, SCALE, TREE, fromTree, toTree, worldOf, type Spot } from './place';
import { ferns, grasses, shadeAt, stones } from './plants';
import { TOUCH } from './pond';
import { roofOver, treesOf } from './woods';
import stage from './stage.json';

const DEG = 180 / Math.PI;
/** Half of what a 16:9 picture shows, and where the board ends, in degrees. */
const PICTURE = 34.2;
const BOARD = 9.5;
const azimuth = (p: Spot): number => Math.atan2(p.x, p.ahead) * DEG;
const away = (p: Spot): number => Math.hypot(p.x, p.ahead);

describe('the garden', () => {
  it('is measured from the viewer, who looks over the pond from three metres above it', () => {
    expect(EYE.y - POND).toBeCloseTo(OVER * SCALE, 6);
    const [x, y, z] = worldOf(4, 20, 1);
    expect([x, y, z]).toEqual([18, POND + SCALE, EYE.z - 90]);
    expect(worldGround(18, EYE.z - 90)).toBeCloseTo(POND + groundAt({ x: 4, ahead: 20 }) * SCALE, 6);
  });

  it('has the tree in a space of its own, and finds the way back', () => {
    for (const [x, z] of [[0, 0], [5, 2], [-7, 11]] as const) {
      const back = toTree(fromTree(x, z));
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.z).toBeCloseTo(z, 6);
    }
    // Towards the viewer is nearer.
    expect(away(fromTree(0, 5))).toBeCloseTo(away(TREE) - 5, 6);
  });

  it('shows the cherry at the right of the board, the pagoda and the moon at the left, on a 16:9 screen as well', () => {
    expect(azimuth(TREE)).toBeGreaterThan(BOARD + 15);
    expect(azimuth(TREE)).toBeLessThan(PICTURE);
    const half = Math.atan2(6.4, away(PAGODA)) * DEG;
    expect(azimuth(PAGODA) + half).toBeLessThan(-BOARD - 10);
    expect(MOON.at - MOON.wide).toBeGreaterThan(-PICTURE);
    // The moon stands beside the tower, not behind it.
    expect(MOON.at + MOON.wide).toBeLessThan(azimuth(PAGODA) - half);
  });

  it('has water where the blocks touch it, and dry ground under everything that stands', () => {
    for (let column = 0; column < 10; column++) expect(groundAt({ x: (column - 4.5) * TOUCH.wide, ahead: TOUCH.ahead })).toBeLessThan(-0.3);
    for (const l of LANTERNS) expect(groundAt(l)).toBeGreaterThan(0.25);
    expect(groundAt(TREE)).toBeGreaterThan(TREE.foot - 0.5);
    expect(groundAt(TREE)).toBeLessThan(TREE.foot + 0.9);
    expect(groundAt(PAGODA)).toBeGreaterThan(0);
    for (const x of [-40, -20, 0, 8]) expect(groundAt({ x, ahead: shoreAt(x) + 5 })).toBeGreaterThan(0.2);
  });

  it('keeps its lanterns out of the board, and their fire in their windows', () => {
    LANTERNS.forEach((l, i) => {
      expect(Math.abs(azimuth(l))).toBeGreaterThan(BOARD + 7);
      const [x, y, z] = FIRES[i]!;
      expect([x, -z]).toEqual([l.x, l.ahead]);
      expect((y - groundAt(l)) / l.tall).toBeCloseTo(0.61, 6);
    });
  });
});

describe('what lies and grows on the banks', () => {
  const rocks = stones();
  it('lays stones at the edge of the water, none in another and none at a lantern', () => {
    expect(rocks.length).toBeGreaterThan(30);
    for (const s of rocks) {
      expect(groundAt(s.spot)).toBeGreaterThan(-0.7);
      expect(groundAt(s.spot)).toBeLessThan(1.3);
      for (const l of LANTERNS) expect(Math.hypot(l.x - s.spot.x, l.ahead - s.spot.ahead)).toBeGreaterThan(0.9);
    }
    rocks.forEach((a, i) => {
      for (const b of rocks.slice(i + 1)) expect(Math.hypot(a.spot.x - b.spot.x, a.spot.ahead - b.spot.ahead)).toBeGreaterThanOrEqual((a.size + b.size) * 0.42 - 1e-6);
    });
    expect(new Set(rocks.map((s) => s.kind)).size).toBe(6);
  });

  it('plants grass and ferns on dry ground, the same ones every time', () => {
    const grass = grasses(600);
    expect(grass.length).toBe(600);
    expect(grasses(600)[599]).toEqual(grass[599]);
    for (const t of [...grass, ...ferns(20)]) expect(groundAt(t.spot)).toBeGreaterThan(0);
    expect(ferns(20).length).toBe(20);
  });

  it('darkens the ground under what stands on it', () => {
    const lantern = LANTERNS[0]!;
    expect(shadeAt(lantern, [])).toBeGreaterThan(0.5);
    expect(shadeAt({ x: lantern.x + 3, ahead: lantern.ahead }, [])).toBeLessThan(0.02);
    const large = rocks.reduce((a, b) => (a.size > b.size ? a : b));
    expect(shadeAt(large.spot, rocks)).toBeGreaterThan(0.6);
  });
});

describe('the woods', () => {
  const trees = treesOf(1500);
  it('stand behind the shore and leave the cherry free', () => {
    expect(trees.length).toBeGreaterThan(1200);
    for (const t of trees) {
      expect(t.ahead).toBeGreaterThan(shoreAt(t.x) + 2.9);
      const at = toTree(t);
      expect(Math.hypot(at.x / 19, at.z / 16)).toBeGreaterThanOrEqual(1);
    }
  });

  it('let the upper half of the pagoda stand over them', () => {
    const middle = Math.atan2(PAGODA.high * 0.5 + groundAt(PAGODA) - OVER, away(PAGODA)) * DEG;
    for (const t of trees) {
      if (Math.abs(azimuth(t) - azimuth(PAGODA)) > 3 || away(t) > away(PAGODA)) continue;
      expect(Math.atan2(groundAt(t) + t.tall - OVER, away(t)) * DEG).toBeLessThan(middle);
    }
    expect(roofOver({ x: 20, ahead: 60 })).toBe(Infinity);
  });
});

describe('the strands of blossom', () => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([2, 8, 1]), 3));
  g.setAttribute('_way', new BufferAttribute(new Float32Array([0.8, 0.6, 0, 0.25]), 4));
  g.setAttribute('_light', new BufferAttribute(new Float32Array([0.5, 0.9, 0.4, 0.7]), 4));
  const points = new Points(g);
  points.name = 'blossom';
  const strands = strandsOf(new Group().add(points));

  it('hang where the scan has a branch, turned with the tree', () => {
    const at = fromTree(2, 1);
    expect(strands.count).toBe(1);
    const [x, y, z, long] = strands.foot;
    expect([x, y, z]).toEqual([at.x, TREE.foot + 8, -at.ahead].map((v) => expect.closeTo(v, 4)));
    expect(long).toBeCloseTo(3, 5);
    // The way it sets out is turned as well, and stays as long.
    const ahead = fromTree(2.8, 1);
    expect(strands.way[0]).toBeCloseTo(ahead.x - at.x, 4);
    expect(strands.way[2]).toBeCloseTo(-(ahead.ahead - at.ahead), 4);
    expect(strands.way[3]).toBeCloseTo(0.5, 5);
  });

  it('set out along their branch and end hanging down', () => {
    const [top, near, tip] = [hangAt(strands, 0, 0), hangAt(strands, 0, 0.02), hangAt(strands, 0, 1)];
    expect(near[1]).toBeGreaterThan(top[1]);
    expect(tip[1]).toBeLessThan(top[1] - 2);
  });
});

describe('the petals', () => {
  const strands = { count: 2, foot: new Float32Array([18, 9, -29, 2, 12, 11, -26, 3]), way: new Float32Array([1, 0, 0, 0.4, -0.8, 0.6, 0, 0.5]), lit: new Float32Array(8) };

  it('come down on the water or on the ground, and lie flat there', () => {
    const f = fallingPetals(800, strands);
    let onWater = 0;
    for (let i = 0; i < f.count; i++) {
      const [x, y, z, seconds] = f.from.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
      const [dx, dz, spin, falls] = f.way.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
      const [endX, endZ] = [x + dx * seconds, z + dz * seconds];
      if (seconds > 0.6) expect(Math.abs(y - falls * seconds - restAt(endX, -endZ))).toBeLessThan(0.05);
      expect((spin * seconds) / Math.PI).toBeCloseTo(Math.round((spin * seconds) / Math.PI), 3);
      expect(-z).toBeGreaterThan(NEAREST);
      if (restAt(endX, -endZ) < 0.02) onWater++;
    }
    expect(onWater).toBeGreaterThan(200);
  });

  it('let go of the tree one after the other in a gust, half of them for each of two', () => {
    const s = shakenPetals(400, strands);
    let second = 0;
    for (let i = 0; i < s.count; i++) {
      expect(s.from[i * 4 + 3]).toBeGreaterThanOrEqual(0);
      expect(s.from[i * 4 + 3]).toBeLessThan(1.71);
      if (s.own[i * 4 + 2]! >= 1) second++;
    }
    expect(second).toBe(200);
  });

  it('are all down before the storm is over', () => {
    const s = stormPetals(2000);
    for (let i = 0; i < s.count; i++) expect(s.from[i * 4 + 1]! + s.from[i * 4 + 2]!).toBeLessThan(STORM.seconds + 2);
  });

  it('lie as thick as the tile says, every rank as often as the next', () => {
    const data = petalTile().image.data as Uint8Array;
    const ranks = [0, 0, 0, 0];
    let there = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 255) continue;
      there++;
      ranks[Math.min(3, data[i]! >> 6)]!++;
    }
    const share = there / TILE.size ** 2;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
    // The first ones lie on top: they are seen whole, the last ones only between them.
    expect(ranks[0]).toBeGreaterThan(ranks[3]!);
    expect(ranks[3]! / there).toBeGreaterThan(0.15);
  });
});

describe('a QUAD', () => {
  it('raises the wind, lets it sink again, and sends a light ahead of it', () => {
    expect(stormAt(0)).toEqual({ wind: 0, run: 0, at: 0 });
    expect(stormAt(2).wind).toBeCloseTo(1, 5);
    expect(stormAt(STORM.seconds)).toEqual({ wind: 0, run: 0, at: 0 });
    expect(stormAt(Infinity).wind).toBe(0);
    // It has gone through the whole crown before it fades.
    expect(stormAt(2.4).at).toBeGreaterThan(12);
    expect(stormAt(2.4).run).toBeCloseTo(1, 5);
  });

  it('keeps the lanterns burning', () => {
    for (let t = 0; t < 60; t += 0.1) {
      expect(flicker(t, 0.3)).toBeGreaterThan(0.7);
      expect(flicker(t, 0.3)).toBeLessThan(1.3);
    }
  });
});

describe('the hours of the garden', () => {
  it('begin with lanterns and end in the sun', () => {
    const h = hours();
    h.set(0);
    expect(h.color.sun.value.x).toBe(0);
    expect(h.color.lamp.value.x).toBeGreaterThan(1.5);
    h.set(1);
    expect(h.color.sun.value.x).toBeGreaterThan(2);
    expect(h.color.lamp.value.x).toBeLessThan(0.1);
  });

  it('let the sun rise beside the pagoda, where the thin moon has stood', () => {
    const [night, day] = [along(SUN_UP, 0), along(SUN_UP, 1)];
    expect(night).toBeLessThan(-12);
    expect(day).toBeGreaterThan(35);
    let before = night;
    for (let d = 0; d <= 1; d += 0.02) {
      expect(along(SUN_UP, d)).toBeGreaterThanOrEqual(before);
      before = along(SUN_UP, d);
    }
    // At its first light it is a few degrees from the moon, and on a 16:9 screen.
    const rise = AT[2];
    expect(Math.abs(along(SUN_AT, rise) - MOON.at)).toBeLessThan(4);
    expect(along(SUN_AT, rise)).toBeGreaterThan(-PICTURE);
    expect(along(SUN_UP, 0.6)).toBeGreaterThan(FIRST_SUN);
  });

  it('have most mist at the first sun, and hardly any at noon', () => {
    const most = MIST.reduce((a, b) => (a[1] > b[1] ? a : b));
    expect(Math.abs(most[0] - AT[2])).toBeLessThan(0.05);
    expect(along(MIST, 1)).toBeLessThan(0.2);
  });
});

describe('the manifest', () => {
  it('has the layers in the order they are drawn, and sends its birds past both sides of the board', () => {
    expect(stage.environment.layers.map((l) => l.id)).toEqual(['sky', 'woods', 'banks', 'cherry', 'pond', 'petals', 'toki']);
    expect(stage.events.filter((e) => e.on === 'clear>=4').map((e) => (e as { params?: { side?: string } }).params?.side)).toEqual(['left', 'right']);
  });
});
