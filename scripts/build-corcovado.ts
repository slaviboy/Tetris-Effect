/**
 * Builds the summit of Corcovado for the level "Open Arms": the statue of Christ, its terrace, the rock and the
 * wood round it.
 *
 *   node scripts/build-corcovado.ts summit   models/summit.glb: statue, terrace and ground, with the light of the floodlamps, of the terrace's own lamps and of four heights of the sun worked out into every corner; summit.json: where the trees and the lamps stand
 *   node scripts/build-corcovado.ts stuff    models/lamp.glb, and the surfaces: textures/wall.webp, paving.webp, terrace.webp
 *   node scripts/build-corcovado.ts trees    the trees as pictures, as one sees them from a little above
 *
 * The statue is "Cristo Redentor (Rio de Janeiro)" by Miguel Pynto (thingiverse.com/thing:714853; its folder in
 * assets/external says where to get it). The terrace is measured on the city's picture from above, the ground by
 * its laser (`rio-data.ts`). Lamp and stone are Poly Haven's (CC0): `node scripts/fetch-polyhaven.ts street_lamp_01 --res 1k`
 * and `node scripts/fetch-polyhaven-textures.ts stone_brick_wall_001 granite_tile_04 --res 1k --maps Diffuse,nor_gl` fetch them.
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { EXTMeshoptCompression, KHRMeshQuantization, ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Document, NodeIO } from '@gltf-transform/core';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { EYE_EAST, EYE_NORTH, seen, STATUE, SUNRISE, VIEWER, sideOf } from '../content/stages/open-arms/place.ts';
import { along, awayFrom, creased, finer, readStl, terrace, turned, type Place, type Point, type Shape } from './corcovado-shape.ts';
import { halfRoom } from './craft-shape.ts';
import { bounced, Rays, together } from './light.ts';
import { cutOut, leafOf, sheetOfCells, type Cell } from './plant-sheet.ts';
import { above, ground as groundOf, type Grid } from './rio-data.ts';
import { readScan, ROOT, seeded, simpler } from './scan.ts';
import { cardOf } from './tree-cards.ts';

const LEVEL = join(ROOT, 'content/stages/open-arms');
const RAD = Math.PI / 180;
const started = Date.now();
const told = (what: string): void => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${what}`);

// ---------------------------------------------------------------- the plan

/** A place on the picture of the terrace this plan was drawn on (points of five centimetres), on the city's map. */
const plan = (o: readonly Point[]): Point[] => o.map(([x, y]) => [683_444 + x * 0.05, 7_460_710 - y * 0.05]);

const PLATFORM = plan([[470, 500], [478, 466], [494, 438], [522, 398], [552, 350], [584, 312], [612, 300], [640, 300], [640, 243], [700, 236], [838, 240], [940, 308], [1002, 352], [1003, 402], [1002, 488], [965, 518], [940, 556], [900, 612], [850, 680], [788, 738], [770, 752], [715, 752], [612, 740], [612, 684], [525, 618], [498, 592], [478, 552]]);
const STAIRS = plan([[385, 462], [455, 397], [522, 312], [552, 264], [600, 248], [640, 243], [640, 300], [612, 300], [584, 312], [552, 350], [522, 398], [494, 438], [478, 466], [470, 500], [478, 552], [440, 640], [410, 610], [400, 585], [378, 545], [372, 510]]);
const DECK = plan([[1003, 402], [1190, 372], [1193, 350], [1205, 330], [1230, 318], [1345, 297], [1375, 310], [1412, 338], [1420, 345], [1428, 428], [1440, 430], [1436, 455], [1420, 475], [1395, 490], [1250, 502], [1225, 495], [1208, 478], [1200, 458], [1100, 470], [1002, 488]]);
const LOOKOUT = plan([[1420, 345], [1470, 332], [1650, 303], [1680, 300], [1705, 318], [1720, 345], [1712, 375], [1690, 392], [1650, 400], [1428, 428]]);
const PROMENADE = plan([[440, 150], [850, 150], [880, 168], [1022, 262], [1022, 340], [1003, 350], [940, 308], [838, 240], [700, 236], [600, 248], [552, 264], [522, 312], [470, 350], [380, 385], [345, 330], [400, 250]]);

const COPING = { over: 0.07, high: 0.17 } as const;
const TERRACES = [
  { name: 'platform', outline: PLATFORM, floor: STATUE.floor, parapet: { high: 1.1, thick: 0.42 }, coping: COPING, open: [6, 7, 13] },
  { name: 'stairs', outline: STAIRS, floor: STATUE.floor - 1.5, parapet: { high: 1.1, thick: 0.42 }, coping: COPING, open: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
  { name: 'deck', outline: DECK, floor: STATUE.floor - 0.6, parapet: { high: 1.1, thick: 0.42 }, coping: COPING, open: [8, 19] },
  { name: 'lookout', outline: LOOKOUT, floor: STATUE.floor - 1.7, parapet: { high: 1.1, thick: 0.42 }, coping: COPING, open: [9] },
  { name: 'promenade', outline: PROMENADE, floor: STATUE.floor - 4.4, parapet: { high: 1.05, thick: 0.34 }, coping: COPING, open: [4, 5, 6, 7, 8, 9, 10, 11] },
] as const;

/** Its floors as one picture, drawn over the plan: from this corner of it (points of five centimetres), so wide and so high. */
const FLOORS = { left: 340, top: 140, wide: 1400, high: 640 } as const;

/** Lamps of the terrace, a step inside its parapets, and how high over the floor their light is. */
const LAMPS = plan([[706, 256], [834, 259], [984, 494], [872, 628], [612, 700], [498, 516], [1112, 402], [1240, 338], [1368, 329], [1520, 343], [1690, 326], [1572, 393], [1392, 472], [1246, 484], [1080, 456], [862, 170], [1005, 268], [700, 164], [548, 164], [416, 262]]);
const POST = { high: 3.3, power: 6 } as const;

/** The statue's floodlamps, in metres from the middle of its foot: ahead of it, to its left, up; what they are aimed at (metres up); how wide their beam is (degrees) and how strong; which group they belong to. */
const FLOODS = [
  { group: 0, at: [47, 5, 2.4], aim: 24, wide: 21, power: 700 },
  { group: 0, at: [44, -9, 2.4], aim: 26, wide: 21, power: 1700 },
  { group: 0, at: [17, 11.5, 0.6], aim: 21, wide: 26, power: 150 },
  { group: 0, at: [17, -11.5, 0.6], aim: 21, wide: 26, power: 400 },
  { group: 1, at: [4, 15.5, 1], aim: 26, wide: 27, power: 230 },
  { group: 1, at: [1, -13.5, 1], aim: 26, wide: 27, power: 520 },
  { group: 2, at: [-12, 7, 0.6], aim: 24, wide: 28, power: 430 },
  { group: 2, at: [-12, -7, 0.6], aim: 24, wide: 28, power: 430 },
] as const;

/** The heights of the sun its shadows are worked out for (degrees). */
const SUNS = [1.2, 6.5, 13, 21] as const;

/** How much light a full byte stands for (the lights are kept as the root of their share of it). */
const FULL = 2.5;

// ---------------------------------------------------------------- the ground

/** The ground round the summit, as the laser found it, without what the terrace adds to it. */
async function groundHere(): Promise<(east: number, north: number) => number> {
  const res = 1;
  const reach = 300;
  const grid: Grid = { west: Math.floor(EYE_EAST) - reach, north: Math.floor(EYE_NORTH) + reach, res, wide: 2 * reach, high: 2 * reach };
  const raw = await groundOf(grid);
  // Near its walls the terrace stands in the measured ground as a hump: there the lowest place within a few metres counts.
  const own = raw.slice();
  const round = 7;
  for (let j = 0; j < grid.high; j++)
    for (let i = 0; i < grid.wide; i++) {
      const [e, n] = [grid.west + (i + 0.5) * res, grid.north - (j + 0.5) * res];
      const near = Math.min(...TERRACES.map((t) => awayFrom(t.outline, e, n)));
      if (near > 9) continue;
      let low = Infinity;
      for (let b = -round; b <= round; b++)
        for (let a = -round; a <= round; a++) {
          if (a * a + b * b > round * round) continue;
          const [x, y] = [Math.min(grid.wide - 1, Math.max(0, i + a)), Math.min(grid.high - 1, Math.max(0, j + b))];
          low = Math.min(low, raw[y * grid.wide + x]!);
        }
      const t = Math.min(1, near / 9);
      own[j * grid.wide + i] = low * (1 - t) + raw[j * grid.wide + i]! * t;
    }
  return (east, north) => {
    const [x, y] = [(east - grid.west) / res - 0.5, (grid.north - north) / res - 0.5];
    const [i, j] = [Math.min(grid.wide - 2, Math.max(0, Math.floor(x))), Math.min(grid.high - 2, Math.max(0, Math.floor(y)))];
    const [a, b] = [Math.min(1, Math.max(0, x - i)), Math.min(1, Math.max(0, y - j))];
    const at = (p: number, q: number): number => own[(j + q) * grid.wide + i + p]!;
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
}

/** Metres from the eye to where the ground's model ends and the picture of the city goes on. */
const EDGE = 262;

/** The ground as a fan round the viewer, close where it is looked at. */
function groundShape(high: (east: number, north: number) => number): Shape {
  const sides: number[] = [];
  for (let s = -180; s < 180; s += Math.abs(s) < 57 ? 1.4 : 6) sides.push(s);
  sides.push(180);
  const aways: number[] = [];
  for (let d = 24; d < EDGE; d *= 1.045) aways.push(d);
  aways.push(EDGE);
  const [position, normal, index]: [number[], number[], number[]] = [[], [], []];
  const at = (side: number, away: number): readonly [number, number] => {
    const c = (side + 200) * RAD;
    return [EYE_EAST + Math.sin(c) * away, EYE_NORTH + Math.cos(c) * away];
  };
  for (const s of sides)
    for (const d of aways) {
      const [e, n] = at(s, d);
      position.push(...seen(e, n, high(e, n)));
      const [gx, gy] = [(high(e + 1.5, n) - high(e - 1.5, n)) / 3, (high(e, n + 1.5) - high(e, n - 1.5)) / 3];
      const long = Math.hypot(gx, gy, 1);
      normal.push(...turnedIn([-gx / long, -gy / long, 1 / long]));
    }
  const many = aways.length;
  for (let i = 0; i < sides.length - 1; i++)
    for (let j = 0; j < many - 1; j++) {
      const k = i * many + j;
      index.push(k, k + many, k + 1, k + 1, k + many, k + many + 1);
    }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), index: Uint32Array.from(index) };
}

/** A direction (east, north, up) in the axes of the viewer. */
function turnedIn([e, n, u]: Place): Place {
  const b = 200 * RAD;
  return [e * Math.cos(b) - n * Math.sin(b), u, -(e * Math.sin(b) + n * Math.cos(b))];
}

/** Loose faces on the map, put in the viewer's place. */
function placed(faces: Float64Array): Float32Array {
  const out = new Float32Array(faces.length);
  for (let i = 0; i < faces.length; i += 3) out.set(seen(faces[i]!, faces[i + 1]!, faces[i + 2]!), i);
  return out;
}

// ---------------------------------------------------------------- the statue

/** The middle of the statue's foot, and its own axes, as the viewer sees them: ahead of it, to its left. */
const FOOT = seen(STATUE.east, STATUE.north, STATUE.floor);
const AHEAD = turnedIn([Math.sin(STATUE.faces * RAD), Math.cos(STATUE.faces * RAD), 0]);
const LEFT = turnedIn([-Math.cos(STATUE.faces * RAD), Math.sin(STATUE.faces * RAD), 0]);
const ofStatue = (ahead: number, left: number, up: number): Place => [FOOT[0] + AHEAD[0] * ahead + LEFT[0] * left, FOOT[1] + up, FOOT[2] + AHEAD[2] * ahead + LEFT[2] * left];
/** Up to here (metres over the floor) it is the pedestal. */
const PEDESTAL = 7.12;

async function statueShape(): Promise<{ readonly whole: Shape; readonly shown: Shape }> {
  const file = join(ROOT, 'assets/external/thingiverse/cristo-redentor/CristoRio.stl');
  const faces = readStl(readFileSync(file, 'latin1'));
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < faces.length; i++) [low[i % 3], high[i % 3]] = [Math.min(low[i % 3]!, faces[i]!), Math.max(high[i % 3]!, faces[i]!)];
  const metre = STATUE.tall / (high[2]! - low[2]!);
  // In the file it looks along x, its left arm along y; its pedestal's middle is the middle of its lowest corners.
  let [mx, my, m] = [0, 0, 0];
  for (let i = 0; i < faces.length; i += 3) if (faces[i + 2]! < low[2]! + 1) [mx, my, m] = [mx + faces[i]!, my + faces[i + 1]!, m + 1];
  const stands = new Float32Array(faces.length);
  for (let i = 0; i < faces.length; i += 3) stands.set(ofStatue((faces[i]! - mx / m) * metre, (faces[i + 1]! - my / m) * metre, (faces[i + 2]! - low[2]!) * metre), i);
  const whole = creased(stands, 2e-3, 38 * RAD);
  told(`  statue: ${whole.index.length / 3} faces, ${metre.toFixed(4)} m a unit, arms ${((high[1]! - low[1]!) * metre).toFixed(1)} m`);
  const less = await simpler({ ...whole, uv: new Float32Array((whole.position.length / 3) * 2) }, 130_000, 0.004, [0.3, 0]);
  const shown = finer(less, 0.9);
  told(`  ${less.index.length / 3} faces are left (${(less.off * 100).toFixed(3)} % off), ${shown.position.length / 3} corners for the light`);
  return { whole, shown };
}

// ---------------------------------------------------------------- the light

interface Piece {
  readonly name: string;
  readonly shape: Shape;
  /** What it gives back of the light: its own colour, place by place. */
  readonly colour: (at: Place, n: Place) => Place;
  /** Whether the lamps that are aimed at the statue can reach it directly. */
  readonly flooded: boolean;
  /** Where on the picture of its surface a corner lies: metres along a wall and up, or a place on the picture of the floors. */
  readonly laid?: (at: Place) => Point;
}

const mixed = (a: Place, b: Place, t: number): Place => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

async function summit(): Promise<void> {
  const high = await groundHere();
  told('ground of the summit');
  const { whole, shown } = await statueShape();
  const foot = (e: number, n: number): number => high(e, n) - 1.6;
  const pieces: Piece[] = [];
  const SOAPSTONE: Place = [0.6, 0.58, 0.5];
  const GRANITE: Place = [0.37, 0.335, 0.275];
  pieces.push({
    name: 'statue',
    shape: shown,
    flooded: true,
    colour: (at) => (at[1] - FOOT[1] < PEDESTAL ? [0.42, 0.395, 0.35] : SOAPSTONE),
  });
  for (const t of TERRACES) {
    const { floor, walls, coping } = terrace({ ...t, foot });
    const round = turned(t.outline) > 0 ? t.outline : [...t.outline].reverse();
    pieces.push({ name: `${t.name} floor`, shape: finer(creased(placed(floor), 1e-3, 0.5), 1.4), flooded: false, colour: () => (t.name === 'promenade' ? [0.27, 0.205, 0.165] : [0.38, 0.35, 0.29]), laid: (at) => {
      const [e, n] = onMap(at);
      return [((e - 683_444) / 0.05 - FLOORS.left) / FLOORS.wide, ((7_460_710 - n) / 0.05 - FLOORS.top) / FLOORS.high];
    } });
    pieces.push({ name: `${t.name} walls`, shape: finer(creased(placed(walls), 1e-3, 0.4), 1.1), flooded: false, colour: () => GRANITE, laid: (at) => [along(round, ...onMap(at)), at[1]] });
    pieces.push({ name: `${t.name} coping`, shape: finer(creased(placed(coping), 1e-3, 0.4), 1.6), flooded: false, colour: () => [0.5, 0.47, 0.4] });
  }
  const picture = await earthColours();
  pieces.push({ name: 'ground', shape: groundShape(high), flooded: false, colour: (at) => picture(at) });

  const all = together([whole, ...pieces.slice(1).map((p) => p.shape)]);
  const rays = new Rays(all);
  told(`${all.index.length / 3} faces stand in the light's way`);
  const floods = FLOODS.map((o) => ({ ...o, place: ofStatue(o.at[0], o.at[1], o.at[2]), to: ofStatue(0, 0, o.aim) }));
  const posts = LAMPS.map(([e, n]) => {
    const floor = Math.max(...TERRACES.filter((t) => awayFrom(t.outline, e, n) < 0.8).map((t) => t.floor), high(e, n));
    return seen(e, n, floor + POST.high);
  });
  /** Light of the floodlamps (three groups) and of the posts, straight from them. */
  const straight = (s: Shape, aimed: boolean): Float32Array => {
    const many = s.position.length / 3;
    const out = new Float32Array(many * 4);
    for (let i = 0; i < many; i++) {
      const [nx, ny, nz] = [s.normal[i * 3]!, s.normal[i * 3 + 1]!, s.normal[i * 3 + 2]!];
      const [x, y, z] = [s.position[i * 3]! + nx * 0.03, s.position[i * 3 + 1]! + ny * 0.03, s.position[i * 3 + 2]! + nz * 0.03];
      const from = (p: Place, size: number, strength: (dx: number, dy: number, dz: number, d: number) => number): number => {
        let sum = 0;
        const looks = 4;
        for (let k = 0; k < looks; k++) {
          const turn = (k * 2.4 + i * 0.7) % (2 * Math.PI);
          const [lx, ly, lz] = [p[0] + Math.cos(turn) * size - x, p[1] + Math.sin(turn * 1.7) * size - y, p[2] + Math.sin(turn) * size - z];
          const d = Math.hypot(lx, ly, lz);
          const cos = (lx * nx + ly * ny + lz * nz) / d;
          if (cos <= 0) continue;
          const power = strength(-lx / d, -ly / d, -lz / d, d);
          if (power < 1e-3 || rays.blocked(x, y, z, lx / d, ly / d, lz / d, d - 0.1)) continue;
          sum += (cos * power) / Math.max(1, d * d);
        }
        return sum / looks;
      };
      if (aimed)
        for (const o of floods) {
          const [ax, ay, az] = [o.to[0] - o.place[0], o.to[1] - o.place[1], o.to[2] - o.place[2]];
          const long = Math.hypot(ax, ay, az);
          out[i * 4 + o.group] = out[i * 4 + o.group]! + from(o.place, 0.5, (dx, dy, dz) => o.power * Math.exp(-((Math.acos(Math.min(1, (dx * ax + dy * ay + dz * az) / long)) / (o.wide * RAD)) ** 2)));
        }
      for (const p of posts) {
        if ((p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2 > 38 ** 2) continue;
        out[i * 4 + 3] = out[i * 4 + 3]! + from(p, 0.15, () => POST.power);
      }
    }
    return out;
  };
  const lit = pieces.map((p) => straight(p.shape, p.flooded));
  told('light of the lamps');
  // What the lit statue and the lit floor throw on.
  const scene = together(pieces.map((p) => p.shape));
  const sceneRays = new Rays(scene);
  const [light, albedo] = [new Float32Array((scene.position.length / 3) * 4), new Float32Array(scene.position.length / 3)];
  pieces.forEach((p, k) => {
    light.set(lit[k]!, scene.from[k]! * 4);
    const many = p.shape.position.length / 3;
    for (let i = 0; i < many; i++) albedo[scene.from[k]! + i] = p.colour([p.shape.position[i * 3]!, p.shape.position[i * 3 + 1]!, p.shape.position[i * 3 + 2]!], [0, 1, 0])[1];
  });
  pieces.forEach((p, k) => {
    const more = bounced(p.shape, { mesh: scene, rays: sceneRays, light, albedo }, { groups: 4, rays: p.name === 'statue' ? 24 : 96, off: 0.03, far: 160 });
    for (let i = 0; i < more.length; i++) lit[k]![i]! += more[i]!;
  });
  told('light thrown on');

  const doc = new Document();
  const [buffer, stage] = [doc.createBuffer(), doc.createScene()];
  const ways = halfRoom(64);
  let top = 0;
  for (const [k, p] of pieces.entries()) {
    const { position, normal, index } = p.shape;
    const many = position.length / 3;
    const [lights, suns, colours] = [new Uint8Array(many * 4), new Uint8Array(many * 4), new Uint8Array(many * 4)];
    for (let i = 0; i < many; i++) {
      const [n, at] = [[normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!], [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!]] as unknown as [Place, Place];
      const [x, y, z] = [at[0] + n[0] * 0.03, at[1] + n[1] * 0.03, at[2] + n[2] * 0.03];
      for (let g = 0; g < 4; g++) {
        top = Math.max(top, lit[k]![i * 4 + g]!);
        lights[i * 4 + g] = Math.round(255 * Math.sqrt(Math.min(1, lit[k]![i * 4 + g]! / FULL)));
      }
      SUNS.forEach((up, s) => {
        let clear = 0;
        const looks = 5;
        for (let r = 0; r < looks; r++) {
          const [a, h] = [(sideOf(SUNRISE) + [0, 1.6, -1.6, 0.6, -0.6][r]!) * RAD, (up + [0, 0.7, -0.7, -1.4, 1.4][r]!) * RAD];
          const [dx, dy, dz] = [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
          if (!rays.blocked(x, y, z, dx, dy || 1e-9, dz, 400)) clear++;
        }
        suns[i * 4 + s] = Math.round((255 * clear) / looks);
      });
      let open = 0;
      for (let r = 0; r < ways.length / 3; r++) if (!rays.blocked(x, y, z, ...inRoom(n, ways, r), 60)) open++;
      const c = p.colour(at, n);
      colours.set([...c.map((v) => Math.round(255 * Math.min(1, Math.sqrt(v)))), Math.round((255 * open) / (ways.length / 3))], i * 4);
    }
    const values = (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', array: Float32Array | Uint32Array | Uint8Array, share = false) => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setNormalized(share).setBuffer(buffer);
    const laid = p.laid && Float32Array.from({ length: many * 2 }, (_, i) => p.laid!([position[(i >> 1) * 3]!, position[(i >> 1) * 3 + 1]!, position[(i >> 1) * 3 + 2]!])[i % 2]!);
    const mesh = doc.createPrimitive().setIndices(values('SCALAR', index)).setAttribute('POSITION', values('VEC3', position)).setAttribute('NORMAL', values('VEC3', normal)).setAttribute('_LIGHT', values('VEC4', lights, true)).setAttribute('_SUNS', values('VEC4', suns, true)).setAttribute('_PAINT', values('VEC4', colours, true));
    if (laid) mesh.setAttribute('TEXCOORD_0', values('VEC2', laid));
    stage.addChild(doc.createNode(p.name).setMesh(doc.createMesh(p.name).addPrimitive(mesh)));
    told(`  ${p.name}: ${many} corners, ${index.length / 3} faces`);
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, pattern: /^(POSITION|NORMAL)$/ }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const out = join(LEVEL, 'models/summit.glb');
  mkdirSync(join(LEVEL, 'models'), { recursive: true });
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
  told(`summit.glb: ${(statSync(out).size / 1e6).toFixed(2)} MB; the brightest place ${top.toFixed(2)}`);
  await wood(high, posts, floods.map((o) => o.place));
}

/** A direction of the half room over a surface that faces `n`. */
function inRoom(n: Place, ways: Float32Array, r: number): Place {
  const s = n[2] >= 0 ? 1 : -1;
  const a = -1 / (s + n[2]);
  const b = n[0] * n[1] * a;
  const [t, o] = [[1 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]] as const;
  const [u, up, w] = [ways[r * 3]!, ways[r * 3 + 1]!, ways[r * 3 + 2]!];
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) out[c] = t[c]! * u + n[c]! * up + o[c]! * w || 1e-9;
  return out;
}

/** The place on the map that lies at a place seen from the eye. */
function onMap([x, , z]: Place): Point {
  const b = 200 * RAD;
  return [EYE_EAST + x * Math.cos(b) - z * Math.sin(b), EYE_NORTH - x * Math.sin(b) - z * Math.cos(b)];
}

/** Colour of the ground from the picture from above, dark under trees. */
async function earthColours(): Promise<(at: Place) => Place> {
  const grid: Grid = { west: Math.floor(EYE_EAST) - 280, north: Math.floor(EYE_NORTH) + 280, res: 1, wide: 560, high: 560 };
  const photo = await above(grid);
  const light = (v: number): number => (v / 255) ** 2.2;
  return (at) => {
    const [e, n] = onMap(at);
    const [i, j] = [Math.min(grid.wide - 1, Math.max(0, Math.floor(e - grid.west))), Math.min(grid.high - 1, Math.max(0, Math.floor(grid.north - n)))];
    const k = (j * grid.wide + i) * 3;
    const [r, g, b] = [light(photo[k]!), light(photo[k + 1]!), light(photo[k + 2]!)];
    const sum = r + g + b + 0.02;
    // Its hue, on earth as dark as it is under leaves.
    const own: Place = [(r / sum) * 0.26, (g / sum) * 0.24, (b / sum) * 0.2];
    return mixed(own, [0.055, 0.062, 0.03], 0.45);
  };
}

// ---------------------------------------------------------------- the wood

/** Which trees grow here, how high they may stand (metres), and how many of ten they are. */
const KINDS = [
  { scan: 'orchid-tree-40', tall: [6, 9.5], share: 3 },
  { scan: 'fig-tree-2', tall: [5.5, 9], share: 2 },
  { scan: 'frangipani-45', tall: [4.5, 7], share: 1.5 },
  // Without its lemons and blossoms it is a dense round crown like many in this wood.
  { scan: 'lemon-tree-1', tall: [6, 9.5], share: 2.2, without: /^(Lemon|Citrus_fl)/ },
  { scan: 'bamboo-palm-10', tall: [3.5, 5.5], share: 0.8 },
  { scan: 'royal-palm-5', tall: [11, 16], share: 0.35 },
  { scan: 'flame-tree-16', tall: [7, 9], share: 0.12 },
] as const;

/** Where the trees stand: eight numbers each (`summit.json`): the foot as the viewer sees it, how tall, which picture (and whether it is turned over), and the light of statue and lamps that finds it. */
async function wood(high: (east: number, north: number) => number, posts: readonly Place[], floods: readonly Place[]): Promise<void> {
  const grid: Grid = { west: Math.floor(EYE_EAST) - 280, north: Math.floor(EYE_NORTH) + 280, res: 1, wide: 560, high: 560 };
  const photo = await above(grid);
  const rand = seeded(41);
  const stands: { e: number; n: number; r: number }[] = [];
  const list: number[] = [];
  const total = KINDS.reduce((s, k) => s + k.share, 0);
  for (let tries = 0; tries < 60_000 && stands.length < 900; tries++) {
    const [side, away] = [(rand() * 2 - 1) * 62, 48 + (EDGE - 8 - 48) * rand() ** 0.8];
    const c = (side + 200) * RAD;
    const [e, n] = [EYE_EAST + Math.sin(c) * away, EYE_NORTH + Math.cos(c) * away];
    const near = Math.min(...TERRACES.map((t) => awayFrom(t.outline, e, n)));
    if (near < 2.6) continue;
    const k = (Math.floor(grid.north - n) * grid.wide + Math.floor(e - grid.west)) * 3;
    const [r, g, b] = [photo[k]!, photo[k + 1]!, photo[k + 2]!];
    if (!(g >= r * 0.93 && g > b * 1.02) && r + g + b > 120) continue;
    const foot = high(e, n);
    const y = foot - VIEWER.high;
    // Nothing of it would be seen under the lower edge of the picture.
    if ((y + 10) / away < -0.5) continue;
    let pick = rand() * total;
    const kind = Math.max(0, KINDS.findIndex((o) => (pick -= o.share) < 0));
    const o = KINDS[kind]!;
    let tall = o.tall[0] + (o.tall[1] - o.tall[0]) * rand();
    // Before the terrace they are kept low enough to look over.
    const line = STATUE.floor - 1.2 - foot;
    if (near < 34 && away < 105 && tall > line) {
      if (line < 3.2) continue;
      tall = Math.min(tall, line);
    }
    const wide = tall * (kind === 5 ? 0.22 : 0.42);
    if (stands.some((s) => Math.hypot(s.e - e, s.n - n) < (s.r + wide) * 0.72)) continue;
    stands.push({ e, n, r: wide });
    const at = seen(e, n, foot);
    const crown: Place = [at[0], at[1] + tall * 0.75, at[2]];
    const from = (p: Place, power: number): number => power / Math.max(4, (p[0] - crown[0]) ** 2 + (p[1] - crown[1]) ** 2 + (p[2] - crown[2]) ** 2);
    const flood = [8, 16, 24, 32].reduce((s, up) => s + from(ofStatue(1, 0, up), 40), 0) + floods.reduce((s, p) => s + from(p, 1.5), 0);
    const lamp = posts.reduce((s, p) => s + from(p, POST.power * 0.8), 0);
    list.push(...[at[0], at[1], at[2], tall].map((v) => Math.round(v * 100) / 100), kind, rand() < 0.5 ? 1 : 0, Math.round(flood * 1000) / 1000, Math.round(lamp * 1000) / 1000);
  }
  const lamps = posts.flatMap(([x, y, z]) => [x, y - POST.high, z].map((v) => Math.round(v * 100) / 100));
  writeFileSync(join(LEVEL, 'summit.json'), `${JSON.stringify({ lamps, trees: list })}\n`);
  told(`${stands.length} trees: ${KINDS.map((k, i) => `${k.scan} ${list.filter((v, j) => j % 8 === 4 && v === i).length}`).join(', ')}`);
}

/** Points a metre of a tree that is one metre high in the picture, the size of a cell, and how far from above one looks at it (degrees). */
const SHEET = { cell: 512, below: 0.02, tilt: 15 } as const;

async function trees(): Promise<void> {
  const cells: Cell[] = [];
  const facts: number[][] = [];
  for (const [k, kind] of KINDS.entries()) {
    const { soup: all, pictures, material, materials } = readScan(kind.scan);
    const stays = [...material.keys()].filter((t) => !('without' in kind && kind.without.test(materials[material[t]!]!)));
    const soup = { ...all, index: Uint32Array.from(stays.flatMap((t) => [...all.index.subarray(t * 3, t * 3 + 3)])), picture: Uint8Array.from(stays, (t) => all.picture[t]!) };
    const p = soup.position;
    let [low, top] = [Infinity, -Infinity];
    for (let i = 1; i < p.length; i += 3) [low, top] = [Math.min(low, p[i]!), Math.max(top, p[i]!)];
    let [fx, fz, n] = [0, 0, 0];
    for (let t = 0; t < soup.index.length; t += 3) {
      const i = soup.index[t]! * 3;
      if (p[i + 1]! < 0.15 || p[i + 1]! > 0.6) continue;
      [fx, fz, n] = [fx + p[i]!, fz + p[i + 2]!, n + 1];
    }
    // Leant towards the viewer as one sees it from above.
    const [c, s] = [Math.cos(SHEET.tilt * RAD), Math.sin(SHEET.tilt * RAD)];
    const lean = (v: Float32Array, move: boolean): Float32Array => {
      const out = new Float32Array(v.length);
      for (let i = 0; i < v.length; i += 3) {
        const [x, y, z] = [v[i]! - (move ? fx / n : 0), v[i + 1]!, v[i + 2]! - (move ? fz / n : 0)];
        out.set([x, y * c - z * s, y * s + z * c], i);
      }
      return out;
    };
    const position = lean(p, true);
    let [reach, up, down] = [0, 0, 0];
    for (let i = 0; i < position.length; i += 3) [reach, up, down] = [Math.max(reach, Math.abs(position[i]!)), Math.max(up, position[i + 1]!), Math.min(down, position[i + 1]!)];
    // As large as its cell allows.
    const scale = Math.min((SHEET.cell / 2 - 4) / reach, (SHEET.cell - 8) / (up - down));
    const below = -down + 3 / scale;
    const card = cardOf({ position, normal: lean(soup.normal, false), uv: soup.uv, index: soup.index, wood: Uint8Array.from(soup.picture) }, await cutOut(pictures, 512), { wide: SHEET.cell, high: SHEET.cell, scale, below, fine: 3 });
    cells.push({ card, x: k * SHEET.cell, y: 0, leaf: leafOf(card, 0.4, 0.2) });
    // Its cell in parts of the tree's height: how wide, how much of it lies under the foot.
    facts.push([SHEET.cell / scale / (top - low), below / (top - low)].map((v) => Math.round(v * 1e4) / 1e4));
    told(`${kind.scan}: ${soup.index.length / 3} faces, ${materials.join(', ').slice(0, 70)}, ${(top - low).toFixed(1)} m high, ${(100 * card.cover.reduce((a, v) => a + v, 0) / card.cover.length).toFixed(0)} % covered`);
  }
  const wide = SHEET.cell * KINDS.length;
  const { paint, facing } = sheetOfCells(cells, wide, SHEET.cell);
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  for (const [px, channels, name] of [[paint, 4, 'wood'], [facing, 3, 'wood-facing']] as const) {
    const file = join(LEVEL, 'textures', `${name}.webp`);
    await sharp(px, { raw: { width: wide, height: SHEET.cell, channels } }).webp({ quality: 82, alphaQuality: 90, effort: 6, exact: true, smartSubsample: true }).toFile(file);
    told(`${basename(file)}: ${wide} x ${SHEET.cell}, ${Math.round(statSync(file).size / 1024)} KB`);
  }
  const look = join(ROOT, 'test-results/rio');
  mkdirSync(look, { recursive: true });
  await sharp({ create: { width: wide, height: SHEET.cell, channels: 3, background: '#5a6a90' } }).composite([{ input: await sharp(paint, { raw: { width: wide, height: SHEET.cell, channels: 4 } }).png().toBuffer() }]).jpeg({ quality: 88 }).toFile(join(look, 'wood.jpg'));
  console.log(`CELLS = ${JSON.stringify(facts)}`);
}

// ---------------------------------------------------------------- lamp and stone

const HAVEN = join(ROOT, 'assets/external/polyhaven');

/** The cast-iron lamp with fewer faces: its iron, its panes, its bulb. */
async function lamp(): Promise<void> {
  const from = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(HAVEN, 'street_lamp_01/street_lamp_01_1k.gltf'));
  const doc = new Document();
  const [buffer, stage] = [doc.createBuffer(), doc.createScene()];
  for (const p of from.getRoot().listMeshes()[0]!.listPrimitives()) {
    const its = p.getMaterial()!.getName();
    const name = its.endsWith('glass') ? 'glass' : its.endsWith('bulb') ? 'bulb' : 'iron';
    const whole = { position: Float32Array.from(p.getAttribute('POSITION')!.getArray()!), normal: Float32Array.from(p.getAttribute('NORMAL')!.getArray()!), uv: new Float32Array(p.getAttribute('POSITION')!.getCount() * 2), index: Uint32Array.from(p.getIndices()!.getArray()!) };
    // Corners that lie in one place are one: only what hangs together can be made simpler.
    const loose = Float32Array.from({ length: whole.index.length * 3 }, (_, i) => whole.position[whole.index[Math.floor(i / 3)]! * 3 + (i % 3)]!);
    const own = name === 'iron' ? creased(loose, 2e-4, 40 * RAD) : whole;
    const less = name === 'iron' ? await simpler({ ...own, uv: new Float32Array((own.position.length / 3) * 2) }, 2600, 0.02, [0.12, 0]) : own;
    const values = (type: 'SCALAR' | 'VEC3', array: Float32Array | Uint32Array) => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
    const mesh = doc.createPrimitive().setIndices(values('SCALAR', less.index)).setAttribute('POSITION', values('VEC3', less.position)).setAttribute('NORMAL', values('VEC3', less.normal)).setMaterial(doc.createMaterial(name).setBaseColorFactor(name === 'iron' ? [0.03, 0.032, 0.034, 1] : [1, 1, 1, 1]));
    stage.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(mesh)));
    told(`  ${name}: ${whole.index.length / 3} faces, ${less.index.length / 3} are left`);
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 13, quantizeNormal: 8 }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const out = join(LEVEL, 'models/lamp.glb');
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
  told(`lamp.glb: ${Math.round(statSync(out).size / 1024)} KB`);
}

/** Surfaces as three greys: how bright a point is beside the middle of its surface, and how it leans, to the right and up. */
async function surfaces(): Promise<void> {
  const size = 256;
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  for (const [id, name] of [['stone_brick_wall_001', 'wall'], ['granite_tile_04', 'paving']] as const) {
    const read = (map: string): Promise<Buffer> => sharp(join(HAVEN, id, `${id}_${map}_1k.jpg`)).resize(size, size, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
    const [paint, lean] = await Promise.all([read('diffuse'), read('nor_gl')]);
    const grey = Float32Array.from({ length: size * size }, (_, i) => 0.2126 * (paint[i * 3]! / 255) ** 2.2 + 0.7152 * (paint[i * 3 + 1]! / 255) ** 2.2 + 0.0722 * (paint[i * 3 + 2]! / 255) ** 2.2);
    const middle = grey.reduce((a, v) => a + v, 0) / grey.length;
    const px = new Uint8Array(size * size * 3);
    for (let i = 0; i < size * size; i++) px.set([Math.round(255 * Math.min(1, grey[i]! / middle / 2)), lean[i * 3]!, lean[i * 3 + 1]!], i * 3);
    const file = join(LEVEL, 'textures', `${name}.webp`);
    await sharp(px, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88, effort: 6, smartSubsample: true }).toFile(file);
    told(`${name}.webp: ${Math.round(statSync(file).size / 1024)} KB`);
  }
  // The floors over their plan: granite, the dark band that leads to the statue, brown paving below.
  const shape = (o: readonly Point[]): string => o.map(([e, n]) => `${((e - 683_444) / 0.05 - FLOORS.left).toFixed(1)},${((7_460_710 - n) / 0.05 - FLOORS.top).toFixed(1)}`).join(' ');
  const band = plan([[390, 510], [610, 480], [1000, 436], [1395, 352], [1418, 410], [1000, 482], [610, 545], [400, 568]]);
  const ring = plan([[622, 440], [668, 395], [748, 388], [806, 422], [818, 520], [772, 580], [690, 590], [630, 545]]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FLOORS.wide}" height="${FLOORS.high}"><rect width="100%" height="100%" fill="#a59d90"/><polygon points="${shape(PROMENADE)}" fill="#8a7466"/>${[PLATFORM, STAIRS, DECK, LOOKOUT].map((o) => `<polygon points="${shape(o)}" fill="#a59d90"/>`).join('')}<polygon points="${shape(band)}" fill="#54555a"/><polygon points="${shape(ring)}" fill="#4a4b50"/></svg>`;
  const file = join(LEVEL, 'textures/terrace.webp');
  await sharp(Buffer.from(svg)).removeAlpha().webp({ quality: 86, effort: 6, smartSubsample: true }).toFile(file);
  told(`terrace.webp: ${Math.round(statSync(file).size / 1024)} KB`);
}

const stuff = async (): Promise<void> => {
  await lamp();
  await surfaces();
};

const steps: Record<string, () => Promise<void>> = { summit, stuff, trees };
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (wanted.length === 0 || wanted.some((s) => !(s in steps))) {
  console.error(`node scripts/build-corcovado.ts ${Object.keys(steps).join(' | ')}`);
  process.exit(1);
}
for (const step of wanted) await steps[step]!();
