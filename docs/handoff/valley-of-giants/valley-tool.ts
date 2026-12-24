/**
 * A helper for Valley of Giants: the numbers behind what its tests only answer with yes or no.
 *
 *   node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts dots
 *     dots and draw calls of every part of the world, at each quality preset
 *   node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts herds
 *     each path: length, seconds for a round, footfalls a second, nearest bearing to the board, room to
 *     the river; who comes nearest to whom within a quarter of an hour; the room round each plant
 *   node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts herds --write
 *     after a herd has been changed in stage.json: works out anew where its followers halt, so that the
 *     herd rests together, and copies the herd's numbers into the model layer of the same id
 *
 * stage.json is the source; this only reads the world's own modules, transpiled as they are loaded
 * (Node cannot strip some of the engine's TypeScript by itself). It needs nothing but the repository.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = new URL('../../../', import.meta.url);
const WORLD = new URL('content/stages/valley-of-giants/', ROOT);

registerHooks({
  resolve(name, context, next) {
    if (name === '@prismfall/sdk') return { url: new URL('src/sdk/index.ts', ROOT).href, shortCircuit: true };
    if (/^\.\.?\//.test(name) && context.parentURL && !/\.(ts|js|mjs|json)$/.test(name)) {
      for (const tail of ['.ts', '/index.ts', '.tsx']) {
        const url = new URL(name + tail, context.parentURL);
        if (existsSync(url)) return { url: url.href, shortCircuit: true };
      }
    }
    return next(name, context);
  },
  load(url, context, next) {
    if (!/\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context);
    const options = { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 };
    return { format: 'module', source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: options }).outputText, shortCircuit: true };
  },
});
const load = (file: string) => import(new URL(file, WORLD).href);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, WORLD), 'utf8'));

/** JSON the way these files are laid out: what is short stands on one line. */
function pretty(value: unknown, depth = 0): string {
  const one = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(one).join(', ')}]`;
    if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${one(x)}`).join(', ')} }`;
    return JSON.stringify(v);
  };
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const pad = '  '.repeat(depth);
  const line = one(value);
  if (depth > 0 && line.length + pad.length <= 150) return Object.keys(value).length > 0 ? line : Array.isArray(value) ? '[]' : '{}';
  const inner = Array.isArray(value) ? value.map((v) => pretty(v, depth + 1)) : Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${pretty(v, depth + 1)}`);
  const [open, close] = Array.isArray(value) ? '[]' : '{}';
  return `${open}\n${inner.map((v) => `${pad}  ${v}`).join(',\n')}\n${pad}${close}`;
}

interface Layer { id: string; type: string; params: Record<string, unknown> }
/** The model layer that shows a herd. */
interface Shown {
  particles: { seed: number };
  reveal?: Record<string, number>;
  instances: { position: number[]; scale: number; walk: { stops?: { clip: string }[] } }[];
}
const stage = read('stage.json') as { environment: { layers: Layer[] } };
const [what = '', ...flags] = process.argv.slice(2);

async function dots(): Promise<void> {
  const { Mesh, Scene, Sprite } = await import('three/webgpu');
  const { frameUniforms } = await import('@prismfall/sdk');
  const parts = new Map();
  for (const file of ['land', 'sky', 'plume', 'comet', 'fragments', 'herds', 'ferns', 'mist', 'spores']) {
    const component = (await load(`${file}.ts`))[file];
    parts.set(component.type, component);
  }
  const { QUALITY_PRESETS } = await import(new URL('src/settings/presets.ts', ROOT).href);
  for (const detail of ['low', 'medium', 'high', 'ultra'] as const) {
    const particles: number = QUALITY_PRESETS[detail].particleDensity;
    let height: ((x: number, z: number) => number) | null = null;
    const context = {
      stageId: 'valley-of-giants',
      scene: new Scene(),
      quality: { detail, particles, reflections: 'off', reducedMotion: false },
      uniforms: frameUniforms,
      ground: { height: (x: number, z: number) => height?.(x, z) ?? -14, provide: (f: typeof height) => (height = f), surface: () => -14, setWaterLevel: () => {} },
      sounds: { emit: () => {} },
      layer: () => null,
    };
    let sum = 0;
    let draws = 0;
    const rows: string[] = [];
    for (const layer of stage.environment.layers) {
      const component = parts.get(layer.type);
      if (!component) continue;
      const built = await component.create(context, component.schema.parse(layer.params));
      built.object.traverse((o: object) => {
        if (o instanceof Sprite) {
          sum += o.count;
          draws++;
          rows.push(`  ${o.name} ${o.count}`);
        } else if (o instanceof Mesh) {
          draws++;
          rows.push(`  ${o.name} (mesh) ${(o.geometry.index?.count ?? 0) / 3} triangles`);
        }
      });
      built.dispose();
    }
    console.log(`${detail} (particles ${particles}): ${sum} dots, ${draws} draw calls`);
    if (detail === 'high') console.log(rows.join('\n'));
  }
}

async function paths(write: boolean): Promise<void> {
  const { Walk, footfalls } = await load('gait.ts');
  const { gaitOf, herds, planOf } = await load('herds.ts');
  const { azimuthOf, createValley } = await load('valley.ts');
  const layer = stage.environment.layers.find((l) => l.type === 'giantsHerds') as Layer;

  if (write) {
    const round = (v: number, places: number): number => Math.round(v * 10 ** places) / 10 ** places;
    // Whoever walks behind halts further back, by the ground between the two: then they halt together.
    for (const raw of layer.params.herds as { stops?: { at: number; for: number }[]; animals: { phase: number; stops?: object[] }[] }[]) {
      if (!raw.stops?.length) continue;
      const parsed = herds.schema.parse({ herds: [raw] }).herds[0];
      const walk = new Walk({ ...planOf(parsed, 0), stops: parsed.stops, phase: 0 });
      const first = raw.animals[0]?.phase ?? 0;
      for (const animal of raw.animals) animal.stops = raw.stops.map((s) => ({ ...s, at: round(s.at + ((animal.phase - first) * walk.cycle * parsed.speed) / walk.length, 4) }));
    }
    for (const herd of herds.schema.parse(layer.params).herds) {
      const model = stage.environment.layers.find((l) => l.type === 'model' && l.id === herd.id)?.params as Shown | undefined;
      if (!model) continue;
      if (model.instances.length !== herd.animals.length) throw new Error(`${herd.id}: its model layer needs one instance for each of its ${herd.animals.length} animals`);
      model.particles.seed = herd.seed;
      if (herd.from[1] > 0) model.reveal = { ...model.reveal, from: herd.from[0], to: herd.from[1] };
      const tall = (model.instances[0] as Shown['instances'][number]).scale / herd.animals[0].size;
      model.instances.forEach((one, i) => {
        const plan = planOf(herd, i);
        const clip = one.walk.stops?.[0]?.clip ?? 'Idle';
        one.position = plan.position;
        one.scale = round(tall * herd.animals[i].size, 2);
        Object.assign(one.walk, { to: plan.to, via: plan.via, closed: plan.closed, smooth: plan.smooth, speed: plan.speed, phase: plan.phase, stops: plan.stops.map((s: { at: number; for: number }) => ({ at: s.at, for: s.for, clip })), ease: plan.ease, stroll: plan.stroll, ...(plan.closed ? {} : { fade: plan.fade }) });
      });
    }
    writeFileSync(new URL('stage.json', WORLD), `${pretty(stage)}\n`);
    console.log('written: where the followers halt, and the herds’ paths and paces in their model layers\n');
  }

  const params = herds.schema.parse(layer.params);
  const valley = createValley();
  const point = { x: 0, z: 0, hx: 0, hz: 1 };
  const along = (walk: { length: number; place(d: number, out: typeof point): typeof point }) => Array.from({ length: Math.ceil(walk.length) }, (_, d) => ({ ...walk.place(d, point) }));
  const walkers = params.herds.flatMap((herd: { id: string; animals: { size: number }[]; body: { length: number; radius: number } }) => herd.animals.map((animal, i) => {
    const walk = new Walk(planOf(herd, i));
    return { name: `${herd.id} ${i + 1}`, herd, i, walk, half: herd.body.length * animal.size, wide: herd.body.radius * animal.size, line: along(walk) };
  }));
  for (const herd of params.herds) {
    const mine = walkers.filter((a: { herd: object }) => a.herd === herd);
    const seen = mine.flatMap((a) => a.line).filter((p) => p.z < 29);
    const steps = mine.reduce((sum, a) => sum + footfalls(a.walk, gaitOf(herd, a.i), 20, 80).length, 0) / 60;
    console.log(`${herd.id}: ${mine[0]?.walk.length.toFixed(0)} units, a round in ${mine[0]?.walk.cycle.toFixed(0)} s, ${steps.toFixed(1)} footfalls a second, nearest bearing ${Math.min(...seen.map((p) => Math.abs(azimuthOf(p.x, p.z)))).toFixed(1)} degrees, nearest to the water ${Math.min(...seen.map((p) => valley.shore(p.x, p.z))).toFixed(1)}`);
  }

  // Air between two bodies: each is a line as long as the animal, as wide as 0.7 of its radius.
  const state = { covered: 0, distance: 0, pace: 0, round: 0, shown: 0 };
  const nearest = new Map<string, { gap: number; at: number }>();
  const LINE = [-1, -0.5, 0, 0.5, 1];
  for (let t = 0; t < 900; t += 0.25) {
    const now = walkers.map((w) => {
      w.walk.at(t, state);
      return { ...w.walk.place(state.distance, point), shown: state.shown };
    });
    for (let i = 0; i < walkers.length; i++) for (let j = i + 1; j < walkers.length; j++) {
      const [a, b, p, q] = [walkers[i]!, walkers[j]!, now[i]!, now[j]!];
      if (p.shown < 0.05 || q.shown < 0.05 || Math.hypot(p.x - q.x, p.z - q.z) > a.half + b.half + 14) continue;
      let gap = Infinity;
      for (const u of LINE) for (const v of LINE) gap = Math.min(gap, Math.hypot(p.x + p.hx * a.half * u - q.x - q.hx * b.half * v, p.z + p.hz * a.half * u - q.z - q.hz * b.half * v));
      gap -= (a.wide + b.wide) * 0.7;
      const pair = `${a.name} and ${b.name}`;
      if (gap < (nearest.get(pair)?.gap ?? 8)) nearest.set(pair, { gap, at: t });
    }
  }
  console.log('\nnearest to one another in a quarter of an hour (units of air between them):');
  for (const [pair, { gap, at }] of [...nearest].sort((a, b) => a[1].gap - b[1].gap).slice(0, 8)) console.log(`  ${pair}: ${gap.toFixed(1)} after ${at} s`);

  // The one that is sent past: its way, against everybody else's.
  const way = (stage.environment.layers.find((l) => l.id === params.follow?.layer)?.params as { pass?: { way?: [number, number, number][] } } | undefined)?.pass?.way;
  const passing = way ? along(new Walk({ position: way[0]!, via: way.slice(1, -1), to: way[way.length - 1]!, closed: false, smooth: true, speed: 1, phase: 0, fade: 0, stops: [], ease: 0 })) : [];
  if (params.follow && passing.length > 0) {
    const { radius } = params.follow.body;
    console.log(`\nthe one that comes past: ${passing.length} units, nearest bearing ${Math.min(...passing.filter((p) => p.z < 24).map((p) => Math.abs(azimuthOf(p.x, p.z)))).toFixed(1)} degrees, nearest to the water ${Math.min(...passing.map((p) => valley.shore(p.x, p.z))).toFixed(1)}; units of air to the paths of`);
    for (const w of walkers) {
      const room = passing.map((p) => ({ p, d: Math.min(...w.line.map((q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z))) - radius - w.wide })).sort((a, b) => a.d - b.d)[0]!;
      console.log(`  ${w.name}: ${room.d.toFixed(1)} at ${room.p.x.toFixed(0)}, ${room.p.z.toFixed(0)}`);
    }
  }

  console.log('\nplants: bearing, units to the water, units to the nearest animal’s side, and to the side of the one that comes past:');
  for (const { id, type, params: shown } of stage.environment.layers) {
    if (type !== 'model' || !['palms', 'broad-leaves', 'tree-ferns', 'fern-scans'].includes(id)) continue;
    for (const { position } of (shown as unknown as Shown).instances) {
      const [x, , z] = position as [number, number, number];
      const room = walkers.map((a: { herd: { id: string }; line: { x: number; z: number }[]; wide: number }) => ({ name: a.herd.id, d: Math.min(...a.line.map((p) => Math.hypot(p.x - x, p.z - z))) - a.wide })).sort((a: { d: number }, b: { d: number }) => a.d - b.d)[0]!;
      console.log(`  ${id} at ${x}, ${z}: ${azimuthOf(x, z).toFixed(0)} degrees, water ${valley.shore(x, z).toFixed(1)}, ${room.name} ${room.d.toFixed(1)}${passing.length > 0 ? `, ${(Math.min(...passing.map((p) => Math.hypot(p.x - x, p.z - z))) - params.follow.body.radius).toFixed(1)}` : ''}`);
    }
  }
}

if (what === 'dots') await dots();
else if (what === 'herds') await paths(flags.includes('--write'));
else console.log('usage: node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts dots | herds [--write]');
