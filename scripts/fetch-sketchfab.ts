/**
 * Downloads a Sketchfab model through Sketchfab's official download API and prepares it for the
 * game. Sketchfab requires a (free) account for downloads, so this needs the owner's personal API
 * token (Sketchfab > Settings > Password & API): SKETCHFAB_TOKEN, as an environment variable or in
 * the git-ignored .env.local of the project folder. The token is only sent to api.sketchfab.com.
 *
 * Only models whose licence allows use in the game are accepted: CC0, CC BY or CC BY-SA (the
 * attribution is recorded; NonCommercial and NoDerivatives licences are refused).
 *
 *   node scripts/fetch-sketchfab.ts <uid> <name> [--max-texture 1024] [--max-triangles 60000] [--clips <a,b,...>] [--drop-tracks <node,...>] [--rest-pose <clip>]
 *     [--keep <box;box>] [--drop <box;box>] [--pale 0.08] [--lift 0.3] [--pieces 1] [--stand] [--paint <material=#rrggbb,...>]
 *     [--nearest <point;…|point;…>] [--without <material,...>] [--cards <material,...>] [--rough <material=0..1,...>] [--pane <box;box>] [--straighten <point;point;...>] [--shorten <behind,share>] [--far <triangles>] [--as <name>]
 *   node scripts/fetch-sketchfab.ts <uid> <name> --zip <downloaded glTF zip> [--source-only]
 *
 * With --zip, a glTF archive the owner downloaded from the model's page is used instead of the API
 * download (no token needed); the licence and author still come from Sketchfab's public metadata.
 * A model that lies in assets/external/sketchfab/<name>/ already, archive and source.json, is taken
 * from there: cutting it anew asks Sketchfab nothing and keeps the day it was downloaded.
 * With --source-only, it stops after step 1 (for models a stage's own build script prepares, such
 * as scripts/build-red-horizon-robot.ts).
 *
 * 1. Saves the glTF archive into assets/external/sketchfab/<name>/ with source.json (author, page,
 *    licence, download date, file MD5s).
 * 2. Packs it into one GLB, keeping its skeleton and animations, converts spec/gloss materials to
 *    metal/rough (three.js no longer reads spec/gloss), and optimises it with glTF-Transform
 *    (meshopt, WebP textures capped at --max-texture) into content/shared/creatures/<name>.glb.
 *    --clips keeps only the named animation clips (for rigs that ship a library of a hundred);
 *    --drop-tracks removes every clip's tracks on the named nodes (a stray key on the model's
 *    root node that turns it over in one clip); --rest-pose <clip> sets the nodes' own transforms
 *    to that clip's first frame (for rigs exported in a stray pose).
 *    Meshes over --max-triangles are simplified; when per-vertex normal splits stop the simplifier
 *    well short of the budget (typical of scans and generated models), the normals are dropped,
 *    the mesh welded and simplified, and smooth normals rebuilt.
 *    A scan often holds more than is wanted: --keep and --drop cut it with boxes (x0,y0,z0,x1,y1,z1 in
 *    the model's own space, several parted by a semicolon), --pale drops the black parts no photograph
 *    covered, --lift finds the ground a scan stands on, lays it level and takes it away with all that is
 *    lower than this over it (a wreck without its beach), --pieces keeps only the largest connected ones, --nearest those that come closer to the
 *    points before its bar than to those behind it (one of two trees, three canes of a thicket; without
 *    a bar the first point against the others), --stand puts the rest on the ground with its middle in
 *    the origin. --paint gives materials a colour of ours, --without leaves out what is made of them
 *    (in both a name with a * means meshes: `--paint "*Wall*=#9c3a26"`), --cards cuts out what is painted on
 *    white cards when the mask is missing (tufts of fur), --rough takes the shine off a material
 *    (a coat as smooth as a mirror), --pane sets a flat pane of the
 *    material `window` into a hole in a wall, for a world to light. --straighten lays a bent body out
 *    straight along the line through these points, from its head to its tail; --shorten then draws what
 *    lies further back than `behind` together to a share of its length. --far fuses everything smaller
 *    than a cell until about so many triangles are left, for a building of a million tiles that is only
 *    ever seen small: the careful simplifier would tear holes in it (it smears a picture that runs over
 *    several parts: give those a colour with --paint). --as writes the result under another name: a
 *    second piece out of the same download (scripts/model-cuts.ts).
 * 3. Prints the animation clips and the rows to add to ASSET_LICENSES.md.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { type Document, NodeIO, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { flatten, join as joinPrimitives, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { boxesOf, cutModel, nearestOf, paintOf, pointsOf, roughOf, smoothNormals } from './model-cuts.ts';

const ROOT = resolve(import.meta.dirname, '..');
const PRIVATE_ENV = join(ROOT, '.env.local');
if (!process.env.SKETCHFAB_TOKEN && existsSync(PRIVATE_ENV)) process.loadEnvFile(PRIVATE_ENV);
const API = 'https://api.sketchfab.com/v3';
const GLTF_TRANSFORM = join(ROOT, 'node_modules/@gltf-transform/cli/bin/cli.js');
/** The licences that can be used, as Sketchfab writes them. */
const ALLOWED = ['CC0 Public Domain', 'CC Attribution', 'CC Attribution-ShareAlike'];

const [uid, name] = process.argv.slice(2);
const opt = (flag: string, def: string): string => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? (process.argv[i + 1] ?? def) : def;
};
if (!uid || !name || !/^[a-z0-9-]+$/.test(name)) {
  console.error('usage: node scripts/fetch-sketchfab.ts <uid> <name: a-z0-9-> [--max-texture 1024]');
  process.exit(2);
}

interface ModelInfo {
  name: string;
  viewerUrl: string;
  user: { displayName: string; username: string; profileUrl: string };
  license: { label: string; url: string } | null;
  isDownloadable: boolean;
  faceCount: number;
  vertexCount: number;
  animationCount: number;
}

/** source.json: what is known of a download. */
interface Source {
  uid: string;
  name: string;
  page: string;
  author: { name: string; username: string; profile: string };
  licence: string;
  licenceUrl: string;
  downloaded: string;
  faces: number;
  vertices: number;
  animations: number;
  files: { path: string; md5: string; size: number }[];
}

const dir = join(ROOT, 'assets/external/sketchfab', name);
const zipPath = join(dir, `${name}.gltf.zip`);
const recordPath = join(dir, 'source.json');
const md5 = (buf: Buffer): string => createHash('md5').update(buf).digest('hex');
const written = existsSync(recordPath) ? (JSON.parse(readFileSync(recordPath, 'utf8')) as Source) : null;
// Imported once more, a model that lies here already is not asked for again.
const record = written?.uid === uid ? written : null;
const ask = async (): Promise<ModelInfo> => {
  const res = await fetch(`${API}/models/${uid}`);
  if (!res.ok) throw new Error(`Sketchfab answered ${res.status} ${res.statusText} for ${uid}`);
  return (await res.json()) as ModelInfo;
};
const info: ModelInfo = record
  ? { name: record.name, viewerUrl: record.page, user: { displayName: record.author.name, username: record.author.username, profileUrl: record.author.profile }, license: { label: record.licence, url: record.licenceUrl }, isDownloadable: true, faceCount: record.faces, vertexCount: record.vertices, animationCount: record.animations }
  : await ask();
if (!ALLOWED.includes(info.license?.label ?? '')) throw new Error(`"${info.name}" is licensed ${info.license?.label ?? 'unknown'}; only CC0, CC BY and CC BY-SA can be used`);
if (!info.isDownloadable) throw new Error(`"${info.name}" is not downloadable`);
mkdirSync(dir, { recursive: true });
const localZip = process.argv.includes('--zip') ? opt('--zip', '') : '';
const here = !localZip && record && existsSync(zipPath) ? readFileSync(zipPath) : null;
let zip: Buffer;
if (localZip) {
  if (!existsSync(localZip)) throw new Error(`no such file: ${localZip}`);
  zip = readFileSync(localZip);
} else if (here && md5(here) === record?.files[0]?.md5) {
  zip = here;
} else {
  const token = process.env.SKETCHFAB_TOKEN;
  if (!token) throw new Error('set SKETCHFAB_TOKEN to your Sketchfab API token (Settings > Password & API), in the environment or in .env.local, or pass --zip with a glTF archive downloaded from the model page; downloads need a free account');
  const res = await fetch(`${API}/models/${uid}/download`, { headers: { Authorization: `Token ${token}` } });
  if (!res.ok) throw new Error(`download request failed: ${res.status} ${res.statusText}`);
  const links = (await res.json()) as { gltf?: { url: string; size: number } };
  if (!links.gltf) throw new Error('no glTF download offered for this model');
  console.log(`downloading ${info.name} (${Math.round(links.gltf.size / 1048576)} MB)...`);
  zip = Buffer.from(await (await fetch(links.gltf.url)).arrayBuffer());
}
writeFileSync(zipPath, zip);
const extracted = join(dir, 'gltf');
rmSync(extracted, { recursive: true, force: true });
mkdirSync(extracted, { recursive: true });
// Windows' own tar (bsdtar) reads zip archives; a GNU tar earlier on PATH (Git Bash) cannot.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
execFileSync(tar, ['-xf', zipPath, '-C', extracted]);
// Some archives wrap everything in one folder: lift its contents to the top.
const top = readdirSync(extracted);
if (!top.some((f) => f.endsWith('.gltf')) && top.length === 1 && statSync(join(extracted, top[0]!)).isDirectory()) {
  const inner = join(extracted, top[0]!);
  for (const f of readdirSync(inner)) renameSync(join(inner, f), join(extracted, f));
  rmSync(inner, { recursive: true, force: true });
}
const gltfFile = readdirSync(extracted).find((f) => f.endsWith('.gltf'));
if (!gltfFile) throw new Error('the archive has no .gltf file');

writeFileSync(
  recordPath,
  `${JSON.stringify(
    {
      uid,
      name: info.name,
      page: info.viewerUrl,
      author: { name: info.user.displayName, username: info.user.username, profile: info.user.profileUrl },
      licence: info.license?.label,
      licenceUrl: info.license?.url,
      attribution: `"${info.name}" by ${info.user.displayName} (${info.viewerUrl}), ${info.license?.label}`,
      downloaded: record?.files[0]?.md5 === md5(zip) ? record.downloaded : new Date().toISOString().slice(0, 10),
      faces: info.faceCount,
      vertices: info.vertexCount,
      animations: info.animationCount,
      files: [{ path: `${name}.gltf.zip`, md5: md5(zip), size: zip.length, note: 'Sketchfab glTF archive (git-ignored); download again with this script' }],
    },
    null,
    2,
  )}\n`,
);

if (process.argv.includes('--source-only')) {
  console.log(`${dir}\n  source.json written, glTF extracted to ${extracted}`);
  console.log(`  attribution: "${info.name}" by ${info.user.displayName} (${info.viewerUrl}), ${info.license?.label}`);
  process.exit(0);
}

interface GlbJson {
  animations?: { name?: string }[];
  skins?: unknown[];
  nodes?: { mesh?: number }[];
  meshes?: { primitives: { indices?: number; mode?: number; attributes: Record<string, number> }[] }[];
  accessors?: { count: number }[];
}
/** The JSON chunk of a GLB. */
const glbJson = (path: string): GlbJson => {
  const glb = readFileSync(path);
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as GlbJson;
};
/** Triangles drawn: per node, since optimisation lets identical meshes (a school of fish) share one. */
const triangles = (doc: GlbJson): number => {
  const perMesh = (doc.meshes ?? []).map((m) =>
    m.primitives.reduce((s, p) => {
      if ((p.mode ?? 4) !== 4) return s;
      const acc = doc.accessors?.[p.indices ?? (p.attributes.POSITION as number)];
      return s + Math.floor((acc?.count ?? 0) / 3);
    }, 0),
  );
  return (doc.nodes ?? []).reduce((sum, n) => sum + (n.mesh === undefined ? 0 : (perMesh[n.mesh] ?? 0)), 0);
};

// One GLB, skeleton and clips intact, then meshopt and WebP textures. Heavy scans are simplified to
// --max-triangles (meshoptimizer keeps UVs and skin weights: it only collapses edges onto existing
// vertices), so no model costs more than its budget to load or, when drawn solid, to render.
const target = opt('--as', name);
if (!/^[a-z0-9-]+$/.test(target)) throw new Error('--as takes a name of a-z, 0-9 and -');
const out = join(ROOT, 'content/shared/creatures', `${target}.glb`);
const raw = join(dir, `${target}.raw.glb`);
const tx = (...args: string[]) => execFileSync(process.execPath, [GLTF_TRANSFORM, ...args], { stdio: 'inherit' });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const edit = async (path: string, change: (doc: Document) => Promise<void> | void): Promise<void> => {
  const doc = await io.read(path);
  await change(doc);
  await io.write(path, doc);
};
tx('copy', join(extracted, gltfFile), raw);
// three.js no longer reads spec/gloss materials (their diffuse texture would be lost): convert them.
if (readFileSync(join(extracted, gltfFile), 'utf8').includes('KHR_materials_pbrSpecularGlossiness')) tx('metalrough', raw, raw);
const list = (flag: string): string[] =>
  opt(flag, '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
const keepClips = list('--clips');
const dropTracks = list('--drop-tracks');
const restPose = opt('--rest-pose', '');
if (keepClips.length > 0 || dropTracks.length > 0 || restPose) {
  await edit(raw, (doc) => {
    const anims = doc.getRoot().listAnimations();
    const missing = [...keepClips, ...(restPose ? [restPose] : [])].filter((c) => !anims.some((a) => a.getName() === c));
    if (missing.length > 0) throw new Error(`no clip named ${missing.join(', ')}; the clips are: ${anims.map((a) => a.getName()).join(', ')}`);
    // The nodes' own transforms become the clip's first frame: a model whose rest pose is a stray
    // export pose (a donkey lying askew) then stands right before any clip plays, and fits its bounds.
    for (const c of anims.find((a) => a.getName() === restPose)?.listChannels() ?? []) {
      const node = c.getTargetNode();
      const sampler = c.getSampler();
      const output = sampler?.getOutput();
      if (!node || !sampler || !output) continue;
      // Cubic spline outputs hold (in-tangent, value, out-tangent) per key.
      const v: number[] = output.getElement(sampler.getInterpolation() === 'CUBICSPLINE' ? 1 : 0, []);
      if (c.getTargetPath() === 'rotation') node.setRotation(v as [number, number, number, number]);
      else if (c.getTargetPath() === 'translation') node.setTranslation(v as [number, number, number]);
      else if (c.getTargetPath() === 'scale') node.setScale(v as [number, number, number]);
    }
    for (const a of anims) {
      if (keepClips.length > 0 && !keepClips.includes(a.getName())) {
        for (const c of a.listChannels()) c.dispose();
        for (const s of a.listSamplers()) s.dispose();
        a.dispose();
        continue;
      }
      for (const c of a.listChannels()) {
        if (!dropTracks.includes(c.getTargetNode()?.getName() ?? '')) continue;
        console.log(`  ${a.getName()}: dropped the ${c.getTargetPath()} track on ${c.getTargetNode()?.getName()}`);
        const sampler = c.getSampler();
        c.dispose();
        if (sampler && !sampler.listParents().some((p) => p.propertyType === 'AnimationChannel')) sampler.dispose();
      }
    }
  });
}
const cuts = { keep: boxesOf(opt('--keep', '')), drop: boxesOf(opt('--drop', '')), pale: Number(opt('--pale', '0')), lift: Number(opt('--lift', '0')), pieces: Number(opt('--pieces', '0')), nearest: nearestOf(opt('--nearest', '')), straighten: pointsOf(opt('--straighten', '')), shorten: opt('--shorten', '') ? (([behind, to]) => ({ behind: behind!, to: to! }))(opt('--shorten', '').split(',').map(Number)) : undefined, stand: process.argv.includes('--stand'), paint: paintOf(opt('--paint', '')), without: list('--without'), cards: list('--cards'), rough: roughOf(opt('--rough', '')), panes: boxesOf(opt('--pane', '')), far: Number(opt('--far', '0')) };
if (cuts.keep.length > 0 || cuts.drop.length > 0 || cuts.pale || cuts.lift || cuts.pieces || cuts.nearest || cuts.straighten.length > 0 || cuts.shorten || cuts.stand || Object.keys(cuts.paint).length > 0 || cuts.without.length > 0 || cuts.cards.length > 0 || Object.keys(cuts.rough).length > 0 || cuts.panes.length > 0 || cuts.far) {
  await edit(raw, async (doc) => {
    const { before, after } = await cutModel(doc, cuts);
    if (before > 0) console.log(`  cut: ${before} -> ${after} triangles`);
  });
}
const maxTriangles = Number(opt('--max-triangles', '60000'));
const sourceTriangles = triangles(glbJson(raw));
const ratio = Math.min(1, maxTriangles / sourceTriangles);
// Open borders stay put first: collapsing along a UV seam that is an open border smears the texture
// (dark and stray patches across a horse's coat). Only when that misses the budget are they let go.
let lockBorder = true;
const optimize = (simplified: boolean) =>
  tx('optimize', raw, out, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', opt('--max-texture', '1024'), ...(simplified ? ['--simplify', 'true', '--simplify-ratio', ratio.toFixed(4), '--simplify-error', '0.01', '--simplify-lock-border', String(lockBorder)] : ['--simplify', 'false']));
const overBudget = () => triangles(glbJson(out)) > maxTriangles * 1.25;
optimize(ratio < 1);
if (ratio < 1 && overBudget()) {
  console.log(`\n${triangles(glbJson(out))} triangles with the borders locked: simplifying again with them free`);
  lockBorder = false;
  optimize(true);
}
if (overBudget()) {
  // Split normals (a seam at nearly every vertex) lock the simplifier: weld without them, simplify, rebuild smooth ones.
  console.log(`\n${triangles(glbJson(out))} triangles is well over the budget: simplifying again without the split normals`);
  await edit(raw, async (doc) => {
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) prim.setAttribute('NORMAL', null).setAttribute('TANGENT', null);
    await doc.transform(flatten(), joinPrimitives(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.01 }), prune());
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== Primitive.Mode.TRIANGLES) continue;
        const position = prim.getAttribute('POSITION')!;
        const indices = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: position.getCount() }, (_, i) => i);
        const normals = smoothNormals(position.getArray()!, indices, 75);
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(position.getBuffer()));
      }
  });
  optimize(false);
}
rmSync(raw, { force: true });

// Clip names, from the GLB's JSON chunk.
const doc = glbJson(out);
console.log(`\n${out}`);
console.log(`  triangles: ${sourceTriangles} -> ${triangles(doc)} (budget ${maxTriangles}), ${Math.round(readFileSync(out).length / 1024)} KB`);
console.log(`  skins: ${doc.skins?.length ?? 0}, clips: ${(doc.animations ?? []).map((a) => a.name).join(', ') || 'none'}`);
console.log(`\nASSET_LICENSES.md row:\n| \`content/shared/creatures/${target}.glb\` | Sketchfab "${info.name}" by ${info.user.displayName} (${info.viewerUrl}); glTF packed to GLB and optimised with glTF-Transform (meshopt, WebP textures) | ${info.license?.label} (attribution: ${info.user.displayName}) |`);
if (!existsSync(join(ROOT, '.gitignore')) || !readFileSync(join(ROOT, '.gitignore'), 'utf8').includes('assets/external/sketchfab/')) {
  console.log('\nNote: add assets/external/sketchfab/*/gltf/ and *.zip to .gitignore (keep source.json).');
}
