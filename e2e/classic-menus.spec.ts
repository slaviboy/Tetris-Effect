import type { Locator, Page } from '@playwright/test';
import { MODE_CATEGORIES, MODES } from '../src/game/modes/modes';
import { test, expect, openMenu, hooks, autoplay, restPointer } from './fixtures';

/**
 * The menus as a player gets them: plain lists over the picture of a world. The ones with a card for
 * every mode are a choice in the settings and have tests of their own (modes, challenges, own-modes
 * and progress). `every-mode.spec.ts` goes through these lists into every mode there is.
 */
interface Setup {
  readonly lastMode: string;
  readonly variants: Record<string, string>;
  readonly loadout: string[];
  readonly dealHard: string;
}
interface Own {
  readonly id: string;
  readonly name: string;
  readonly recipe: { readonly mods: { id: string; strength: number }[]; readonly lines: number; readonly goal: string; readonly abilities: string[] };
}
const setup = (page: Page): Promise<Setup> => hooks<Setup>(page, 'h.getSettings().setup');
const saved = (page: Page): Promise<Own[]> => hooks<Own[]>(page, 'h.getSettings().creator.modes');
const running = (page: Page): Promise<void> => expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');
const tab = (page: Page, name: string): Locator => page.getByRole('tab', { name, exact: true });

/** Presses a row until it shows this value. */
async function turnTo(row: Locator, value: string): Promise<void> {
  const shown = row.locator('.choice-value');
  for (let i = 0; i < 40 && (await shown.textContent()) !== value; i++) await row.click();
  await expect(shown).toHaveText(value);
}

/** The tab a mode stands in. */
const tabOf = (id: string): string => MODE_CATEGORIES.find((c) => c.id === MODES.find((m) => m.id === id)?.category)?.name ?? '';

/** Into the page with the other modes. */
async function openModes(page: Page): Promise<void> {
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-more').click();
  await expect(page.getByTestId('more-modes')).toBeVisible();
  await restPointer(page);
}

/** The same after a game of one of them, with the keys: Play begins at Modes then. A pointer would take the focus. */
async function againToModes(page: Page): Promise<void> {
  await restPointer(page);
  await page.getByTestId('menu-play').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mode-more')).toBeFocused();
  await page.keyboard.press('Enter');
}

test.describe('the classic menus', () => {
  test('Play lists the five modes it always had and the two new shapes, and Modes leads to all the others, by the keys alone', async ({ page }) => {
    await openMenu(page);
    await restPointer(page);
    await page.getByTestId('menu-play').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-select')).toBeVisible();
    await expect(page.getByTestId('mode-select').locator('[data-focusable]')).toHaveText([/^Marathon/, /^Sprint/, /^Ultra/, /^Zen/, /^Practice/, /^Hexagons/, /^Triangles/, /^Modes/]);
    await expect(page.locator('.mode-tile')).toHaveCount(0);
    await expect(page.getByTestId('mode-marathon')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('mode-more')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('more-modes')).toBeVisible();

    const others = MODES.filter((m) => m.id !== 'voyage' && !['marathon', 'sprint', 'ultra', 'zen', 'practice', 'hexagons', 'triangles'].includes(m.id));
    const tabs = [...MODE_CATEGORIES.map((c) => ({ name: c.name, ids: others.filter((m) => m.category === c.id).map((m) => m.id as string) })), { name: 'Today', ids: ['daily', 'random'] }, { name: 'My modes', ids: ['new'] }];
    await expect(page.getByRole('tab')).toHaveText(tabs.map((t) => t.name));
    for (const { name, ids } of tabs) {
      await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.classic-page .menu-item')).toHaveCount(ids.length);
      for (const id of ids) await expect(page.getByTestId(`mode-${id}`)).toBeVisible();
      await expect(page.getByTestId(`mode-${ids[0]}`)).toBeFocused();
      await page.keyboard.press('e');
    }
    // Round again, and back the way it came.
    await expect(tab(page, 'Classic')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('q');
    await expect(tab(page, 'My modes')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-more')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('menu-play')).toBeFocused();
  });

  test('a mode is set up row by row, played, and found again: in the menus, the high scores and the progress', async ({ page }) => {
    test.setTimeout(150_000);
    await openMenu(page);
    await hooks(page, 'h.shell.saveProgress({ ...structuredClone(h.progressStore.getState().progress), xp: 480 }).then(() => null)');
    await openModes(page);
    await tab(page, tabOf('jelly')).click();
    await page.getByTestId('mode-jelly').click();
    await expect(page.getByTestId('mode-setup').locator('h1')).toHaveText('Jelly');
    await expect(page.getByTestId('setup-start')).toBeFocused();
    await restPointer(page);
    // Right to the next choice, and round after the last one.
    await page.getByTestId('setup-variant').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('setup-variant')).toContainText('Runny');
    await expect(page.getByTestId('power-1')).toHaveCount(0);
    await turnTo(page.getByTestId('setup-power'), 'On');
    // A row for each power-up: one never offers what another holds.
    expect((await setup(page)).loadout).toEqual(['slow', 'bomb', 'lineCleaner']);
    await page.getByTestId('power-1').focus();
    await page.keyboard.press('ArrowRight');
    const [first, ...rest] = (await setup(page)).loadout;
    expect(rest).toEqual(['bomb', 'lineCleaner']);
    expect(['slow', 'bomb', 'lineCleaner']).not.toContain(first);
    await turnTo(page.getByTestId('power-3'), 'None');
    expect((await setup(page)).loadout).toEqual([first, 'bomb']);

    await page.getByTestId('setup-start').click();
    await running(page);
    expect(await hooks<unknown>(page, 'h.shell.session.engine.rules.mods')).toMatchObject({ list: [{ id: 'jelly', runny: true }], abilities: [first, 'bomb'] });
    await autoplay(page, 20);
    await hooks(page, 'h.shell.session.engine.complete() ?? null');
    await expect(page.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('results-screen')).toContainText('Jelly');
    // Only what is new is said, in a line.
    await expect(page.getByTestId('results-brought')).toContainText('You are at level 2 now.');
    await expect(page.getByTestId('gains-xp')).toHaveCount(0);
    await page.getByTestId('results-menu').click();
    await expect(page.getByTestId('menu-level')).toHaveCount(0);
    await expect(page.getByTestId('menu-played')).toContainText('1 game');

    await againToModes(page);
    await expect(tab(page, tabOf('jelly'))).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('mode-jelly')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await page.getByTestId('menu-highscores').click();
    await expect(page.getByTestId('highscores-table')).toContainText('Jelly: Runny');
    await expect(page.getByTestId('highscores-list').locator('li')).toHaveCount(1);
    await restPointer(page);
    await page.keyboard.press('e');
    await expect(page.getByTestId('highscores-table')).toContainText('Voyage: ');
    await expect(page.getByTestId('highscores-screen')).toContainText('No runs recorded yet');
    await page.keyboard.press('Escape');

    await page.getByTestId('menu-progress').click();
    await tab(page, 'Statistics').click();
    await expect(page.getByTestId('stats-jelly')).toContainText('1 game');
    await restPointer(page);
    await page.getByTestId('stats-jelly').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-jelly')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('progress-screen')).toBeVisible();
  });

  test('the challenge of the day and one by its code', async ({ page }) => {
    test.setTimeout(120_000);
    await openMenu(page);
    await openModes(page);
    await tab(page, 'Today').click();
    await page.getByTestId('mode-daily').click();
    const parts = page.getByTestId('challenge-parts');
    const day = page.getByTestId('challenge-day');
    await expect(day).toContainText('Today');
    await restPointer(page);
    const now = await parts.textContent();
    // Back over the last days; what lies ahead cannot be played, so after today comes the oldest.
    await day.focus();
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowLeft');
    await expect(parts).not.toHaveText(now ?? '');
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
    await expect(day).toContainText('Today');
    await expect(parts).toHaveText(now ?? '');
    await page.getByTestId('setup-start').click();
    await running(page);
    const today = await hooks<string>(page, 'h.shell.session.config.variantId');
    await autoplay(page, 10);
    await hooks(page, 'h.shell.session.engine.complete() ?? null');
    await expect(page.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => hooks<unknown>(page, `h.progressStore.getState().progress.days["${today}"]`)).toEqual({ won: true });
    await page.getByTestId('results-menu').click();

    await againToModes(page);
    await expect(page.getByTestId('mode-daily')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(day).toContainText('Today, goal reached');
    await page.keyboard.press('Escape');

    await page.getByTestId('mode-random').click();
    await turnTo(page.getByTestId('challenge-hard'), 'Light');
    expect((await setup(page)).dealHard).toBe('2');
    const code = page.getByTestId('challenge-code');
    await code.fill('');
    await code.pressSequentially('k7-qdm');
    await expect(code).toHaveValue('K7QDM');
    expect((await setup(page)).variants.random).toBe('K7QDM');
    const line = await parts.textContent();
    await page.getByTestId('challenge-another').click();
    await expect(code).not.toHaveValue('K7QDM');
    await expect(parts).not.toHaveText(line ?? '');
  });

  test('a mode of their own is put together, played and deleted', async ({ page }) => {
    test.setTimeout(120_000);
    await openMenu(page);
    await openModes(page);
    await tab(page, 'My modes').click();
    // One that stays empty is not kept.
    await page.getByTestId('mode-new').click();
    await expect(page.getByTestId('mode-maker')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-new')).toBeFocused();
    expect(await saved(page)).toEqual([]);

    await page.getByTestId('idea-0').click();
    await expect(page.getByTestId('maker-name')).toHaveAttribute('placeholder', 'Upside down + Jelly');
    const bombs = page.getByTestId('mod-bombs');
    for (const strength of [0, 1, 2]) {
      await bombs.click();
      expect((await saved(page))[0]?.recipe.mods).toContainEqual({ id: 'bombs', strength });
    }
    await bombs.click();
    await expect(bombs.locator('.choice-value')).toHaveText('Off');
    await bombs.click();
    await expect(page.getByTestId('maker-name')).toHaveAttribute('placeholder', 'Upside down + Jelly + Bombs');
    await tab(page, 'Speed and goal').click();
    await page.getByTestId('maker-lines').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    await tab(page, 'Power-ups').click();
    await expect(page.getByTestId('power-1')).toContainText('None');
    await expect(page.getByTestId('power-2')).toHaveCount(0);
    await turnTo(page.getByTestId('power-1'), 'Shield');
    await expect(page.getByTestId('power-2')).toBeVisible();
    await page.getByTestId('maker-name').fill('Pudding mine');
    const own = (await saved(page))[0]!;
    expect(own).toMatchObject({ name: 'Pudding mine', recipe: { goal: 'lines', lines: 10, abilities: ['shield'] } });

    await page.getByTestId('maker-play').click();
    await running(page);
    expect(await hooks<unknown>(page, 'h.shell.session.engine.rules.mods')).toMatchObject({ list: [{ id: 'upsideDown' }, { id: 'jelly' }, { id: 'bombs', everyPieces: 6 }], abilities: ['shield'] });
    await hooks(page, 'h.shell.session.engine.complete() ?? null');
    await expect(page.getByTestId('results-screen')).toContainText('Pudding mine', { timeout: 15_000 });
    await page.getByTestId('results-menu').click();

    await againToModes(page);
    await expect(page.getByTestId(`mode-own-${own.id}`)).toBeFocused();
    await expect(page.getByTestId(`mode-own-${own.id}`)).toContainText('Pudding mine');
    await page.keyboard.press('Enter');
    const remove = page.getByTestId('maker-delete');
    await remove.click();
    await expect(remove).toContainText('Press again');
    await remove.click();
    await expect(page.getByTestId('mode-new')).toBeFocused();
    expect(await saved(page)).toEqual([]);
  });

  test('the progress says what is open, and what a level brings can be put on', async ({ page }) => {
    await openMenu(page);
    await hooks(page, 'h.shell.saveProgress({ ...structuredClone(h.progressStore.getState().progress), xp: 1200 }).then(() => null)');
    await page.getByTestId('menu-progress').click();
    await expect(page.getByTestId('progress-level')).toContainText('Level 3.');
    await restPointer(page);
    // A goal of the day leads to its mode, on Play or behind Modes.
    const goal = page.locator('[data-testid^="goal-mode."]');
    const mode = ((await goal.getAttribute('data-testid')) ?? '').replace('goal-mode.', '');
    await goal.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId(`mode-${mode}`)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('progress-screen')).toBeVisible();

    await tab(page, 'Achievements').click();
    expect(await page.locator('[data-testid^="achievement-"]').count()).toBeGreaterThan(60);
    await tab(page, 'Extras').click();
    await expect(page.getByTestId('extra-blocks-own')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.extra-card.is-unavailable')).toHaveCount(16);
    await page.getByTestId('extra-blocks-knit').click();
    expect(await hooks<string>(page, 'h.getSettings().graphics.blockDesign')).toBe('knit');
    await page.getByTestId('extra-blocks-gold').click();
    await expect(page.getByText('Gold bars: opens at level 50')).toBeVisible();
    expect(await hooks<string>(page, 'h.getSettings().graphics.blockDesign')).toBe('knit');
    await page.getByTestId('extras-all').click();
    await expect(page.locator('.extra-card.is-unavailable')).toHaveCount(0);
  });

  test('one row in the settings puts the new menus on, and the classic ones again', async ({ page }) => {
    await openMenu(page);
    const row = page.getByTestId('setting-interface-menuStyle');
    const choose = async (value: string): Promise<void> => {
      await page.getByTestId('menu-settings').click();
      await tab(page, 'Interface').click();
      await turnTo(row, value);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('main-menu')).toBeVisible();
    };
    await choose('New');
    // The next visit begins with them as well.
    await page.waitForTimeout(700);
    await openMenu(page);
    await page.getByTestId('menu-play').click();
    await expect(page.locator('.mode-tile')).toHaveCount(45);
    await expect(page.getByTestId('mode-more')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await choose('Classic');
    await page.getByTestId('menu-play').click();
    await expect(page.getByTestId('mode-more')).toBeVisible();
    await expect(page.locator('.mode-tile')).toHaveCount(0);
  });
});

for (const [name, viewport] of [
  ['a phone', { width: 390, height: 844 }],
  ['a phone held sideways', { width: 844, height: 390 }],
] as const) {
  test.describe(`the classic menus on ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test('every page can be read and pressed, and nothing sticks out', async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto('./');
      await page.getByTestId('boot-start').tap();
      const tap = (id: string): Promise<void> => page.getByTestId(id).tap();
      const back = async (): Promise<void> => {
        const way = page.getByRole('button', { name: 'Back', exact: true });
        await expect(way).toBeInViewport({ ratio: 1 });
        await way.tap();
      };
      /** What sticks out to the side, what is cut, and what is too small for a finger. */
      const wrong = (where: string): Promise<void> =>
        expect
          .soft(
            page.evaluate(() => {
              const found: string[] = [];
              const name = (e: Element): string => `${e.className} "${(e.textContent ?? '').trim().slice(0, 30)}"`;
              if (document.documentElement.scrollWidth > window.innerWidth) found.push('the page is wider than the window');
              for (const e of document.querySelectorAll('[data-nav-scope] *')) {
                const b = e.getBoundingClientRect();
                if (b.width === 0 || b.height === 0 || e.closest('[role="tablist"]')) continue;
                if (b.left < -1 || b.right > window.innerWidth + 1) found.push(`outside: ${name(e)}`);
                if (e.matches('button, select, input') && (b.width < 40 || b.height < 40)) found.push(`small: ${name(e)}`);
                if (e.childElementCount === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden') found.push(`cut: ${name(e)}`);
              }
              return found;
            }),
            where,
          )
          .resolves.toEqual([]);
      const tabs = async (where: string): Promise<void> => {
        for (const label of await page.getByRole('tab').allTextContents()) {
          await tab(page, label).tap();
          await expect(tab(page, label)).toHaveAttribute('aria-selected', 'true');
          await wrong(`${where}, ${label}`);
        }
      };

      await tap('menu-play');
      await wrong('Play');
      await tap('mode-more');
      await tabs('Modes');
      await tab(page, tabOf('jelly')).tap();
      await tap('mode-jelly');
      await wrong('Jelly');
      await expect(page.getByTestId('setup-start')).toBeInViewport({ ratio: 1 });
      await back();
      await tab(page, 'Today').tap();
      for (const id of ['daily', 'random']) {
        await tap(`mode-${id}`);
        await wrong(id);
        await back();
      }
      await tab(page, 'My modes').tap();
      await tap('idea-0');
      await tabs('mode maker');
      await expect(page.getByTestId('maker-play')).toBeInViewport({ ratio: 1 });
      await back();
      await back();
      await back();
      await tap('menu-progress');
      await tabs('Progress');
      await back();
      await tap('menu-highscores');
      await wrong('High scores');
      await back();
      await expect(page.getByTestId('main-menu')).toBeVisible();
    });
  });
}
