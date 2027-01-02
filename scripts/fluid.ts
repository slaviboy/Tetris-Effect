/**
 * Explosions, smoke and steam as a real fluid: worked out on the graphics card in the installed Chrome and looked at by a
 * path tracer there (`fluid-page.ts`), a picture every few steps. What comes out are not colours but how much of each light
 * reaches the eye, so that a level can light them live.
 *
 *     node scripts/fluid.ts great [--rough] [--at 3,9,20]   a mushroom cloud: its pictures, and a sheet to look at
 *     node scripts/fluid.ts <job> --sheet                    only the sheet again, from the numbers that are there
 *
 * `--rough`: half as fine in every direction and a few rays, seconds instead of minutes. `--at`: only these pictures.
 * `--set ball.wide=0.08,lift=0.09`: with other numbers than the plan has; `--as <name>` keeps the plan's own results.
 * The numbers stay in `.cache/clouds/<job>/` (git-ignored); a level's own builder packs them (`clouds` in `build-skyline.ts`).
 * Needs a card that WebGPU runs on and about four gigabytes of its memory.
 */
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import type { FluidJob } from './fluid-page.ts';
import { floats, said } from './baked-view.ts';
import { ROOT } from './scan.ts';

export const CLOUDS = join(ROOT, '.cache', 'clouds');

/** What a job says in the units of a box this many cells high; finer or coarser ones are worked out from it. */
const TALL = 448;

type Plan = Omit<FluidJob, 'name' | 'grid' | 'frames'> & {
  /** Shares of the box's height across and deep. */
  readonly box: readonly [number, number];
  /** How many cells high the box is, if not as many as the others: what is small needs fewer. */
  readonly tall?: number;
  /**
   * How many pictures, after how many steps the last, and how much closer together the first ones are (1: evenly).
   * `round`: what burns on goes round: so many more pictures follow, which a level's builder blends into the first ones.
   */
  readonly times: { readonly many: number; readonly last: number; readonly early: number; readonly from?: number; readonly round?: number };
};

/** A hot ball that rolls itself into a ring as it rises and draws the dust of the city up behind it. */
const BOMB: Plan = {
  box: [384 / TALL, 320 / TALL],
  times: { many: 48, last: 430, early: 1.5 },
  seed: 21,
  ball: { high: 0.1, wide: 0.1, rough: 0.1, squash: 1.1 },
  floor: { wide: 0.16, high: 0.05, much: 1.5 },
  lift: 0.081,
  weight: 0.006,
  layer: 0.0008,
  swirl: 0.2,
  drag: 0.1,
  glow: 0.0025,
  fade: 0.0005,
  thin: 0.0002,
  wind: [0.006, 0.022],
  dust: { from: 0.1, to: 0.45, much: 0.5, wide: 0.22 },
  swell: { much: 0.05, steps: 26 },
  shake: { much: 0.03, wide: 0.035 },
  blast: { fast: 2, from: 0.09, wide: 0.05, high: 0.03 },
  sources: [],
  look: { smoke: 150, dust: 260, white: 0.985, dusty: 0.8, fire: 3.4, power: 2, forward: 0.55, edge: 0.1, mist: { from: 0.42, to: 0.72, more: 0.8 }, billow: { much: 0.8, wide: 0.045 }, veils: { at: [0.34, 0.5, 0.64], deep: 0.02, lift: 0.018, thick: 42 } },
  picture: { wide: 512, high: 576, across: 384 / TALL, low: -0.012, away: 3.6, eye: 0.01 },
  rays: 512,
  left: [-0.86, 0.3, 0.42],
  right: [0.86, 0.3, 0.42],
};

/** What keeps burning: no ball, no wave of dust, only what its sources give. */
const STILL = { weight: 0, layer: 0, thin: 0, dust: { from: 1, to: 2, much: 0, wide: 0 }, swell: { much: 0, steps: 1 }, left: BOMB.left, right: BOMB.right } as const;

const PLANS: Readonly<Record<string, Plan>> = {
  /** The great bomb, and another that stands beside it without being its twin. */
  great: BOMB,
  /** The smoke of a house that burns: black, dense, it rolls and bulges on its way up and leans over in the wind. */
  column: {
    ...STILL,
    box: [384 / TALL, 256 / TALL],
    times: { many: 48, from: 840, last: 840 + 47 * 6, early: 1, round: 12 },
    seed: 11,
    lift: 0.06,
    swirl: 0.28,
    drag: 0.05,
    glow: 0.02,
    fade: 0.0035,
    thin: 0.0012,
    wind: [0.05, 0.3],
    shake: { much: 0.035, wide: 0.05 },
    sources: [
      { at: [-0.18, 0.02, 0], wide: 0.085, flat: 0.5, gives: [1, 1, 1, 0], rough: 1.6, flicker: 0.25 },
      { at: [-0.1, 0.015, 0.035], wide: 0.06, flat: 0.4, gives: [0.9, 0.9, 1, 0], rough: 1.6, flicker: 0.3 },
      { at: [-0.25, 0.015, -0.03], wide: 0.055, flat: 0.4, gives: [0.9, 1, 1, 0], rough: 1.6, flicker: 0.3 },
    ],
    look: { smoke: 260, dust: 0, white: 0.62, dusty: 0.8, fire: 0.9, power: 4, forward: 0.5, edge: 0.1, billow: { much: 1.2, wide: 0.06 } },
    picture: { wide: 320, high: 384, across: 373 / TALL, low: -0.004, away: 3.6, eye: 0.1 },
    rays: 256,
  },
  /** Flames over a heap as wide as a room. */
  flames: {
    ...STILL,
    tall: 320,
    box: [384 / 320, 160 / 320],
    times: { many: 64, from: 260, last: 260 + 63 * 4, early: 1, round: 14 },
    seed: 23,
    lift: 0.1,
    swirl: 0.2,
    drag: 0.02,
    glow: 0.001,
    fade: 0.004,
    burn: 0.0078,
    wind: [0.05, 0.3],
    sources: [
      { at: [0.02, 0.03, 0], wide: 0.09, flat: 0.5, gives: [1.1, 0.35, 1, 0], push: [0, 1.6, 0], rough: 2.6, flicker: 0.45 },
      { at: [-0.17, 0.025, 0.04], wide: 0.065, flat: 0.5, gives: [1, 0.35, 1, 0], push: [0, 1.3, 0], rough: 2.6, flicker: 0.6 },
      { at: [0.19, 0.025, -0.03], wide: 0.075, flat: 0.5, gives: [1, 0.35, 1, 0], push: [0, 1.4, 0], rough: 2.6, flicker: 0.55 },
      { at: [0.33, 0.02, 0.03], wide: 0.045, flat: 0.4, gives: [0.9, 0.3, 0.9, 0], push: [0, 1, 0], rough: 2.6, flicker: 0.7 },
      { at: [-0.31, 0.02, -0.02], wide: 0.05, flat: 0.4, gives: [0.9, 0.3, 0.9, 0], push: [0, 1, 0], rough: 2.6, flicker: 0.7 },
      { at: [-0.06, 0.02, -0.07], wide: 0.05, flat: 0.4, gives: [1, 0.3, 1, 0], push: [0, 1.2, 0], rough: 2.6, flicker: 0.6 },
    ],
    look: { smoke: 4, dust: 0, white: 0.8, dusty: 0.8, fire: 0.8, power: 2, forward: 0.4, edge: 0.03 },
    picture: { wide: 240, high: 200, across: 1.14, low: -0.004, away: 3.6, eye: 0.06 },
    rays: 192,
  },
  other: { ...BOMB, seed: 5, lift: 0.09, ball: { ...BOMB.ball!, high: 0.095, wide: 0.09, rough: 0.12 }, shake: { ...BOMB.shake!, much: 0.025 }, times: { many: 40, last: 400, early: 1.5 }, picture: { ...BOMB.picture, wide: 384, high: 432 } },
};

const option = (flag: string): string | undefined => {
  const k = process.argv.indexOf(flag);
  return k < 0 ? undefined : process.argv[k + 1];
};

/** `--set lift=0.09,ball.rough=0.2`: the plan with other numbers, to try them. */
function tried(plan: Plan): Plan {
  const copy = structuredClone(plan) as unknown as Record<string, unknown>;
  for (const one of option('--set')?.split(',') ?? []) {
    const [path, value] = one.split('=') as [string, string];
    const keys = path.split('.');
    const last = keys.pop()!;
    const where = keys.reduce<Record<string, unknown>>((o, k) => (o[k] ??= {}) as Record<string, unknown>, copy);
    where[last] = Number(value);
  }
  return copy as unknown as Plan;
}

function jobOf(name: string, rough: boolean): FluidJob {
  if (!PLANS[name]) throw new Error(`no such job: ${name} (${Object.keys(PLANS).join(', ')})`);
  const plan = tried(PLANS[name]);
  const whole = plan.tall ?? TALL;
  const tall = rough ? whole / 2 : whole;
  const by = whole / tall;
  // A multiple of 64 (or of 32) takes the pressure's grids all the way down.
  const cells = (share: number): number => Math.round((share * tall) / 32) * 32;
  const { box, times, tall: _, ...own } = plan;
  const last = times.last / by;
  const frames = Array.from({ length: times.many + (times.round ?? 0) }, (_, k) => Math.round((times.from ?? 0) / by + (last - (times.from ?? 0) / by) * (k / (times.many - 1)) ** times.early));
  return {
    ...own,
    name,
    grid: [cells(box[0]), tall, cells(box[1])],
    finest: whole,
    frames,
    // The same movement in a coarser box: as many cells a step, so half as many steps.
    lift: own.lift * by,
    weight: own.weight * by,
    layer: own.layer * by * by,
    glow: own.glow * by,
    fade: own.fade * by,
    thin: own.thin * by,
    burn: (own.burn ?? 0) * by,
    shake: own.shake && { ...own.shake, much: own.shake.much * by },
    dust: { ...own.dust, much: Math.min(1, own.dust.much * by) },
    swell: { much: own.swell.much * by, steps: own.swell.steps / by },
    picture: { ...own.picture, wide: own.picture.wide / by, high: own.picture.high / by },
    rays: Number(option('--rays') ?? (rough ? Math.min(48, own.rays) : own.rays)),
  };
}

/** Starts Chrome on a page of its own and lets it work; the pictures come back as plain numbers. */
async function simulate(job: FluidJob, folder: string): Promise<void> {
  const code = stripTypeScriptTypes(readFileSync(join(import.meta.dirname, 'fluid-page.ts'), 'utf8'));
  const waiting: Promise<void>[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (req.method === 'POST') {
      const parts: Buffer[] = [];
      waiting.push(new Promise((done) => {
        req.on('data', (d: Buffer) => parts.push(d));
        req.on('end', () => {
          writeFileSync(join(folder, `${url.searchParams.get('name')!.replace(/[^\w-]/g, '')}.f32`), Buffer.concat(parts));
          res.end('ok');
          done();
        });
      }));
      return;
    }
    if (url.pathname === '/fluid.js') return void res.setHeader('content-type', 'text/javascript').end(code);
    res.setHeader('content-type', 'text/html').end('<!doctype html><title>fluid</title>');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const port = (server.address() as { port: number }).port;
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
  try {
    const page = await browser.newPage();
    page.on('console', (m) => (m.text().startsWith('::') ? said(m.text().slice(2)) : m.type() === 'error' && console.log(m.text().slice(0, 600))));
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.evaluate(
      async ({ job, from }) => {
        const { run } = (await import(from)) as { run(job: unknown, said: (t: string) => void, send: (name: string, data: ArrayBuffer) => Promise<void>): Promise<void> };
        await run(job, (t) => console.log(`::${t}`), async (name, data) => void (await fetch(`/put?name=${name}`, { method: 'POST', body: data })));
      },
      { job, from: `http://127.0.0.1:${port}/fluid.js` },
    );
    await Promise.all(waiting);
  } finally {
    await browser.close();
    server.close();
  }
}

// ---------------------------------------------------------------- what comes out

/** One picture: for every point its own fire, light from the left and from the right, the sky's, the ground's, how much of what is behind it is hidden, the share of dust, and where it moves to (points a step). */
export interface Frame {
  readonly wide: number;
  readonly high: number;
  readonly fire: Float32Array;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sky: Float32Array;
  readonly ground: Float32Array;
  readonly cover: Float32Array;
  readonly dust: Float32Array;
  readonly moves: Float32Array;
}

export interface Clouds {
  readonly job: FluidJob;
  /** After which steps the pictures were taken, as if the box were at its finest. */
  readonly steps: readonly number[];
  readonly frame: (k: number) => Frame;
}

/** The pictures of a job that has been worked out. */
export function cloudsOf(name: string): Clouds {
  const folder = join(CLOUDS, name);
  const job = JSON.parse(readFileSync(join(folder, 'job.json'), 'utf8')) as FluidJob;
  const { wide, high, across } = job.picture;
  const all = wide * high;
  // Cells a step as points of the picture.
  const points = wide / (across * job.grid[1]);
  return {
    job,
    steps: job.frames.map((f) => (f * (job.finest ?? TALL)) / job.grid[1]),
    frame: (k) => {
      const from = floats(join(folder, `${name}-${String(k).padStart(3, '0')}.f32`));
      const out = { wide, high, ...Object.fromEntries(['fire', 'left', 'right', 'sky', 'ground', 'cover', 'dust'].map((n) => [n, new Float32Array(all)])), moves: new Float32Array(all * 2) } as unknown as Frame;
      for (let i = 0; i < all; i++) {
        const at = i * 12;
        for (const [c, n] of (['fire', 'left', 'right', 'cover', 'sky', 'ground'] as const).entries()) out[n][i] = from[at + c]! / job.rays;
        const met = from[at + 11]!;
        if (met <= 0) continue;
        out.dust[i] = from[at + 10]! / met;
        out.moves[i * 2] = (from[at + 8]! / met) * points;
        out.moves[i * 2 + 1] = (-from[at + 9]! / met) * points;
      }
      return out;
    },
  };
}

type Rgb = readonly [number, number, number];
/** The colour of heat as film saw it: dark red, orange, yellow, white. */
const hot = (v: number): Rgb => [v, v ** 1.55 * 0.42, v ** 2.3 * 0.1];
const film = (v: number): number => {
  const x = Math.max(0, v) * 0.72;
  return Math.round(255 * Math.min(1, ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2)));
};

/** Every picture as the level might show it at night and in a low sun: for the eye, not for the level. */
async function sheet(name: string, out: string, only?: readonly number[]): Promise<void> {
  const clouds = cloudsOf(name);
  const which = only ?? clouds.steps.map((_, k) => k).filter((k) => k % Math.max(1, Math.ceil(clouds.steps.length / 12)) === 0);
  const { wide, high } = clouds.job.picture;
  const columns = Math.min(6, which.length);
  const rows = Math.ceil(which.length / columns);
  const looks: readonly { readonly sun: Rgb; readonly other: Rgb; readonly sky: Rgb; readonly ground: Rgb; readonly fire: number; readonly behind: Rgb }[] = [
    { sun: [0.1, 0.12, 0.17], other: [0.02, 0.02, 0.03], sky: [0.02, 0.026, 0.04], ground: [0.05, 0.02, 0.006], fire: 1, behind: [0.012, 0.015, 0.024] },
    { sun: [1.25, 0.66, 0.36], other: [0.05, 0.05, 0.07], sky: [0.16, 0.17, 0.22], ground: [0.05, 0.035, 0.03], fire: 0.5, behind: [0.34, 0.25, 0.22] },
  ];
  const b = Buffer.alloc(wide * columns * high * rows * looks.length * 3);
  which.forEach((k, n) => {
    const f = clouds.frame(k);
    looks.forEach((l, part) => {
      const [x0, y0] = [(n % columns) * wide, (Math.floor(n / columns) + part * rows) * high];
      for (let i = 0; i < wide * high; i++) {
        const own = hot(f.fire[i]! * l.fire);
        const at = ((y0 + Math.floor(i / wide)) * wide * columns + x0 + (i % wide)) * 3;
        const white = 1 - 0.3 * f.dust[i]!;
        for (let c = 0; c < 3; c++) {
          const tint = [1, white, white * white][c]!;
          b[at + c] = film(own[c]! + tint * (f.left[i]! * l.sun[c]! + f.right[i]! * l.other[c]! + f.sky[i]! * l.sky[c]! + f.ground[i]! * l.ground[c]!) + (1 - f.cover[i]!) * l.behind[c]!);
        }
      }
    });
  });
  const shrink = Math.min(1, 1900 / (wide * columns));
  await sharp(b, { raw: { width: wide * columns, height: high * rows * looks.length, channels: 3 } }).resize({ width: Math.round(wide * columns * shrink) }).jpeg({ quality: 90 }).toFile(out);
  const numbers = which.map((k) => {
    const f = clouds.frame(k);
    const most = (a: Float32Array): string => [...a].sort((p, q) => q - p)[Math.floor(a.length * 0.002)]!.toFixed(2);
    return `${k}@${Math.round(clouds.steps[k]!)}: fire ${most(f.fire)}, left ${most(f.left)}, sky ${most(f.sky)}, moves ${most(f.moves)}`;
  });
  console.log(numbers.join('\n'));
  said(`sheet: ${out}`);
}

if (import.meta.main) {
  const plan = process.argv[2] ?? '';
  const name = option('--as') ?? plan;
  const rough = process.argv.includes('--rough');
  const folder = join(CLOUDS, name);
  const at = option('--at')?.split(',').map(Number);
  if (!process.argv.includes('--sheet')) {
    const whole = { ...jobOf(plan, rough), name };
    const job = at ? { ...whole, frames: whole.frames.filter((_, k) => at.includes(k)) } : whole;
    mkdirSync(folder, { recursive: true });
    for (const f of readdirSync(folder)) if (f.endsWith('.f32')) rmSync(join(folder, f));
    writeFileSync(join(folder, 'job.json'), JSON.stringify(job));
    await simulate(job, folder);
  }
  if (!existsSync(join(folder, 'job.json'))) throw new Error(`nothing in ${folder}`);
  await sheet(name, option('--out') ?? join(folder, 'sheet.jpg'));
}
