import type { Page } from '@playwright/test';
import { test, expect, openMenu, showLiveWorlds, hooks, installFakePad, padPress, restPointer } from './fixtures';

const setSetting = (page: Page, section: string, patch: unknown): Promise<void> =>
  page.evaluate(([s, p]) => (window as unknown as { __GAME__: { updateSection(s: string, p: unknown): void } }).__GAME__.updateSection(s as string, p), [section, patch] as const);

/** From the main menu to the worlds; the pointer rests, so that only what the test does moves the focus. */
async function openWorlds(page: Page, mode = 'marathon'): Promise<void> {
  await page.getByTestId('menu-play').click();
  await page.getByTestId(`mode-${mode}`).click();
  await page.getByTestId('setup-world').click();
  await expect(page.getByTestId('stage-select')).toBeVisible();
  await restPointer(page);
}

const chosenId = (page: Page): Promise<string> => hooks<string>(page, 'h.getSettings().setup.stageId');
const activeWorld = (page: Page): Promise<string | null> => hooks<string | null>(page, 'h.shell.stageManager.activeId');
const nameOf = (page: Page, id: string): Promise<string> => hooks<string>(page, `h.shell.stageManager.stages().find((s) => s.id === '${id}').manifest.name`);

/** The id of the card with the white frame: the world in focus, wherever the keys are. */
const current = (page: Page): Promise<string> => page.locator('.world-tile.is-current').evaluate((el) => (el as HTMLElement).dataset.testid!.slice('world-'.length));

/** Whether the whole card in focus can be seen in the grid. */
const inView = (page: Page): Promise<boolean> =>
  page.locator('.cards-grid').evaluate((grid) => {
    const a = grid.getBoundingClientRect();
    const b = grid.querySelector('.is-current')!.getBoundingClientRect();
    return b.top >= a.top - 1 && b.bottom <= a.bottom + 1;
  });

test.describe('choosing a world by its card', () => {
  test.use({ viewport: { width: 2560, height: 1080 } });

  test('every world has a card; the one looked at shows its picture, name and music, and a game starts there', async ({ page }) => {
    await openMenu(page);
    await openWorlds(page);
    const selected = await chosenId(page);
    // Nothing is locked, and every card has artwork.
    const ids = await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)');
    await expect(page.locator('.world-tile')).toHaveCount(ids.length);
    await expect(page.locator('.world-tile img.stage-art')).toHaveCount(ids.length);
    await expect(page.locator('.cards-played')).toHaveText(`0 of ${ids.length} played`);
    await expect(page.getByTestId(`world-${selected}`)).toBeFocused();
    await expect(page.getByTestId(`world-${selected}`)).toContainText('Chosen');

    const backdrop = page.locator('.world-backdrop img').last();
    const target = ids.find((i) => i !== selected) as string;
    const before = await backdrop.getAttribute('src');
    await page.getByTestId(`world-${target}`).focus();
    await expect(page.getByTestId('world-details')).toContainText(await nameOf(page, target));
    await expect(page.getByTestId('world-details')).toContainText('Not played yet');
    await expect.poll(() => backdrop.getAttribute('src')).not.toBe(before);
    await expect.poll(() => hooks<string | null>(page, 'h.shell.audio.stageId'), { timeout: 15_000 }).toBe(target);
    // Nothing was built for it.
    expect(await activeWorld(page)).toBeNull();
    await page.screenshot({ path: 'test-results/screens/world-select.png' });

    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await chosenId(page)).toBe(target);
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');
    expect(await activeWorld(page)).toBe(target);
    expect(await hooks<string | null>(page, 'h.shell.audio.stageId')).toBe(target);
  });

  test('tabs sort the worlds by theme, by key and by mouse, and the last one is open again next time', async ({ page }) => {
    await openMenu(page);
    await openWorlds(page);
    const all = await page.locator('.world-tile').count();
    const tabs = page.locator('.cards-tab');
    const active = page.locator('.cards-tab[aria-selected="true"]');
    await expect(active).toHaveText(`All${all}`);
    // Every tab once around: together the themes hold every world exactly once.
    const seen: string[] = [];
    for (let i = 1; i < (await tabs.count()); i++) {
      await page.keyboard.press('e');
      await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
      const ids = await page.locator('.world-tile').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.testid!));
      await expect(active.locator('.cards-tab-count')).toHaveText(String(ids.length));
      await expect(page.locator('.world-tile:focus')).toHaveCount(1);
      seen.push(...ids);
    }
    expect(seen).toHaveLength(all);
    expect(new Set(seen).size).toBe(all);
    await page.keyboard.press('e');
    await expect(active).toHaveText(`All${all}`);
    // The world in focus stays in focus where its tab has it.
    const world = await current(page);
    await page.keyboard.press('q');
    await expect(page.getByTestId('theme-fire')).toHaveAttribute('aria-selected', 'true');
    expect(await current(page)).toBe(world);

    await page.getByTestId('theme-underwater').click();
    await page.getByTestId('world-the-abyss').click();
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await chosenId(page)).toBe('the-abyss');
    await page.getByTestId('setup-world').click();
    await expect(page.getByTestId('theme-underwater')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('world-the-abyss')).toBeFocused();
  });

  test('the keys walk the grid with the card in view, and reach the buttons beside it', async ({ page }) => {
    await openMenu(page);
    await openWorlds(page);
    const columns = await page.locator('.cards-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    const ids = await page.locator('.world-tile').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.testid!.slice('world-'.length)));
    const at = async (): Promise<number> => ids.indexOf(await current(page));
    await page.getByTestId(`world-${ids[0]}`).focus();
    await page.keyboard.press('ArrowRight');
    expect(await at()).toBe(1);
    // Down through every row, then round to the first.
    for (let row = 1; row * columns + 1 < ids.length; row++) {
      await page.keyboard.press('ArrowDown');
      expect(await at()).toBe(row * columns + 1);
      await expect.poll(() => inView(page), { timeout: 3000 }).toBe(true);
    }
    await page.keyboard.press('ArrowDown');
    if (ids.length % columns === 1) {
      // A last row of one card has none in this column: the way down leads to that card, and round to the first from there.
      expect(await at()).toBe(ids.length - 1);
      await expect.poll(() => inView(page), { timeout: 3000 }).toBe(true);
      await page.keyboard.press('ArrowDown');
      expect(await at()).toBe(0);
      await page.keyboard.press('ArrowRight');
    }
    expect(await at()).toBe(1);
    await expect.poll(() => inView(page), { timeout: 3000 }).toBe(true);

    // On past the last column stand the buttons; the card keeps its frame, and left leads back to it.
    for (let i = 1; i < columns; i++) await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('cards-choose')).toBeFocused();
    expect(await at()).toBe(columns - 1);
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId(`world-${ids[columns - 1]}`)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('cards-random')).toBeFocused();
    // Another world each time, and the button stays under the finger.
    for (let i = 0; i < 4; i++) {
      const before = await current(page);
      await page.keyboard.press('Enter');
      await expect.poll(() => current(page)).not.toBe(before);
      await expect.poll(() => inView(page), { timeout: 3000 }).toBe(true);
      await expect(page.getByTestId('cards-random')).toBeFocused();
    }
    const found = await current(page);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await chosenId(page)).toBe(found);
  });

  test('the mouse looks at the card it rests on, not at those it crosses on its way to the buttons', async ({ page }) => {
    await openMenu(page);
    await openWorlds(page);
    const middle = async (id: string): Promise<{ x: number; y: number }> => {
      const b = (await page.getByTestId(id).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const inSight = await page.locator('.cards-grid').evaluate((grid) => {
      const a = grid.getBoundingClientRect();
      return [...grid.querySelectorAll<HTMLElement>('.world-tile:not(.is-current)')].filter((el) => el.getBoundingClientRect().top > a.top + 30 && el.getBoundingClientRect().bottom < a.bottom - 30).map((el) => el.dataset.testid!);
    });
    const card = inSight[0] as string;
    const to = await middle(card);
    await page.mouse.move(to.x, to.y, { steps: 3 });
    await expect(page.getByTestId(card)).toBeFocused();
    await expect(page.getByTestId('world-details')).toContainText(await nameOf(page, card.slice('world-'.length)));
    // A quick move across the other cards to the button.
    const button = await middle('cards-choose');
    await page.mouse.move(button.x, button.y, { steps: 6 });
    await expect(page.getByTestId('cards-choose')).toBeFocused();
    expect(await current(page)).toBe(card.slice('world-'.length));
    await page.mouse.click(button.x, button.y);
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await chosenId(page)).toBe(card.slice('world-'.length));
  });

  test('backing out keeps the chosen world and gives it its music back; music previews can be turned off', async ({ page }) => {
    await openMenu(page);
    const selected = await chosenId(page);
    const playing = (): Promise<string | null> => hooks<string | null>(page, 'h.shell.audio.stageId');
    await expect.poll(playing, { timeout: 15_000 }).toBe(selected);
    await openWorlds(page, 'zen');
    const other = selected === 'moving-sands' ? 'the-abyss' : 'moving-sands';
    await page.getByTestId(`world-${other}`).focus();
    await expect.poll(playing, { timeout: 15_000 }).toBe(other);
    await page.getByTestId('cards-back').click();
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await chosenId(page)).toBe(selected);
    await expect.poll(playing, { timeout: 15_000 }).toBe(selected);

    await setSetting(page, 'audio', { musicPreview: false });
    await page.getByTestId('setup-world').click();
    await restPointer(page);
    await page.getByTestId(`world-${other}`).focus();
    await expect(page.getByTestId('world-details')).toContainText(await nameOf(page, other));
    await page.waitForTimeout(1500);
    expect(await playing()).toBe(selected);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
  });

  test('with live worlds on the world looked at is built behind the cards', async ({ page }) => {
    await openMenu(page);
    await showLiveWorlds(page);
    const selected = await chosenId(page);
    await openWorlds(page);
    const other = selected === 'mirror-flats' ? 'luminous-tide' : 'mirror-flats';
    await page.getByTestId(`world-${other}`).focus();
    await expect.poll(() => activeWorld(page), { timeout: 30_000 }).toBe(other);
    await expect(page.locator('.world-backdrop')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    await expect.poll(() => activeWorld(page), { timeout: 30_000 }).toBe(selected);
  });
});

test('a controller walks the cards, turns the tabs with its shoulder buttons and sees its own button names', async ({ page }) => {
  await installFakePad(page);
  await page.goto('./');
  await expect.poll(() => hooks<number>(page, 'h.shell.input.gamepad.connectedPads().length')).toBe(1);
  await page.waitForTimeout(800);
  await padPress(page, 0);
  await expect(page.getByTestId('menu-play')).toBeFocused();
  await padPress(page, 0);
  await padPress(page, 0);
  await expect(page.getByTestId('setup-start')).toBeFocused();
  await page.getByTestId('setup-world').focus();
  await padPress(page, 0);
  await expect(page.getByTestId('stage-select')).toBeVisible();
  await expect(page.locator('.cards-themes kbd')).toHaveText(['L1', 'R1']);
  await expect(page.getByTestId('cards-choose').locator('svg[aria-label="Cross"]')).toBeVisible();
  await padPress(page, 5);
  await expect(page.getByTestId('theme-space')).toHaveAttribute('aria-selected', 'true');
  await padPress(page, 4);
  await padPress(page, 4);
  await expect(page.getByTestId('theme-fire')).toHaveAttribute('aria-selected', 'true');
  const before = await current(page);
  await padPress(page, 15);
  const world = await current(page);
  expect(world).not.toBe(before);
  await padPress(page, 0);
  await expect(page.getByTestId('mode-setup')).toBeVisible();
  expect(await chosenId(page)).toBe(world);
});

test('the cards fit a small window and one that is higher than wide', async ({ page }) => {
  await openMenu(page);
  await openWorlds(page);
  for (const [width, height] of [[1280, 600], [1024, 768], [720, 1280]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const cards = page.locator('.cards-grid');
    const area = (await cards.boundingBox())!;
    for (const id of ['cards-choose', 'cards-random', 'cards-back', 'world-details'] as const) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.x, `${id} at ${width}x${height}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${id} at ${width}x${height}`).toBeLessThanOrEqual(width);
      expect(box.y, `${id} at ${width}x${height}`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${id} at ${width}x${height}`).toBeLessThanOrEqual(height);
    }
    // At least one whole row can be seen, and the grid scrolls to its first and its last world.
    const card = (await page.locator('.world-tile').first().boundingBox())!;
    expect(area.height, `${width}x${height}`).toBeGreaterThan(card.height + 40);
    await cards.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
    expect((await page.locator('.world-tile').first().boundingBox())!.y).toBeGreaterThanOrEqual(area.y - 1);
    await cards.evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
    const last = (await page.locator('.world-tile').last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(area.y + area.height + 1);
  }
});

test.describe('choosing a world from the list (Settings, Interface)', () => {
  test('the setting switches between cards and list', async ({ page }) => {
    await openMenu(page);
    await page.getByTestId('menu-settings').click();
    await page.getByRole('tab', { name: 'Interface', exact: true }).click();
    const row = page.getByTestId('setting-interface-worldChooser');
    await expect(row).toContainText('Picture cards');
    await row.click();
    await expect(row).toContainText('List');
    await page.keyboard.press('Escape');
    await openWorlds(page);
    const ids = await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)');
    await expect(page.locator('.world-card')).toHaveCount(ids.length);
    await expect(page.locator('.world-card img.stage-art')).toHaveCount(ids.length);
    await page.getByTestId('world-ember-foundry').focus();
    await expect(page.getByTestId('world-details')).toContainText('Ember Foundry');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await chosenId(page)).toBe('ember-foundry');
  });

  test('a long list scrolls to its first and last worlds', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await openMenu(page);
    await setSetting(page, 'interface', { worldChooser: 'list' });
    await openWorlds(page);
    const column = page.locator('.menu-column').first();
    const cards = page.locator('.world-card');
    const box = async (i: number) => (await cards.nth(i).boundingBox())!;
    const area = async () => (await column.boundingBox())!;
    expect(await column.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await column.evaluate((el) => el.scrollTo(0, 0));
    expect((await box(0)).y).toBeGreaterThanOrEqual((await area()).y - 1);
    await column.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const last = await box((await cards.count()) - 1);
    const view = await area();
    expect(last.y + last.height).toBeLessThanOrEqual(view.y + view.height + 1);
  });
});

test('settings have no switch to unlock worlds: every one is open, in developer mode too', async ({ page }) => {
  await openMenu(page);
  await page.getByTestId('menu-settings').click();
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await expect(page.getByTestId('setting-unlock-all')).toHaveCount(0);
  await page.getByTestId('setting-developer').click();
  expect(await hooks<boolean>(page, 'h.getSettings().developer.enabled')).toBe(true);
  await expect(page.getByTestId('setting-unlock-all')).toHaveCount(0);
});
