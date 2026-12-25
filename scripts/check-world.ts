/**
 * Checks one world without checking the whole project: its own tests, its build as the game builds
 * it (src/stages/worlds.test.ts), the manifest checks, its track, its licence rows, and the types and
 * lint of its folder. About twenty seconds.
 *
 *   node scripts/check-world.ts <world> [tests] [types] [lint]   all three when none is named
 *   node scripts/check-world.ts <world> look night day quad …    pictures; the arguments of view-world.ts
 *
 * The machine is shared: a part starts only when there is memory for it, and ends itself and is
 * tried once more when memory runs short while it works.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { freemem, totalmem } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
/** Percent of the memory in use above which nothing starts (pictures need a browser), and above which a part ends itself. */
const ROOM = { pictures: 86, rest: 88, brake: 91 };
/** Percent below which the parts run side by side. */
const PLENTY = 80;

const [id = '', ...want] = process.argv.slice(2);
const folder = join(ROOT, 'content', 'stages', id);
if (!/^[a-z0-9-]+$/.test(id) || !existsSync(folder)) {
  console.error(`${id ? `no world "${id}"\n` : ''}usage: node scripts/check-world.ts <world> [tests] [types] [lint] | <world> look <shots…>`);
  process.exit(2);
}

type Part = 'tests' | 'types' | 'lint' | 'look';
interface Result {
  readonly part: Part;
  readonly ok: boolean;
  readonly out: string;
  readonly seconds: number;
  /** It ended itself because the machine was short of memory. */
  readonly braked: boolean;
}

const used = (): number => 100 * (1 - freemem() / totalmem());
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function room(limit: number): Promise<void> {
  for (let i = 0; used() > limit; i++) {
    if (i >= 160) {
      console.error(`no room: ${used().toFixed(0)} % of the memory is in use. Try again in a few minutes.`);
      process.exit(3);
    }
    if (i % 40 === 0) console.log(`memory at ${used().toFixed(0)} %: waiting`);
    await sleep(1500);
  }
}

function run(part: Part, args: readonly string[], env: Record<string, string> = {}): Promise<Result> {
  return new Promise((done) => {
    const start = Date.now();
    const child = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env, NO_COLOR: '1', FORCE_COLOR: '0' }, windowsHide: true });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out += d.toString()));
    const limit = setTimeout(() => child.kill(), 4 * 60_000);
    let high = 0;
    let braked = false;
    const brake = setInterval(() => {
      high = used() > ROOM.brake ? high + 1 : 0;
      if (high < 4 || braked) return;
      braked = true;
      child.kill();
    }, 250);
    child.on('close', (code) => {
      clearTimeout(limit);
      clearInterval(brake);
      done({ part, ok: code === 0, out, braked, seconds: (Date.now() - start) / 1000 });
    });
  });
}

const sources = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts'))
  .map((f) => join(folder, f));

const parts: Record<Part, () => Promise<Result>> = {
  look: () => run('look', ['scripts/view-world.ts', id, ...want.slice(1)]),
  tests: () => run('tests', ['node_modules/vitest/vitest.mjs', 'run', `content/stages/${id}/`, 'src/stages/worlds.test.ts', 'src/stages/content.test.ts', 'src/stages/assetLicenses.test.ts', 'src/audio/sequencer/composition.test.ts'], { WORLD: id }),
  types: () => {
    // The world alone, against the app's rules: a third of the time and memory of the whole project.
    const dir = join(ROOT, 'node_modules', '.tmp');
    mkdirSync(dir, { recursive: true });
    const config = join(dir, `tsconfig.world-${id}.json`);
    writeFileSync(config, JSON.stringify({ extends: '../../tsconfig.app.json', compilerOptions: { incremental: false }, include: [`../../content/stages/${id}`, '../../src/**/*.d.ts'], exclude: [] }));
    return run('types', ['node_modules/typescript/bin/tsc', '-p', config, '--pretty', 'false']);
  },
  lint: () => (sources.length > 0 ? run('lint', ['node_modules/eslint/bin/eslint.js', ...sources]) : Promise.resolve({ part: 'lint', ok: true, out: '', braked: false, seconds: 0 })),
};

const isPart = (name: string): name is Part => name === 'tests' || name === 'types' || name === 'lint';
const asked: Part[] = want[0] === 'look' ? ['look'] : want.length > 0 ? want.filter(isPart) : ['tests', 'types', 'lint'];
if (want[0] !== 'look' && asked.length < want.length) {
  console.error(`unknown part: ${want.filter((w) => !isPart(w)).join(', ')} (tests, types, lint or look)`);
  process.exit(2);
}
const limit = asked[0] === 'look' ? ROOM.pictures : ROOM.rest;
await room(limit);
const results: Result[] = [];
if (used() < PLENTY) results.push(...(await Promise.all(asked.map((p) => parts[p]()))));
else for (const p of asked) results.push(await parts[p]());
for (let i = 0; i < results.length; i++) {
  if (!results[i]!.braked) continue;
  console.log(`${results[i]!.part}: ended, the machine was short of memory; once more`);
  await sleep(5000);
  await room(limit);
  results[i] = await parts[results[i]!.part]();
}

for (const r of results) {
  const text = r.out
    .split('\n')
    .filter((line) => !/^\s*at .*node_modules/.test(line))
    .join('\n')
    .trim();
  console.log(`\n==== ${r.part}: ${r.ok ? 'ok' : 'FAILED'} (${r.seconds.toFixed(1)} s)`);
  if (!r.ok) console.log(text.length > 14_000 ? `${text.slice(0, 7000)}\n…\n${text.slice(-7000)}` : text);
  else if (r.part === 'tests') console.log(text.split('\n').slice(-6).join('\n'));
  else if (r.part === 'look') console.log(text);
}
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
