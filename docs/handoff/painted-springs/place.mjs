/**
 * Puts one of the waiting models into the manifest: its layer from slots.json, with the scales
 * divided by the model's own height and our clip names replaced by the model's, behind the layers
 * that are there, and its call-ins behind the events.
 *
 *   node docs/handoff/painted-springs/place.mjs bison --tall 1.62 --clips Walk=Walk_Slow,Graze=Eating,Idle=Look
 *   node docs/handoff/painted-springs/place.mjs dead-trunks --tall 7.4
 *
 *   --tall <n>     its height as size.mjs prints it (in the walk clip, for one that walks)
 *   --clips <a=b>  our names and the model's; `none` for a model without animations
 *   --src <path>   where the model lies, when it is not the path written in slots.json: from the
 *                  root of the repository and without a slash in front (content/shared/creatures/x.glb),
 *                  because Git Bash rewrites arguments that begin with one
 *   --to <file>    writes there (an absolute path) and leaves stage.json as it is
 *
 * It takes nothing out of slots.json: a model that has come belongs in one of the two files only.
 */
import console from 'node:console';
import { existsSync } from 'node:fs';
import process from 'node:process';
import { load, ROOT, save } from './json.mjs';

const [id, ...rest] = process.argv.slice(2);
const option = (name) => {
  const i = rest.indexOf(`--${name}`);
  return i < 0 ? undefined : rest[i + 1];
};
const stop = (why) => {
  console.error(why);
  process.exit(2);
};

const slots = load('slots.json');
const slot = slots.find((s) => s.id === id);
const tall = Number(option('tall'));
if (!slot || !(tall > 0)) stop(`usage: node docs/handoff/painted-springs/place.mjs <${slots.map((s) => s.id).join('|')}> --tall <height> [--clips Walk=…,Idle=…|none] [--src <path>] [--to <file>]`);
const stage = load('stage.json');
if (stage.environment.layers.some((l) => l.id === id)) stop(`"${id}" is in stage.json already`);

const { layer, events } = slot;
const { params } = layer;
const src = option('src');
if (src) params.src = `/${src}`;
if (!existsSync(`${ROOT}${params.src}`)) stop(`there is no ${params.src}`);

const clips = option('clips');
const still = clips === 'none';
const theirs = new Map(clips && !still ? clips.split(',').map((pair) => pair.split('=')) : []);
const named = (name) => theirs.get(name) ?? name;
if (params.animation) params.animation.clip = named(params.animation.clip);
if (still) delete params.animation;
for (const one of params.instances) {
  one.scale = Number((one.scale / tall).toFixed(4));
  for (const pause of one.walk?.stops ?? []) {
    if (still) delete pause.clip;
    else if (pause.clip) pause.clip = named(pause.clip);
  }
}
for (const e of events) if (e.params.clip) e.params.clip = named(e.params.clip);

stage.environment.layers.push(layer);
stage.events.push(...(still ? events.filter((e) => e.action !== 'clip') : events));
console.log(`${id}: ${params.instances.length} of ${params.src}, written to ${save(option('to') ?? 'stage.json', stage)}`);
