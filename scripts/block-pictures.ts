/**
 * Pictures of the block designs that are earned, as the Extras page shows them:
 * content/shared/block-previews/<id>.jpg. Each is a small pile on the real board, in the colours of
 * a world that suits it (`blocks` in view-world.ts); `own` is the same pile in the blocks of four
 * worlds, side by side. Take one again whenever its design changes.
 *
 *   node scripts/block-pictures.ts [design...]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchChrome, ROOT } from './capture.ts';

const [WIDTH, HEIGHT] = [720, 480];

/** A design and the world in whose colours it is shown. */
const WORLDS: Readonly<Record<string, string>> = {
  knit: 'christmas-eve',
  houses: 'sundog-coast',
  kintsugi: 'luminous-tide',
  meter: 'future-nights',
  lava: 'ember-core',
  planet: 'star-atlas',
  damascus: 'dark-storm',
  stars: 'event-horizon',
  moonlight: 'frozen-kingdom',
  gold: 'golden-steppe',
};
/** The worlds whose own blocks stand for all the others. */
const OWN = ['frozen-kingdom', 'northern-lights', 'golden-steppe', 'ancient-garden'];

const all = [...Object.keys(WORLDS), 'own'];
const asked = process.argv.slice(2);
const unknown = asked.filter((id) => !all.includes(id));
if (unknown.length > 0) {
  console.error(`no picture is known for: ${unknown.join(', ')} (there are ${all.join(', ')})`);
  process.exit(2);
}

const out = join(ROOT, 'content/shared/block-previews');
const taken = mkdtempSync(join(tmpdir(), 'blocks-'));

/** The pile in this world, in its own blocks or in a design. */
function photograph(world: string, design?: string): Buffer {
  const name = design ?? 'own';
  const args = [join(ROOT, 'scripts/view-world.ts'), world, 'blocks', ...(design ? ['--blocks', design] : []), '--bare', '--full', '--size', `${WIDTH}x${HEIGHT}`, '--columns', '1', '--name', name, '--out', taken];
  const run = spawnSync(process.execPath, args, { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`${world}, ${name}: ${run.stdout}\n${run.stderr}`);
  return readFileSync(join(taken, `${world}-${name}.jpg`));
}

/** Slanted strips of several pictures, one beside the other. */
async function inStrips(pictures: readonly Buffer[]): Promise<Buffer> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    const slant = 7;
    const edge = (i: number): number => (i === 0 ? -slant : i === pictures.length ? 100 + slant : (i / pictures.length) * 100);
    const strips = pictures.map((p, i) => `<img src="data:image/jpeg;base64,${p.toString('base64')}" style="clip-path:polygon(${edge(i) + slant}% 0,${edge(i + 1) + slant}% 0,${edge(i + 1) - slant}% 100%,${edge(i) - slant}% 100%)">`);
    await page.setContent(`<style>body{margin:0;background:#000}img{position:absolute;inset:0}</style>${strips.join('')}`);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    return await page.screenshot({ type: 'jpeg', quality: 88 });
  } finally {
    await browser.close();
  }
}

mkdirSync(out, { recursive: true });
try {
  for (const id of asked.length > 0 ? asked : all) {
    const world = WORLDS[id];
    writeFileSync(join(out, `${id}.jpg`), world ? photograph(world, id) : await inStrips(OWN.map((w) => photograph(w))));
    console.log(`${id}: in the colours of ${world ?? OWN.join(', ')}`);
  }
} finally {
  rmSync(taken, { recursive: true, force: true });
}
