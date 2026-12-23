/* global URL, console, process */
/**
 * Where the constellations and the beasts of Star Atlas stand in the picture, worked out from the
 * world's own code and stage.json (no browser, about a second):
 *
 *   node docs/handoff/star-atlas/places.mjs                     all constellations and beasts
 *   node docs/handoff/star-atlas/places.mjs leo cetus           and the way of these past the board
 *   node docs/handoff/star-atlas/places.mjs leo --sizes 0.8,0.7,0.62,0.6,0.58,0.55
 *                                                               the same with other sizes at the six places of the way
 *
 * "Edge" is a share of half the picture's width: 1 is its edge, more is outside. "Turned" is how the
 * viewer sees the running animal: 0 degrees from the front, 90 in profile.
 */
import { createRequire, registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const ts = createRequire(new URL('package.json', root))('typescript');
const own = (url) => url.startsWith(root.href) && !url.includes('/node_modules/');
registerHooks({
  resolve(name, context, next) {
    if (name === '@prismfall/sdk') return next(new URL('src/sdk/index.ts', root).href, context);
    const from = context.parentURL ?? '';
    if (own(from) && name.startsWith('.') && !/\.(ts|js|json|mjs)$/.test(name)) {
      for (const end of ['.ts', '.tsx', '/index.ts']) {
        const url = new URL(name, from).href + end;
        if (existsSync(fileURLToPath(url))) return next(url, context);
      }
    }
    return next(name, context);
  },
  load(url, context, next) {
    if (!own(url) || !url.endsWith('.ts')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { target: 99, module: 99 } });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});

const world = new URL('content/stages/star-atlas/', root);
const load = (file) => import(new URL(file, world).href);
const { VIEW_AXIS, addScaled3, angleBetween, cross3, dot3, offAxis, seen } = await load('celestial.ts');
const { placeFigures } = await load('atlas.ts');
const { beastsSchema, waypoints } = await load('beasts.ts');
const { atlasSchema } = await load('figures.ts');
const { fitBody, onBody } = await load('fit.ts');
const { Way, newPlace, wayAt } = await load('way.ts');

const { layers } = JSON.parse(readFileSync(new URL('stage.json', world), 'utf8')).environment;
const params = (id) => layers.find((l) => l.id === id).params;
const atlas = atlasSchema.parse(params('figures'));
const cast = beastsSchema.parse(params('beasts'));
const figures = placeFigures(atlas.figures, atlas.distance, atlas.front);
const edge = (p, aspect) => Math.abs(p[0] / dot3(p, VIEW_AXIS) / (Math.tan((21 * Math.PI) / 180) * aspect));
const WIDE = 2560 / 1080;
const ORDINARY = 16 / 9;
const row = (...cells) => console.log(cells.map((c, i) => (i === 0 ? String(c).padEnd(16) : String(c).padStart(11))).join(''));

const args = process.argv.slice(2);
const at = args.indexOf('--sizes');
const sizes = at >= 0 ? args[at + 1].split(',').map(Number) : null;
const wanted = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));

console.log('Constellations in their places, and brought to the front');
row('', 'edge 21:9', 'edge 16:9', 'lowest', 'off middle', '| edge 21:9', 'edge 16:9', 'off middle');
for (const f of figures) {
  const front = f.stars.map((s) => addScaled3(s, f.forward, 1));
  const cells = (stars) => [Math.max(...stars.map((s) => edge(s, WIDE))).toFixed(2), Math.max(...stars.map((s) => edge(s, ORDINARY))).toFixed(2)];
  const off = (stars) => `${Math.min(...stars.map(offAxis)).toFixed(1)}°`;
  row(f.plan.id, ...cells(f.stars), `${Math.min(...f.stars.map((s) => seen(s).elevation)).toFixed(1)}°`, off(f.stars), ...cells(front), off(front));
}

const beasts = cast.beasts.map((b) => {
  const figure = figures.find((f) => f.plan.id === b.figure);
  const fit = fitBody(figure.plate, figure.constellation, b.stars.map(([star, x, y]) => ({ star, at: [x, y] })), b.view, 1);
  return { b, figure, fit, flat: b.view === 'below' || b.view === 'above' };
});
const broad = (length, distance) => `${((Math.atan2(length / 2, distance) * 360) / Math.PI).toFixed(0)}°`;

console.log('\nBeasts before their stars: length, how far the landmarks miss them (body lengths), standing and after their steps');
row('', 'length', 'wide', 'miss', 'edge 21:9', 'off middle', '| edge 21:9', 'off middle');
for (const { b, figure, fit, flat } of beasts) {
  const cells = [0, b.advance].flatMap((walked) => {
    const body = [-0.5, -0.25, 0, 0.25, 0.5].flatMap((x) => (flat ? [-0.75, 0, 0.75] : [0, 0.35, 0.6]).map((y) => addScaled3(addScaled3(onBody(fit, flat ? [x, 0.1, y] : [x, y, 0]), figure.forward, 1), fit.forward, walked * fit.scale)));
    return [Math.max(...body.map((p) => edge(p, WIDE))).toFixed(2), `${Math.min(...body.map(offAxis)).toFixed(1)}°`];
  });
  row(b.figure, fit.scale.toFixed(1), broad(fit.scale, seen(addScaled3(fit.origin, figure.forward, 1)).distance), fit.miss.toFixed(3), ...cells);
}

for (const id of wanted) {
  const beast = beasts.find((x) => x.b.figure === id);
  if (!beast?.b.runs) {
    console.log(`\n${id}: ${beast ? 'does not run' : 'no such beast'}`);
    continue;
  }
  const { b, figure, fit, flat } = beast;
  const places = (b.way ?? cast.way).map((w, i) => ({ ...w, size: sizes?.[i] ?? w.size }));
  const side = figure.side === 0 ? -1 : 1;
  const way = new Way();
  way.lay(addScaled3(fit.origin, figure.forward, 1), fit.forward, fit.up, fit.scale, waypoints(places, fit.scale), side, cast.bank);
  console.log(`\n${id} past the board: ${way.total.toFixed(1)} body lengths in ${cast.timing.run} s`);
  row('second', 'outward', 'up', 'distance', 'length', 'wide', 'turned', 'off middle', 'feet at y');
  for (let t = 0; t <= cast.timing.run + 1e-6; t += 0.5) {
    const q = way.total * wayAt(t / cast.timing.run);
    const p = way.at(q, newPlace());
    const s = seen([p.x, p.y, p.z]);
    // The body as a box along its way: how near any of it comes to the middle of the picture.
    let nearest = 180;
    for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const o = way.at(q + x, newPlace());
      const right = cross3([o.fx, o.fy, o.fz], [o.ux, o.uy, o.uz]);
      const half = flat ? 0.7 : 0.16;
      for (const y of [0, 0.5]) for (const z of [-half, half]) nearest = Math.min(nearest, offAxis([o.x + (o.ux * y + right[0] * z) * o.length, o.y + (o.uy * y + right[1] * z) * o.length, o.z + (o.uz * y + right[2] * z) * o.length]));
    }
    row(t.toFixed(1), `${(s.azimuth * side).toFixed(1)}°`, `${s.elevation.toFixed(1)}°`, s.distance.toFixed(0), p.length.toFixed(1), broad(p.length, s.distance), `${angleBetween([p.fx, p.fy, p.fz], [-p.x, -p.y, -p.z]).toFixed(0)}°`, `${nearest.toFixed(1)}°`, (p.y - 1.59).toFixed(1));
  }
}
