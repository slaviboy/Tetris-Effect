/**
 * The pictures in README.md: the game as it is played in some of its worlds and modes, its menus, and
 * how it looks on a phone, into docs/screenshots/. Take them again when something they show changes
 * its look.
 *
 * Usage: npm run content:readme -- [--only moving-sands,mode-bomb,main-menu] [--out <dir>]
 * Requires a test build (npm run build:test); the preview server is started if needed.
 *
 * The built-in player plays a real game of Marathon in each world, and one of each mode where that
 * mode is at home. The game's clock only moves when this script says so, so a picture comes out the
 * same every time.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ensureServer, launchChrome, openGame, opt, ROOT, type ClockedPage } from './capture.ts';

/** A game in a world, photographed while a piece falls. */
interface Shot {
  /** How far on the run is: a run begins at night (0) and has its full light from 0.6. */
  readonly progress: number;
  /** Seconds the world has been running by then. */
  readonly at: number;
  /** Pieces played before. */
  readonly pieces: number;
  /** Photographs a QUAD instead, so many seconds after the drop. */
  readonly quad?: number;
}
const GAMES: Readonly<Record<string, Shot>> = {
  'savanna-dawn': { progress: 1, at: 40, pieces: 18 },
  'moving-sands': { progress: 1, at: 46, pieces: 19 },
  'the-abyss': { progress: 0.95, at: 34, pieces: 17 },
  'northern-lights': { progress: 0.6, at: 44, pieces: 16, quad: 0.2 },
  'last-frontier': { progress: 0.5, at: 24, pieces: 20 },
  'golden-steppe': { progress: 1, at: 38, pieces: 14 },
  'wardens-spire': { progress: 0.6, at: 30, pieces: 18 },
  'frozen-kingdom': { progress: 0.46, at: 30, pieces: 17 },
  'christmas-eve': { progress: 0.4, at: 34, pieces: 18 },
  'ember-core': { progress: 0.24, at: 30, pieces: 17 },
  'ember-foundry': { progress: 0.1, at: 30, pieces: 18 },
  'the-veil': { progress: 0.03, at: 13, pieces: 16 },
  'ancient-garden': { progress: 0.5, at: 30, pieces: 18 },
  'the-web': { progress: 0.9, at: 30, pieces: 17 },
  'dark-storm': { progress: 0.03, at: 27, pieces: 17, quad: 1.2 },
  'enchanted-wilderness': { progress: 0.03, at: 30, pieces: 17, quad: 2.6 },
  'morning-on-mars': { progress: 0.3, at: 30, pieces: 17, quad: 4.2 },
  'eternal-city': { progress: 0.03, at: 30, pieces: 17, quad: 2.8 },
  'ozymandias': { progress: 0.03, at: 30, pieces: 17, quad: 2.2 },
  'dawn-patrol': { progress: 0.3, at: 30, pieces: 17, quad: 2.6 },
  'open-arms': { progress: 0.42, at: 30, pieces: 17, quad: 2.8 },
  'ten-thousand-li': { progress: 0.03, at: 30, pieces: 17, quad: 4.4 },
  'broken-skyline': { progress: 0.56, at: 30, pieces: 17, quad: 7 },
  'crane-castle': { progress: 0.03, at: 30, pieces: 17, quad: 1.5 },
  'earthlight': { progress: 0.5, at: 30, pieces: 17, quad: 4 },
  'lost-kingdom': { progress: 0.97, at: 30, pieces: 17, quad: 5.1 },
  'star-atlas': { progress: 0.6, at: 30, pieces: 17 },
  'night-train': { progress: 0.03, at: 25, pieces: 9 },
  'alpine-horizon': { progress: 0.42, at: 36, pieces: 17 },
  'wall-of-sand': { progress: 0.45, at: 30, pieces: 18 },
};
/** A game of a mode, in the world it is at home in, photographed when it shows what it is about. */
interface ModeShot {
  readonly world: string;
  readonly progress: number;
  readonly at: number;
  readonly pieces: number;
  readonly seed: number;
  /** Plays on until this has happened once more in the game (a count of src/progress/tally.ts), and waits so many seconds. */
  readonly until?: readonly [count: string, seconds: number];
  /** Photographs a QUAD in a pile with these marked blocks instead, so many seconds after the drop. */
  readonly quad?: { readonly heights: readonly number[]; readonly marks: readonly (readonly [x: number, y: number, mark: number])[]; readonly seconds: number };
}
const MODES: Readonly<Record<string, ModeShot>> = {
  // A round bomb, a cross and a square one (`MARK` in src/game/mods/config.ts), as they go off.
  bomb: { world: 'ember-core', progress: 0.24, at: 30, pieces: 12, seed: 11, quad: { heights: [8, 9, 9, 8, 10, 9, 8, 8, 7, 0], marks: [[1, 3, 2], [4, 3, 1], [7, 3, 3]], seconds: 0.1 } },
  gravityFlip: { world: 'luminous-tide', progress: 0.3, at: 30, pieces: 16, seed: 7, until: ['flips', 1.4] },
  darkness: { world: 'echo-hollow', progress: 0.03, at: 30, pieces: 22, seed: 7 },
  purification: { world: 'blackwater', progress: 0.1, at: 30, pieces: 20, seed: 5 },
  mystery: { world: 'enchanted-wilderness', progress: 0.4, at: 30, pieces: 14, seed: 2, until: ['surprises', 1.6] },
  hexagons: { world: 'coral-shallows', progress: 0.9, at: 30, pieces: 17, seed: 7 },
  triangles: { world: 'folded-sky', progress: 0.9, at: 30, pieces: 17, seed: 7 },
};
/** The same in the hand, on a phone held upright. */
const PHONES: typeof MODES = {
  marathon: { world: 'northern-lights', progress: 0.6, at: 30, pieces: 17, seed: 7 },
};
const SIZE = { width: 1600, height: 675 };
const PHONE = { size: { width: 390, height: 844 }, device: { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } };

/** Whose numbers the picture of the progress screen shows: somebody a few weeks in, made up. The day is fixed as well, for its goals. */
const TODAY = new Date('2026-12-27T19:30:00');
const PLAYER = {
  xp: 21_350,
  all: { sum: { games: 74, wins: 31, lines: 2944, quads: 86, tSpins: 6, pieces: 7580, timeMs: 7_900_000, goals: 17 }, best: { combo: 7, quads: 9, backToBack: 3, score: 184_250 } },
  modes: {
    marathon: { sum: { games: 14, wins: 6, timeMs: 2_300_000 }, best: { score: 184_250, lines: 150 } },
    zen: { sum: { games: 6, timeMs: 3_200_000 }, best: { score: 61_300 } },
    bomb: { sum: { games: 9, wins: 4, bombs: 131, timeMs: 1_100_000 }, best: { score: 52_900, blast: 2 } },
    gravityFlip: { sum: { games: 5, wins: 1, timeMs: 700_000 }, best: { score: 28_000, flips: 9 } },
    survival: { sum: { games: 7, timeMs: 600_000 }, best: { timeMs: 221_000 } },
  },
  achievements: { 'lines.100': '2026-12-03T18:10:00', quad: '2026-12-03T18:12:00', marathon: '2026-12-09T19:00:00', 'lines.1000': '2026-12-14T17:30:00', tspin: '2026-12-22T20:05:00', jelly: '2026-12-26T19:40:00' },
};

interface Page extends ClockedPage {
  __GAME__: {
    updateSection(section: string, patch: Record<string, unknown>): void;
    progressStore: { getState(): { progress: Record<string, unknown> }; setState(s: { progress: Record<string, unknown> }): void };
    shell: {
      previewProgress: number | null;
      stageManager: { show(id: string, o: { transition: number }): Promise<boolean>; activeId: string | null };
      startGame(o: { modeId: string; variantId: string; stageId: string; seed: number }): void;
      playMode(modeId: string): void;
      aiStep(): boolean;
      tally: { counts: Record<string, number> };
      session: {
        status: string;
        mode: { id: string };
        handleAction(action: string, down: boolean, t: number): void;
        engine: { board: { width: number; height: number; marks: Uint8Array }; snapshot(): Record<string, unknown>; restore(s: Record<string, unknown>): void };
      } | null;
    };
  };
}

const only = opt('only', '').split(',').filter(Boolean);
const wanted = (name: string): boolean => only.length === 0 || only.includes(name);
const out = opt('out', join(ROOT, 'docs/screenshots'));
const port = opt('port', '4174');
const server = await ensureServer(port, opt('dist', 'dist-test'));
const browser = await launchChrome();
mkdirSync(out, { recursive: true });

type Game = Awaited<ReturnType<typeof openGame>>;

/** The game's main menu with this world behind it, itself or as a picture, without sound: music plays in real time, this clock does not. */
async function enter(world: string, progress: number | null, live = true, on: { size: typeof SIZE; device?: (typeof PHONE)['device'] } = { size: SIZE }): Promise<Game> {
  const game = await openGame(browser, port, on.size, on.device);
  const shown = await game.page.evaluate(async ({ world, progress, live }) => {
    const { __GAME__: h, __seed } = window as unknown as Page;
    h.updateSection('audio', { enabled: false, musicPreview: false });
    h.updateSection('interface', { liveWorldPreviews: live });
    h.updateSection('setup', { stageId: world });
    h.shell.previewProgress = progress;
    if (!live) return true;
    __seed();
    const ok = await h.shell.stageManager.show(world, { transition: 0 });
    __seed();
    return ok;
  }, { world, progress, live });
  if (!shown) throw new Error(`${world} could not be shown`);
  return game;
}

const running = async ({ page, live }: Game): Promise<void> => {
  while ((await page.evaluate(() => (window as unknown as Page).__GAME__.shell.session?.status)) !== 'running') await live(0.2);
};

/** The built-in player puts down a piece, and half a second passes. */
const piece = async ({ page, live }: Game): Promise<void> => {
  await page.evaluate(() => (window as unknown as Page).__GAME__.shell.aiStep());
  await live(0.5);
};

/** The next piece on its way down. */
const onItsWay = async ({ page, live }: Game): Promise<void> => {
  const press = (down: boolean): Promise<void> => page.evaluate((d) => (window as unknown as Page).__GAME__.shell.session?.handleAction('softDrop', d, performance.now()), down);
  await live(1.2);
  await press(true);
  await live(0.35);
  await press(false);
  await live(0.6);
};

/** The picture, once the notes in the corner and the messages over the well are gone: they go by the wall clock, and the game waits for them. */
const photograph = async ({ page }: Game, name: string): Promise<void> => {
  await page.waitForFunction(() => !document.querySelector('.toasts > *, .callout'));
  // It was played without sound, which the speaker over the game need not say.
  await page.evaluate(() => (window as unknown as Page).__GAME__.updateSection('audio', { enabled: true }));
  await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 });
};

/** Four rows that lack one column, with a pile on them, and the long piece that is dropped into it. */
async function dropQuad({ page, live }: Game, heights: readonly number[], marks: NonNullable<ModeShot['quad']>['marks'], seconds: number): Promise<void> {
  await page.evaluate(({ heights, marks }) => {
    const { engine } = (window as unknown as Page).__GAME__.shell.session!;
    const { board } = engine;
    const cells = new Uint8Array(board.width * board.height);
    heights.forEach((h, x) => {
      for (let y = 0; y < h; y++) cells[y * board.width + x] = 1 + ((x * 5 + y * 3) % 7);
    });
    for (const [x, y, mark] of marks) board.marks[y * board.width + x] = mark;
    engine.restore({ ...engine.snapshot(), cells, active: { type: 'I', rotation: 1, x: board.width - 3, y: 15 } });
  }, { heights, marks });
  await live(0.4);
  await page.evaluate(() => (window as unknown as Page).__GAME__.shell.session?.handleAction('hardDrop', true, performance.now()));
  await live(seconds);
}

/** A game of a mode, played to its moment. */
async function playMode(game: Game, mode: string, shot: ModeShot): Promise<void> {
  const { page, live } = game;
  await live(Math.max(0, shot.at - shot.pieces * 0.5 - 6));
  await page.evaluate(({ mode, seed }) => {
    const { shell } = (window as unknown as Page).__GAME__;
    const start = shell.startGame.bind(shell);
    shell.startGame = (o) => start({ ...o, seed });
    shell.playMode(mode);
  }, { mode, seed: shot.seed });
  await running(game);
  for (let i = 0; i < shot.pieces; i++) await piece(game);
  if (shot.quad) return dropQuad(game, shot.quad.heights, shot.quad.marks, shot.quad.seconds);
  if (!shot.until) return onItsWay(game);
  const [count, seconds] = shot.until;
  const counted = (): Promise<number> => page.evaluate((id) => (window as unknown as Page).__GAME__.shell.tally.counts[id] ?? 0, count);
  const before = await counted();
  for (let i = 0; i < 400 && (await counted()) === before; i++) {
    // Between two steps the moment can pass, so time goes in small steps here.
    if (i % 5 === 0) await page.evaluate(() => (window as unknown as Page).__GAME__.shell.aiStep());
    await live(0.1);
  }
  await live(seconds);
}

try {
  for (const [world, shot] of Object.entries(GAMES)) {
    if (!wanted(world)) continue;
    const game = await enter(world, shot.progress);
    const { page, live } = game;
    // The world lives on its own up to the game, which takes about half a second a piece.
    await live(Math.max(0, shot.at - shot.pieces * 0.5 - 6));
    await page.evaluate((stageId) => (window as unknown as Page).__GAME__.shell.startGame({ modeId: 'marathon', variantId: '150', stageId, seed: 4242 }), world);
    await running(game);
    for (let i = 0; i < shot.pieces; i++) await piece(game);
    await (shot.quad === undefined ? onItsWay(game) : dropQuad(game, [7, 7, 6, 5, 5, 6, 6, 5, 4, 0], [], shot.quad));
    await photograph(game, world);
    await page.close();
    console.log(world);
  }

  for (const [shots, on, prefix] of [[MODES, { size: SIZE }, 'mode'], [PHONES, PHONE, 'phone']] as const) {
    for (const [mode, shot] of Object.entries(shots)) {
      const name = `${prefix}-${mode}`;
      if (!wanted(name)) continue;
      const game = await enter(shot.world, shot.progress, true, on);
      await playMode(game, mode, shot);
      await photograph(game, name);
      await game.page.close();
      console.log(name);
    }
  }

  if (['main-menu', 'worlds', 'modes', 'modes-new', 'mode-maker', 'progress'].some(wanted)) {
    const { page, live } = await enter('northern-lights', null, false);
    const style = (menuStyle: 'classic' | 'new'): Promise<void> => page.evaluate((s) => (window as unknown as Page).__GAME__.updateSection('interface', { menuStyle: s }), menuStyle);
    const save = (name: string): Promise<Buffer | null> => (wanted(name) ? page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 }) : Promise.resolve(null));
    const picture = (): Promise<void> => page.waitForFunction(() => document.querySelectorAll('.world-backdrop img').length === 1).then(() => page.waitForTimeout(400));
    // The mouse would choose an entry by where it happens to be.
    await page.mouse.move(4, 4);
    await page.getByTestId('menu-play').focus();
    await picture();
    await save('main-menu');
    // The new menus: the well beside a mode plays, and shows what the mode is about after a while.
    await style('new');
    await page.getByTestId('menu-play').click();
    await page.mouse.move(4, 4);
    await page.getByTestId('mode-gravityFlip').focus();
    await picture();
    await live(9);
    await save('modes-new');
    await page.keyboard.press('Escape');
    // The classic ones, which a player begins with.
    await style('classic');
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-more').click();
    await page.getByRole('tab', { name: 'Chaos', exact: true }).click();
    await page.mouse.move(4, 4);
    await page.getByTestId('mode-gravityFlip').focus();
    await picture();
    await save('modes');
    await page.keyboard.press('Escape');
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-world').click();
    await page.mouse.move(4, 4);
    await page.waitForTimeout(200);
    await page.getByTestId('world-savanna-dawn').focus();
    await picture();
    await save('worlds');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    // A mode of the player's own: the well stands on its head while rows come up.
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-more').click();
    await page.getByRole('tab', { name: 'My modes', exact: true }).click();
    await page.getByTestId('mode-new').click();
    await page.getByTestId('mod-gravityFlip').click();
    await page.getByTestId('mod-upsideDown').click();
    await page.mouse.move(4, 4);
    await picture();
    await save('mode-maker');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    await page.clock.setFixedTime(TODAY);
    await page.evaluate((player) => {
      const { progressStore } = (window as unknown as Page).__GAME__;
      progressStore.setState({ progress: { ...progressStore.getState().progress, ...player } });
    }, PLAYER);
    await page.getByTestId('menu-progress').click();
    await page.mouse.move(4, 4);
    await picture();
    await save('progress');
    await page.close();
    console.log('menus');
  }
} finally {
  await browser.close();
  server?.kill();
}
