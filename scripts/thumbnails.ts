/**
 * Stage artwork: renders each stage's world (menu view, no playfield) in Chrome with the real
 * GPU and saves content/stages/<id>/previews/thumb.jpg, recording it as the stage thumbnail, and
 * previews/backdrop.jpg (2560×1080), the picture menus show behind world select.
 *
 * The pictures have to look like the game. Many worlds change as you play, and none is ever seen in
 * play the way a menu builds it, so each is taken as it is 60 % into a run, when the night the run
 * began with has just gone (DAYLIGHT.fullAt in src/rendering/environments/daylight.ts). MOMENTS
 * lists the worlds that need another moment. Whenever a world's look changes, take its pictures again.
 *
 * Usage: npm run content:thumbnails -- [--stages a,b] [--progress 0.6] [--settle 30] [--backdrops-only]
 * Requires a test build (npm run build:test); the preview server is started if needed.
 * --port and --dist capture a private test build instead (as in stage-shots.ts).
 * --settle is seconds of the world's own time: its clock runs as fast as the world can be drawn and
 * stands still for the pictures, so slow changes are over and nobody waits for them.
 * --out <dir> changes no world: the pictures go into a folder of that directory, to compare them with
 * the ones the world has. With --moments 20,30,40 they are of those seconds, to choose the moment
 * from (a herd in the frame, a whale passing).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureServer, launchChrome, openGame, opt, ROOT, type ClockedPage } from './capture.ts';

const only = opt('stages', '').split(',').filter(Boolean);
const backdropsOnly = process.argv.includes('--backdrops-only');
const candidates = opt('moments', '').split(',').filter(Boolean).map(Number);
const out = opt('out', '');
if (candidates.length > 0 && !out) throw new Error('--moments needs --out <dir>');
const port = opt('port', '4174');
const dist = opt('dist', 'dist-test');

interface Moment {
  /** How far on the run is (0..1). */
  readonly progress?: number;
  /** Seconds the world has been running. */
  readonly settle?: number;
  /** In the light a run has earned by then, for a world whose best hour is an early one; without it the picture has the full day. */
  readonly earned?: boolean;
  /** Something that only happens now and then, set off so many seconds before the picture. */
  readonly event?: Happening | readonly Happening[];
}
type Happening = (HandleEvent | LayerEvent) & { readonly before: number };
/** A call to the handle that a world's component keeps in test builds (`userData[handle]`). */
interface HandleEvent {
  readonly handle: string;
  readonly call: string;
  readonly args: readonly (string | number)[];
}
/** What living.json calls in, called in by us: the layer's own action. */
interface LayerEvent {
  readonly layer: string;
  readonly action: string;
  readonly params?: Readonly<Record<string, number | string>>;
}
const USUAL = { progress: 0.6, settle: 30 } as const;
const MOMENTS: Readonly<Record<string, Moment>> = {
  // The first sun on the summits, mist on the lake, and an eagle.
  'alpine-horizon': { progress: 0.36, settle: 24, earned: true },
  // The first sun beside the pagoda, its rays in the mist, and the cherry in its light.
  'ancient-garden': { progress: 0.37, settle: 20, earned: true },
  // A great cloud stands over the burning city, the red sun hangs in the smoke beside it.
  'broken-skyline': { progress: 0.09, settle: 18, earned: true, event: { layer: 'air', action: 'burst', params: { what: 'great' }, before: 11 } },
  // Santa past the star of the tree, the moon over the mountain, the cottage lit.
  'christmas-eve': { progress: 0.4, settle: 26, earned: true, event: { layer: 'team', action: 'pass', before: 18.3 } },
  // The star whale above the planet.
  'celestial-drift': { settle: 73 },
  // By night: the lightning has found the ship and the cold fire runs over her rigging, while a second bolt goes into the open sea.
  'dark-storm': { progress: 0.03, settle: 14, earned: true, event: [{ handle: 'storm', call: 'find', args: [], before: 3 }, { handle: 'storm', call: 'force', args: [3, -27, 850], before: 0.1 }] },
  // The sun just over the hills, and five burners lit.
  'dawn-patrol': { progress: 0.42, settle: 24, earned: true, event: { layer: 'balloons', action: 'burst', params: { count: 5, hold: 6 }, before: 3.4 } },
  // The dead closing in from both sides, and a bat.
  'dead-acre': { settle: 66 },
  // The sun lies on the rim and the first mountains, the plain is still blue, and under the Earth a stone has thrown its dust up into the light.
  'earthlight': { progress: 0.55, settle: 16, earned: true, event: { layer: 'days', action: 'show', before: 3.3 } },
  // The first grey of the morning: the fountains leap, the lava still gives all the light on the ground.
  'ember-core': { progress: 0.27, settle: 16, earned: true, event: { layer: 'land', action: 'burst', params: { power: 1.7, long: 1.8 }, before: 1.7 } },
  // By night: a hard blow of the hammer, sparks up to the rafters, and the furnace flares up.
  'ember-foundry': { progress: 0.1, settle: 20, earned: true, event: { layer: 'hall', action: 'burst', params: { power: 1.3, long: 1.6, blow: 1.35 }, before: 0.27 } },
  // The first sun in the mist: the stag calls, and light has run through the ground to the mushrooms.
  'enchanted-wilderness': { progress: 0.37, settle: 26, earned: true, event: [{ layer: 'herd', action: 'reveal', before: 2.7 }, { layer: 'foxfire', action: 'pass', params: { column: 2 }, before: 1.5 }, { layer: 'foxfire', action: 'pass', params: { column: 8 }, before: 1.3 }] },
  // By night: a wave of fire on both quays, the altars and the signal fires on the aqueduct are lit, and the galley raises her oars.
  'eternal-city': { progress: 0.03, settle: 20, earned: true, event: [{ layer: 'city', action: 'pass', params: { signals: 1 }, before: 3.4 }, { layer: 'galley', action: 'show', before: 2.2 }, { layer: 'city', action: 'burst', before: 1.3 }] },
  // The golden moon goes down in the rosy band over the earth's shadow; a QUAD has folded the clouds, and its cranes rise.
  'folded-sky': { progress: 0.5, settle: 24, earned: true, event: { layer: 'air', action: 'show', before: 3.9 } },
  // The sun low over the ridges, its light in the ice, and the bears before its reflection.
  'frozen-kingdom': { progress: 0.46, settle: 12, earned: true },
  // The horses, near and far.
  'golden-steppe': { settle: 38 },
  // Dusk: the windows and the train are lit, the hills still have the sun.
  'last-frontier': { progress: 0.5, settle: 18 },
  // The afternoon: two quetzals, out of the gate, rise before the painted temple.
  'lost-kingdom': { progress: 0.97, settle: 26, earned: true, event: { layer: 'fliers', action: 'pass', params: { who: 'gate' }, before: 5.1 } },
  // The sun comes over the cliff, small and white in its blue glow, and the helicopter hangs beside it.
  'morning-on-mars': { progress: 0.32, settle: 24, earned: true, event: [{ layer: 'helicopter', action: 'reveal', before: 4 }, { layer: 'dust', action: 'pass', before: 1.6 }] },
  // The caravan.
  'moving-sands': { settle: 46 },
  // The sky turns violet and every lamp still burns: the great show of the New Year at its height, on both sides, and once more in the lagoon.
  'open-arms': { progress: 0.45, settle: 24, earned: true, event: { layer: 'fireworks', action: 'show', before: 2.9 } },
  // The sky is red before the sun, the mist lies in the valley, and three fires burn on every tower as far as one can see.
  'ten-thousand-li': { progress: 0.52, settle: 24, earned: true, event: { layer: 'air', action: 'show', params: { fires: 3 }, before: 4.2 } },
  // The moon low over the gallery in a violet sky, and light on its way through the lanterns of the garden.
  'crane-castle': { progress: 0.2, settle: 24, earned: true, event: { layer: 'air', action: 'burst', params: { strength: 1 }, before: 1.4 } },
  // The other express on the far shore of the lake, its engine in the moonlight.
  'night-train': { progress: 0.3, settle: 45, event: { layer: 'express', action: 'pass', params: { coaches: 8 }, before: 3.95 } },
  // Three elk at the water.
  'northern-lights': { settle: 28 },
  // By night, just after four rows: the past shines through, both pyramids in white and gold, and the jackal howls before the king.
  'ozymandias': { progress: 0.03, settle: 30, earned: true, event: [{ layer: 'jackal', action: 'pass', params: { way: 0 }, before: 25.2 }, { layer: 'jackal', action: 'reveal', before: 2.6 }, { layer: 'pyramid', action: 'burst', params: { share: 1 }, before: 2.4 }] },
  // The walking refinery in its stride.
  'red-horizon': { settle: 63 },
  // Its whales come one after another; the last and nearest are there by now.
  'the-abyss': { progress: 0.95, settle: 34 },
  // The lion on its hill, the elephants behind one another, giraffes at the trees.
  'savanna-dawn': { settle: 36 },
  // The giant before the moon, as every run begins; it is the picture the world is known by.
  'the-veil': { progress: 0.03, settle: 12, earned: true },
  // The sun comes: every drop of the web is lit, the sky over it still violet.
  'the-web': { progress: 0.38, settle: 16, earned: true },
  // The hunter comes out of the ferns, the giants on the far bank, the flyers over the volcano.
  'valley-of-giants': { settle: 64 },
  // These four keep a dark space behind the board and close it only where there is no run.
  'echo-hollow': { progress: 0 },
  'ink-and-water': { progress: 0 },
  // And the geyser playing, with the elk beside it.
  'painted-springs': { progress: 0, settle: 40 },
  // With the penguins in their column.
  'sundog-coast': { progress: 0, settle: 52 },
  // A great billow of the wall curls over, lit from the side.
  'wall-of-sand': { settle: 20 },
};

interface Page extends ClockedPage {
  __GAME__: {
    updateSection(section: string, patch: Record<string, unknown>): void;
    shell: {
      previewProgress: number | null;
      stageManager: { show(id: string, o: unknown): Promise<boolean> };
      renderSystem: {
        scene: { traverse(visit: (o: { userData: Record<string, Record<string, (...args: unknown[]) => void> | undefined> }) => void): void };
        environments: { playing: boolean; current: { layers(): { id: string; call(info: unknown): void }[] } | null };
      };
    };
  };
}

const server = await ensureServer(port, dist);
const browser = await launchChrome();
try {
  const stages = readdirSync(join(ROOT, 'content/stages')).filter((id) => existsSync(join(ROOT, 'content/stages', id, 'stage.json')));
  for (const id of stages) {
    if (only.length > 0 && !only.includes(id)) continue;
    const moment: Moment = { ...USUAL, ...MOMENTS[id] };
    // A page of its own: every world starts from the same second, whatever was photographed before it.
    // It lives in the wide format, the one that shows most: what is out of the frame may stand still.
    const { page, live } = await openGame(browser, port, { width: 1280, height: 540 });
    await page.addStyleTag({ content: '.ui-layer { display: none !important; }' });
    const shown = await page.evaluate(async ({ id, progress, earned }) => {
      const { __GAME__: game, __seed } = window as unknown as Page;
      // Music plays in real time and calls creatures in; without it the world's own clock decides.
      game.updateSection('audio', { enabled: false, musicPreview: false });
      // The world itself behind the menu, not the picture this is about to take.
      game.updateSection('interface', { liveWorldPreviews: true });
      game.shell.previewProgress = progress;
      // The renderer says every frame whether a run is on; here one is, though nobody plays.
      if (earned) Object.defineProperty(game.shell.renderSystem.environments, 'playing', { get: () => true, set: () => undefined });
      __seed();
      const ok = await game.shell.stageManager.show(id, { transition: 0 });
      __seed();
      return ok;
    }, { id, progress: Number(opt('progress', String(moment.progress))), earned: moment.earned === true });
    if (!shown) throw new Error(`${id} could not be shown`);
    let lived = 0;
    const events = [moment.event ?? []].flat().sort((a, b) => b.before - a.before);
    /** Brings the world to this second of its own time, its events set off before it. */
    const at = async (second: number): Promise<void> => {
      for (const event of events) {
        const quiet = Math.max(0, second - event.before - lived);
        await live(quiet);
        lived += quiet;
        await page.evaluate(({ event, time }) => {
          const { scene, environments } = (window as unknown as Page).__GAME__.shell.renderSystem;
          if ('handle' in event) return scene.traverse((o) => o.userData[event.handle]?.[event.call]?.(...event.args));
          const layer = environments.current?.layers().find((l) => l.id === event.layer);
          if (!layer) throw new Error(`no layer "${event.layer}"`);
          layer.call({ action: event.action, params: event.params ?? {}, trigger: 'review', strength: 1, time });
        }, { event, time: second - event.before });
      }
      await live(second - lived);
      lived = second;
    };
    if (candidates.length > 0) {
      mkdirSync(out, { recursive: true });
      for (const second of candidates) {
        await at(second);
        await page.screenshot({ path: join(out, `${id}-${second}s.jpg`), type: 'jpeg', quality: 84 });
      }
      console.log(`${id}: ${candidates.length} moments in ${out}`);
      await page.close();
      continue;
    }
    await at(Number(opt('settle', String(moment.settle))));
    const world = join(ROOT, 'content/stages', id);
    const folder = out ? join(out, id) : join(world, 'previews');
    mkdirSync(folder, { recursive: true });
    /** The same second in this size: the camera reframes for it, the clock stands still. */
    const shoot = async (file: string, width: number, height: number, quality: number): Promise<void> => {
      await page.setViewportSize({ width, height });
      await live(0);
      await page.screenshot({ path: join(folder, file), type: 'jpeg', quality });
    };
    // The wide picture menus show behind world select when live previews are off (21:9), and the card.
    await shoot('backdrop.jpg', 2560, 1080, 80);
    if (!backdropsOnly) await shoot('thumb.jpg', 960, 540, 84);
    await page.close();
    console.log(`${id}: thumb.jpg and backdrop.jpg in ${folder}`);
    if (out) continue;
    const manifestPath = join(world, 'stage.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    if (manifest.thumbnail !== 'previews/thumb.jpg') {
      manifest.thumbnail = 'previews/thumb.jpg';
      writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    }
  }
} finally {
  await browser.close();
  server?.kill();
}
