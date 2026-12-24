import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { Noise2 } from '@prismfall/sdk';
import stage from './stage.json';
import { EDGE, MARGIN, NO_FRONT, PERIOD, VIEW } from './country';
import { HOURS, Palette, moonShare, skyDirection, sunHeight } from './hours';
import { SLICES, bearingAt, beamLook, coastOpen, headlandHeight, lanternLook } from './lighthouse';
import { WEATHER } from './shared';
import { moonFace, moonPlane, starField, starShare } from './sky';
import { NEAREST, airAbove, flakeHomes } from './snow';
import { FENCE_AWAY, LAMPS, LAMP_AWAY, LAMP_GAP, LAMP_STRETCH, LampGlow, WIRE_AWAY, answeringLamp, lampAt, puffAt } from './trackside';

const DT = 1 / 60;
/** Half the pictures at 21:9 and at 16:9, and the board's own cone, by the unit of distance. */
const [WIDE, NARROW, CLEAR] = [0.914, 0.683, Math.tan((14 * Math.PI) / 180)];
const degrees = (x: number, d: number): number => (Math.atan(x / d) * 180) / Math.PI;

describe('the signal lamps', () => {
  it('stand still in the land and come round outside the picture', () => {
    expect(PERIOD % LAMP_STRETCH).toBeCloseTo(0, 6);
    expect(LAMP_STRETCH / 2).toBeGreaterThan(WIDE * (LAMP_AWAY + VIEW) + 6);
    for (let i = 0; i < LAMPS; i++) {
      for (let way = 0; way < 300; way += 1.7) {
        const [a, b] = [lampAt(i, way), lampAt(i, way + 0.5)];
        if (Math.abs(a) < WIDE * (LAMP_AWAY + VIEW)) expect(a - b).toBeCloseTo(0.5, 6);
      }
    }
    expect(LAMP_GAP * LAMPS).toBe(LAMP_STRETCH);
  });

  it('answer on the side of the landing, in the open part of the picture', () => {
    let open = 0;
    for (let way = 0; way < LAMP_STRETCH; way += 0.9) {
      for (const side of [-1, 1] as const) {
        const x = lampAt(answeringLamp(way, side), way);
        if (Math.sign(x) === side && Math.abs(x) > CLEAR * (LAMP_AWAY + VIEW) * 0.8) open++;
      }
    }
    expect(open / (2 * Math.ceil(LAMP_STRETCH / 0.9))).toBeGreaterThan(0.9);
  });

  it('glow up and die away without a jump', () => {
    const g = new LampGlow();
    g.wake(1, 1);
    let last = 0;
    let top = 0;
    let topAt = 0;
    for (let t = 0; t < 8; t += DT) {
      // Woken again and again, as by a quick player.
      if (Math.abs(t - 0.5) < DT / 2 || Math.abs(t - 0.7) < DT / 2) g.wake(1, 1);
      g.step(DT, 1.7);
      const now = g.level[1]!;
      expect(Math.abs(now - last)).toBeLessThan(0.16);
      if (now > top) [top, topAt] = [now, t];
      last = now;
    }
    expect(top).toBeLessThanOrEqual(1);
    expect(top).toBeGreaterThan(0.6);
    expect(topAt).toBeGreaterThan(0.1);
    expect(last).toBeLessThan(0.02);
    expect([g.level[0], g.level[2], g.level[3]]).toEqual([0, 0, 0]);
  });
});

describe('the snow', () => {
  it('is stirred beside the board, never in front of it', () => {
    for (let column = 0; column <= 9; column++) {
      const { x, away } = puffAt(column);
      expect(Math.sign(x)).toBe(column < 5 ? -1 : 1);
      // The board is five units to either side; the puff is two and a half wide and lies behind it.
      expect(Math.abs(x) - 2.6).toBeGreaterThan(9);
      expect(away).toBeGreaterThan(3);
      expect(Math.abs(x)).toBeLessThan(NARROW * (away + VIEW));
    }
  });

  it('falls behind the board only, in air as high as the picture', () => {
    const { positions, sizes, extra, count } = flakeHomes(4000, 1500);
    expect(count).toBe(5500);
    for (let i = 0; i < count; i++) {
      const d = positions[i * 3 + 2]!;
      const low = extra[i * 4]! === 1;
      expect(d).toBeGreaterThanOrEqual(low ? VIEW + 3 : NEAREST - 1e-3);
      expect(sizes[i]).toBeGreaterThan(0);
      const stretch = 1 / extra[i * 4 + 1]!;
      expect(stretch / 2).toBeGreaterThan(EDGE * d + MARGIN);
      if (!low) expect(airAbove(d)).toBeGreaterThan(0.41 * d);
    }
  });

  it('keeps wires, fence and lamps behind the board as well', () => {
    for (const away of [WIRE_AWAY, FENCE_AWAY, LAMP_AWAY]) expect(away).toBeGreaterThan(4);
  });
});

describe('the lighthouse', () => {
  const p = { from: 25, to: 34, away: 4000 };

  it('drifts to the left as slowly as something that far away, and stays out of the board’s way', () => {
    let last = bearingAt(0, p);
    expect(degrees(last, 1)).toBeCloseTo(-25, 6);
    for (let way = 10; way < 40_000; way += 10) {
      const now = bearingAt(way, p);
      expect(now).toBeLessThanOrEqual(last);
      // Never faster than its distance allows.
      expect(last - now).toBeLessThanOrEqual(10 / p.away + 1e-9);
      last = now;
    }
    expect(degrees(last, 1)).toBeCloseTo(-34, 1);
    expect(bearingAt(500, { ...p, to: 25 })).toBeCloseTo(-Math.tan((25 * Math.PI) / 180), 9);
  });

  it('swells as it turns this way, and never flashes', () => {
    // A turn of 13 seconds, in steps of a sixtieth: the beam and the lantern together.
    const step = (Math.PI * 2 * DT) / 13;
    let [beam, lamp] = [beamLook(-1), lanternLook(Math.PI, 0.85, 1.15)];
    let most = 0;
    for (let a = -Math.PI; a < Math.PI; a += step) {
      const [b, l] = [beamLook(Math.cos(a)), lanternLook(a, 0.85, 1.15)];
      // A tenth of a second changes neither by more than a third of its highest.
      expect(Math.abs(b - beam) * 6).toBeLessThan(0.7);
      expect(Math.abs(l - lamp) * 6).toBeLessThan(0.7);
      most = Math.max(most, b);
      [beam, lamp] = [b, l];
    }
    expect(most).toBeLessThan(2);
    // Coming is brighter than going, and end on it does not blind.
    expect(beamLook(0.7)).toBeGreaterThan(beamLook(-0.7) * 1.5);
    expect(beamLook(1)).toBeLessThan(most);
    expect(lanternLook(0, 0.85, 1.15)).toBe(2);
    // A mote is dark where it goes over from one slice of the turn to the next: half a slice from the beam's axis.
    const { width } = { width: 7 };
    expect(Math.exp(-1.1 * (180 / SLICES / width) ** 2)).toBeLessThan(0.2);
  });

  it('stands on a headland that ends in the sea on both sides', () => {
    const noise = new Noise2(17);
    expect(headlandHeight(200, noise)).toBe(0);
    expect(headlandHeight(-1520, noise)).toBe(0);
    let top = 0;
    for (let x = -1500; x <= 190; x += 10) {
      const h = headlandHeight(x, noise);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(180);
      top = Math.max(top, h);
    }
    // The lamp hangs over the hill under it, not in the hill and not in the sky.
    const lamp = 105;
    expect(lamp).toBeGreaterThan(headlandHeight(0, noise));
    expect(lamp).toBeLessThan(headlandHeight(0, noise) + 50);
    expect(top).toBeGreaterThan(50);
  });

  it('belongs to the coast', () => {
    expect(coastOpen(5, [])).toBe(1);
    for (const region of [0, 1, 2, 3, 4]) expect(coastOpen(region, [])).toBe(0);
    // While the border to the coast is still to the right, the light waits.
    expect(coastOpen(4, [66])).toBe(0);
    expect(coastOpen(4, [-900])).toBe(1);
    expect(coastOpen(4, [NO_FRONT])).toBe(0);
  });
});

describe('the sky', () => {
  it('leaves the board’s cone free of the moon and of the sun', () => {
    const journey = stage.environment.layers.find((l) => l.type === 'nightTrainJourney')!.params as unknown as typeof WEATHER;
    for (const [az] of [journey.moon, journey.sun, WEATHER.moon, WEATHER.sun]) {
      expect(Math.abs(az)).toBeGreaterThan(20);
      // In the picture at 16:9 as well.
      expect(Math.tan((Math.abs(az) * Math.PI) / 180)).toBeLessThan(NARROW - 0.04);
    }
    // The meteors keep away from the moon.
    const meteors = stage.environment.layers.find((l) => l.type === 'meteors')!.params as unknown as { avoid: { direction: number[] }[] };
    const moon = skyDirection(journey.moon[0], journey.moon[1]);
    expect(moon.dot(new Vector3(...(meteors.avoid[0]!.direction as [number, number, number])))).toBeGreaterThan(0.9999);
  });

  it('has a full moon with a face', () => {
    expect(moonFace(0.9, 0.9)).toBe(0);
    for (let x = -1; x <= 1; x += 0.1) for (let y = -1; y <= 1; y += 0.1) expect(moonFace(x, y)).toBeGreaterThanOrEqual(0);
    expect(moonFace(0.1, -0.7)).toBeGreaterThan(0.8);
    // Lit to its rim on every side, dark where its plains lie.
    for (let a = 0; a < Math.PI * 2; a += 0.2) expect(moonFace(0.97 * Math.cos(a), 0.97 * Math.sin(a))).toBeGreaterThan(0.55);
    expect(moonFace(0.4, 0.1)).toBeLessThan(0.45);
  });

  it('draws the moon round on the screen, where a lens would make an egg of it', () => {
    const at = WEATHER.moon;
    const { positions, count, extra } = starField({ stars: 10, dust: 10, moon: 900 }, { way: { from: [37, -2], to: [8, 46], width: 7.5 }, moonRadius: 2.1, starSize: 1.25 }, at);
    const moon = skyDirection(at[0], at[1]);
    // On the picture of a camera that looks straight ahead: how far the dots reach from the middle of the face, all round.
    const middle = [moon.x / -moon.z, moon.y / -moon.z] as const;
    const reach = new Array<number>(12).fill(0);
    for (let i = 0; i < count; i++) {
      if (extra[i * 4] !== 2) continue;
      const x = positions[i * 3]! / -positions[i * 3 + 2]! - middle[0];
      const y = positions[i * 3 + 1]! / -positions[i * 3 + 2]! - middle[1];
      const k = Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * 12) % 12;
      reach[k] = Math.max(reach[k]!, Math.hypot(x, y));
    }
    expect(Math.max(...reach) / Math.min(...reach)).toBeLessThan(1.05);
    // The plane it lies in: two directions at right angles to each other and to the moon.
    const { away, across, narrow } = moonPlane(moon);
    for (const d of [away.dot(across), away.dot(moon), across.dot(moon)]) expect(Math.abs(d)).toBeLessThan(1e-9);
    expect(narrow).toBeCloseTo(-moon.z);
    expect(moonPlane(new Vector3(0, 0, -1)).narrow).toBe(1);
  });

  it('has no star in front of the moon', () => {
    const at = WEATHER.moon;
    const { positions, count, extra } = starField({ stars: 1500, dust: 800, moon: 300 }, { way: { from: [37, -2], to: [8, 46], width: 7.5 }, moonRadius: 2.1, starSize: 1.25 }, at);
    const moon = skyDirection(at[0], at[1]);
    const d = new Vector3();
    let onMoon = 0;
    for (let i = 0; i < count; i++) {
      d.fromArray(positions, i * 3);
      expect(d.length()).toBeGreaterThan(1450);
      expect(d.length()).toBeLessThan(1520);
      const near = (Math.acos(Math.min(1, d.normalize().dot(moon))) * 180) / Math.PI < 2.1;
      if (extra[i * 4] === 0) expect(near).toBe(false);
      if (extra[i * 4] === 2 && near) onMoon++;
    }
    expect(onMoon).toBeGreaterThan(280);
  });

  it('puts the stars out one after another as the morning comes', () => {
    for (const late of [0, 0.3, 0.7, 1]) {
      expect(starShare(0, late)).toBe(1);
      expect(starShare(1, late)).toBe(0);
      for (let h = 0; h < 1; h += 0.05) expect(starShare(h + 0.05, late)).toBeLessThanOrEqual(starShare(h, late));
    }
    expect(starShare(0.4, 0.9)).toBeGreaterThan(starShare(0.4, 0.2));
  });

  it('turns from the moon’s night to the sun’s morning', () => {
    expect(sunHeight(0, 7.5)).toBeLessThan(0);
    expect(sunHeight(1, 7.5)).toBe(7.5);
    expect([moonShare(0), moonShare(1)]).toEqual([1, 0]);
    const palette = new Palette(HOURS);
    const at = (hour: number) => {
      palette.set(hour);
      return Object.fromEntries(Object.entries(palette.now).map(([k, c]) => [k, c.clone()]));
    };
    const [night, morning] = [at(0), at(1)];
    // Light as the eye takes it.
    const y = (c: Vector3): number => c.x * 0.2126 + c.y * 0.7152 + c.z * 0.0722;
    expect(y(morning.horizon!)).toBeGreaterThan(y(night.horizon!) * 6);
    // Blue then, warm now.
    expect(night.horizon!.z).toBeGreaterThan(night.horizon!.x * 2);
    expect(morning.horizon!.x).toBeGreaterThan(morning.horizon!.z);
    expect(night.snow!.z).toBeGreaterThan(night.snow!.x);
    expect(morning.snow!.x).toBeGreaterThan(morning.snow!.z);
    // No hour jumps to the next.
    let last = at(0);
    for (let h = 0; h <= 1; h += 0.01) {
      const now = at(h);
      for (const k of Object.keys(now)) expect(now[k]!.distanceTo(last[k]!), k).toBeLessThan(0.06);
      last = now;
    }
  });
});
