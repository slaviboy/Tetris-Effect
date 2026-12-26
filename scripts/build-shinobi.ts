/**
 * Builds the ninja of Crane Castle out of the scan of a man in a ninja's clothes ("NINJA - RAW SCAN" by Colin Greenall,
 * CC BY) and recordings of people who run and leap (CMU Graphics Lab Motion Capture Database, free for any use; as BVH
 * files by Bruce Hahne):
 *
 *   node scripts/fetch-sketchfab.ts 2ef1ac9a3fd843ccbee5fb60c0a8f0d0 ninja-scan --source-only
 *   node scripts/build-shinobi.ts
 *
 *     content/stages/crane-castle/models/shinobi.glb    metres, he faces +z, his soles at y = 0; nine bones; clips:
 *         run      one stride on the spot
 *         pass-a   a run along a ridge that ends in a leap: he moves along +z himself
 *         pass-b   the same from another recording, off the other foot
 *     content/stages/crane-castle/textures/shinobi.webp his picture
 *     content/stages/crane-castle/shinobi.json          how long and how far each clip goes, when he takes off
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Accessor, Document, type Node as GltfNode } from '@gltf-transform/core';
import sharp from 'sharp';
import { Matrix4, type Quaternion } from 'three';
import { joined, readScan, ROOT, simpler, writeModel } from './scan.ts';
import { BONES, PARENT, REST, grounded, joinedUp, leaning, looped, lowest, mirrored, onHim, readBvh, sharesOf, strideOf, type BoneName, type Pose } from './shinobi-rig.ts';

const LEVEL = join(ROOT, 'content/stages/crane-castle');
const MOTIONS = join(ROOT, 'assets/external/cmu-mocap');
const FROM = 'https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data';
const TRIANGLES = 14000;
const PICTURE = 1024;
/** Rows of a recording a second, and how many of them are kept. */
const RATE = 120;
const EVERY = 4;
/** They were recorded in a hall with little room: he is in more of a hurry. */
const HURRY = 1.35;
/** How far he leans (radians): his chest when he runs and when he leaps, and how much of it his head takes along. */
const LEAN = { run: 0.42, leap: 0.3, head: 0.1 } as const;
/** What a leap has more than the one in the recording: metres of height, so many times the time in the air, and at least this pace (metres a second). */
const LEAP = { higher: 0.75, longer: 2.7, pace: 5.4 } as const;

async function motion(file: string): Promise<string> {
  const path = join(MOTIONS, `${file}.bvh`);
  if (!existsSync(path)) {
    const answer = await fetch(`${FROM}/0${file.slice(0, 2)}/${file}.bvh`, { headers: { 'User-Agent': 'asset-browser/1.0' } });
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    mkdirSync(MOTIONS, { recursive: true });
    writeFileSync(path, await answer.text());
  }
  return readFileSync(path, 'utf8');
}

/** The longest time with no foot on the ground: the rows of take-off and landing. */
function flight(poses: readonly Pose[]): readonly [off: number, on: number] {
  let [best, from]: [readonly [number, number], number] = [[0, 0], -1];
  poses.forEach((p, i) => {
    if (lowest(p)[0] > 0.05) {
      if (from < 0) from = i;
      if (i - from > best[1] - best[0]) best = [from, i];
    } else from = -1;
  });
  return best;
}

/** The leap higher and longer than anybody could: time in the air is stretched, and an arc laid over the one he made. */
function leapt(poses: readonly Pose[]): { readonly poses: readonly Pose[]; readonly off: number; readonly on: number } {
  const [off, on] = flight(poses);
  const rows = Math.round((on - off) * LEAP.longer);
  const at = (i: number): Pose => {
    const [a, t] = [Math.floor(i), i - Math.floor(i)];
    const [p, q] = [poses[a]!, poses[Math.min(poses.length - 1, a + 1)]!];
    return { hips: p.hips.clone().lerp(q.hips, t), turn: Object.fromEntries(BONES.map((b) => [b, p.turn[b].clone().slerp(q.turn[b], t)])) as Record<BoneName, Quaternion> };
  };
  // He keeps the pace at which he left the ridge, if that was fast enough.
  const pace = Math.max((poses[off]!.hips.z - poses[off - 12]!.hips.z) / 12, LEAP.pace / RATE / HURRY);
  const out: Pose[] = poses.slice(0, off).map((p) => ({ turn: p.turn, hips: p.hips.clone() }));
  for (let k = 0; k <= rows; k++) {
    const p = at(off + (k / rows) * (on - off));
    p.hips.y += LEAP.higher * 4 * (k / rows) * (1 - k / rows);
    p.hips.z = poses[off]!.hips.z + pace * k;
    out.push(p);
  }
  const rest = out.at(-1)!.hips.z - poses[on]!.hips.z;
  for (const p of poses.slice(on + 1)) {
    const hips = p.hips.clone();
    hips.z += rest;
    out.push({ turn: p.turn, hips });
  }
  return { poses: out, off, on: off + rows };
}

/** So many strides one after the other, each where the one before ended. */
function running(stride: { readonly poses: readonly Pose[]; readonly metres: number }, times: number): readonly Pose[] {
  const long = stride.poses.length - 1;
  return Array.from({ length: long * times }, (_, i) => {
    const p = stride.poses[i % long]!;
    const hips = p.hips.clone();
    hips.z += (stride.metres * i) / long;
    return { turn: p.turn, hips };
  });
}

/** The run and then the leap of a recording, joined where the legs stand alike. */
function pass(stride: { readonly poses: readonly Pose[]; readonly metres: number }, leap: readonly Pose[], strides: number, over: number): readonly Pose[] {
  const long = stride.poses.length - 1;
  let [best, off] = [0, Infinity];
  for (let k = 0; k < long; k++) {
    let d = 0;
    for (const j of [0, over / 2, over - 1]) for (const b of ['thigh-l', 'shin-l', 'thigh-r', 'shin-r'] as const) d += stride.poses[(k + Math.floor(j)) % long]!.turn[b].angleTo(leap[Math.floor(j)]!.turn[b]) ** 2;
    if (d < off) [best, off] = [k, d];
  }
  console.log(`  joined at row ${best} of ${long}, off by ${Math.sqrt(off / 12).toFixed(2)} rad`);
  return joinedUp(running(stride, strides + 1).slice(0, long * strides + best + over), leap, over);
}

async function clips(): Promise<{ readonly name: string; readonly poses: readonly Pose[]; readonly metres: number; readonly off?: number; readonly on?: number }[]> {
  const read = async (file: string, lean: number): Promise<readonly Pose[]> => grounded(onHim(readBvh(await motion(file))).map((p) => leaning(p, lean, LEAN.head)));
  const run = await read('09_01', LEAN.run);
  const from = 30;
  const long = strideOf(run, from, 60, 95);
  const stride = looped(run, from, long);
  console.log(`run: ${long} rows, ${stride.metres.toFixed(2)} m, ${((stride.metres / long) * RATE * HURRY).toFixed(2)} m/s`);
  const other = { poses: stride.poses.map(mirrored), metres: stride.metres };
  const passes = [];
  for (const [name, file, first] of [['pass-a', '49_05', 6], ['pass-b', '49_04', 112]] as const) {
    const leap = leapt((await read(file, LEAN.leap)).slice(first));
    // Whichever foot fits better.
    const whole = pass(name === 'pass-a' ? stride : other, leap.poses, 4, 24);
    const before = whole.length - leap.poses.length;
    const [off, on] = [before + leap.off, before + leap.on];
    console.log(`${name}: ${whole.length} rows, takes off at ${off} (${whole[off]!.hips.z.toFixed(2)} m), lands at ${on} (${whole[on]!.hips.z.toFixed(2)} m), highest ${Math.max(...whole.slice(off, on).map((p) => lowest(p)[0])).toFixed(2)} m under his soles`);
    passes.push({ name, poses: whole.slice(0, on + 40), metres: whole[Math.min(whole.length - 1, on + 39)]!.hips.z, off, on });
  }
  return [{ name: 'run', poses: stride.poses, metres: stride.metres }, ...passes];
}

async function build(): Promise<void> {
  const { soup, pictures } = readScan('ninja-scan');
  const whole = joined(soup);
  const less = await simpler(whole, TRIANGLES, 0.01);
  console.log(`ninja: ${whole.index.length / 3} triangles -> ${less.index.length / 3}, off by ${(less.off * 100).toFixed(2)} % of his size`);
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  const picture = join(LEVEL, 'textures/shinobi.webp');
  await sharp(pictures[0]!).resize(PICTURE, PICTURE, { kernel: 'lanczos3' }).removeAlpha().webp({ quality: 88 }).toFile(picture);
  console.log(`${picture}: ${Math.round(statSync(picture).size / 1024)} KB`);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4', array: Float32Array | Uint32Array | Uint8Array, normalized = false): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setNormalized(normalized).setBuffer(buffer);
  const nodes = new Map<BoneName, GltfNode>();
  for (const b of BONES) {
    const [p, over] = [REST[b], PARENT[b]];
    const o = over ? REST[over] : ([0, 0, 0] as const);
    const node = doc.createNode(b).setTranslation([p[0] - o[0], p[1] - o[1], p[2] - o[2]]);
    nodes.set(b, node);
    if (over) nodes.get(over)!.addChild(node);
  }
  const skin = doc.createSkin('shinobi').setSkeleton(nodes.get('hips')!);
  const back = new Float32Array(BONES.length * 16);
  BONES.forEach((b, k) => {
    skin.addJoint(nodes.get(b)!);
    back.set(new Matrix4().makeTranslation(-REST[b][0], -REST[b][1], -REST[b][2]).elements, k * 16);
  });
  skin.setInverseBindMatrices(accessor('MAT4', back));
  const n = less.position.length / 3;
  const [bones, shares] = [new Uint8Array(n * 4), new Uint8Array(n * 4)];
  for (let i = 0; i < n; i++) {
    const own = sharesOf([less.position[i * 3]!, less.position[i * 3 + 1]!, less.position[i * 3 + 2]!]);
    // In 255ths that still add up to a whole.
    const parts = own.map(([, s]) => Math.round(s * 255));
    parts[0]! += 255 - parts.reduce((s, v) => s + v, 0);
    own.forEach(([b], k) => {
      bones[i * 4 + k] = BONES.indexOf(b);
      shares[i * 4 + k] = parts[k]!;
    });
  }
  const mesh = doc.createPrimitive().setMaterial(doc.createMaterial('shinobi').setRoughnessFactor(0.8).setMetallicFactor(0)).setIndices(accessor('SCALAR', less.index))
    .setAttribute('POSITION', accessor('VEC3', less.position)).setAttribute('NORMAL', accessor('VEC3', less.normal)).setAttribute('TEXCOORD_0', accessor('VEC2', less.uv))
    .setAttribute('JOINTS_0', accessor('VEC4', bones)).setAttribute('WEIGHTS_0', accessor('VEC4', shares, true));
  doc.createScene('shinobi').addChild(nodes.get('hips')!).addChild(doc.createNode('shinobi').setMesh(doc.createMesh('shinobi').addPrimitive(mesh)).setSkin(skin));

  const facts: Record<string, { seconds: number; metres: number; off?: number; on?: number; from?: number; to?: number }> = {};
  for (const c of await clips()) {
    const keys: number[] = [];
    for (let i = 0; i < c.poses.length - 1; i += EVERY) keys.push(i);
    keys.push(c.poses.length - 1);
    const times = accessor('SCALAR', Float32Array.from(keys, (i) => i / RATE / HURRY));
    const clip = doc.createAnimation(c.name);
    const add = (b: BoneName, path: 'rotation' | 'translation', values: Float32Array, type: 'VEC3' | 'VEC4'): void => {
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(accessor(type, values)).setInterpolation('LINEAR');
      clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(nodes.get(b)!).setTargetPath(path).setSampler(sampler));
    };
    for (const b of BONES) {
      const over = PARENT[b];
      const values = new Float32Array(keys.length * 4);
      let last: Quaternion | null = null;
      keys.forEach((i, k) => {
        const p = c.poses[i]!;
        const own = over ? p.turn[over].clone().invert().multiply(p.turn[b]) : p.turn[b].clone();
        if (last && last.dot(own) < 0) own.set(-own.x, -own.y, -own.z, -own.w);
        last = own;
        values.set(own.toArray(), k * 4);
      });
      add(b, 'rotation', values, 'VEC4');
    }
    add('hips', 'translation', Float32Array.from(keys.flatMap((i) => c.poses[i]!.hips.toArray())), 'VEC3');
    const second = (row: number): number => Number((row / RATE / HURRY).toFixed(3));
    const metre = (row: number): number => Number(c.poses[row]!.hips.z.toFixed(3));
    facts[c.name] = { seconds: second(c.poses.length - 1), metres: Number(c.metres.toFixed(3)), ...(c.off !== undefined && c.on !== undefined ? { off: second(c.off), on: second(c.on), from: metre(c.off), to: metre(c.on) } : {}) };
    console.log(`clip ${c.name}: ${JSON.stringify(facts[c.name])}`);
  }
  await writeModel(doc, join(LEVEL, 'models/shinobi.glb'), /^(POSITION|NORMAL|TEXCOORD_0)$/);
  writeFileSync(join(LEVEL, 'shinobi.json'), `${JSON.stringify(facts, null, 2)}\n`);
}

await build();
