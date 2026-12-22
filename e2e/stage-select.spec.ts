import { test, expect, openMenu, hooks } from './fixtures';

test.describe('world select', () => {
  test.use({ viewport: { width: 2560, height: 1080 } });

  test('cards preview their world live; choosing one starts the game there', async ({ page }) => {
    await openMenu(page);
    await page.evaluate(() => (window as unknown as { __PRISMFALL__: { updateSection(s: string, p: unknown): void } }).__PRISMFALL__.updateSection('interface', { liveWorldPreviews: true }));
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-world').click();
    await expect(page.getByTestId('stage-select')).toBeVisible();
    const ids = await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)');
    for (const id of ids) await expect(page.getByTestId(`world-${id}`)).toBeVisible();
    // Every card has artwork.
    expect(await page.locator('.world-card img.stage-art').count()).toBe(ids.length);
    const target = ids.find((i) => i !== 'luminous-tide') as string;
    await page.getByTestId(`world-${target}`).focus();
    await expect(page.getByTestId('world-details')).toContainText(await hooks<string>(page, `h.shell.stageManager.stages().find((s) => s.id === '${target}').manifest.name`));
    await expect.poll(() => hooks<string | null>(page, 'h.shell.stageManager.activeId'), { timeout: 15_000 }).toBe(target);
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'test-results/screens/world-select.png' });
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await hooks<string>(page, 'h.getSettings().setup.stageId')).toBe(target);
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 15_000 }).toBe('running');
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBe(target);
    await expect.poll(() => hooks<string | null>(page, 'h.shell.audio.stageId'), { timeout: 15_000 }).toBe(target);
  });

  test('every world is open on a fresh save, in developer mode too: nothing is locked', async ({ page }) => {
    await openMenu(page);
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-world').click();
    const ids = await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)');
    await expect(page.locator('.world-card')).toHaveCount(ids.length);
    await expect(page.locator('.world-card.is-locked')).toHaveCount(0);
    await expect(page.getByTestId('world-unlock-all')).toHaveCount(0);
    // A world that used to need its Voyage leg can be chosen straight away.
    // A pointer that just moved (the click above) would take focus from any card the list
    // scrolls under it; let it rest first, as a keyboard player's would.
    await page.mouse.move(4, 4);
    await page.waitForTimeout(200);
    await page.getByTestId('world-ember-foundry').focus();
    await expect(page.getByTestId('world-details')).toContainText('Ember Foundry');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    expect(await hooks<string>(page, 'h.getSettings().setup.stageId')).toBe('ember-foundry');
    await expect(page.getByTestId('setup-start')).toBeEnabled();
    // Settings has no unlock switch any more, with or without developer tools.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByTestId('menu-settings').click();
    await page.getByRole('tab', { name: 'Data', exact: true }).click();
    await expect(page.getByTestId('setting-unlock-all')).toHaveCount(0);
    await page.getByTestId('setting-developer').click();
    expect(await hooks<boolean>(page, 'h.getSettings().developer.enabled')).toBe(true);
    await expect(page.getByTestId('setting-unlock-all')).toHaveCount(0);
  });

  test('backing out restores the selected world; music previews can be turned off', async ({ page }) => {
    await openMenu(page);
    await page.evaluate(() => (window as unknown as { __PRISMFALL__: { updateSection(s: string, p: unknown): void } }).__PRISMFALL__.updateSection('audio', { musicPreview: false }));
    await page.evaluate(() => (window as unknown as { __PRISMFALL__: { updateSection(s: string, p: unknown): void } }).__PRISMFALL__.updateSection('interface', { liveWorldPreviews: true }));
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-zen').click();
    const selected = await hooks<string>(page, 'h.getSettings().setup.stageId');
    await expect.poll(() => hooks<string | null>(page, 'h.shell.audio.stageId'), { timeout: 15_000 }).toBe(selected);
    await page.getByTestId('setup-world').click();
    const ids = await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)');
    const other = ids.find((i) => i !== selected) as string;
    await page.getByTestId(`world-${other}`).focus();
    await expect.poll(() => hooks<string | null>(page, 'h.shell.stageManager.activeId'), { timeout: 15_000 }).toBe(other);
    // Music stays with the selected world while previews are off.
    expect(await hooks<string | null>(page, 'h.shell.audio.stageId')).toBe(selected);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    await expect.poll(() => hooks<string | null>(page, 'h.shell.stageManager.activeId'), { timeout: 15_000 }).toBe(selected);
  });

  test('without live previews the cards show pictures and no world is built while browsing', async ({ page }) => {
    await openMenu(page);
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    const selected = await hooks<string>(page, 'h.getSettings().setup.stageId');
    await expect.poll(() => hooks<string | null>(page, 'h.shell.stageManager.activeId'), { timeout: 15_000 }).toBe(selected);
    await page.getByTestId('setup-world').click();
    await expect(page.getByTestId('stage-select')).toBeVisible();
    const backdrop = page.locator('.world-backdrop img').last();
    const ids = await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)');
    const seen = new Set<string>();
    for (const id of ids.filter((i) => i !== selected).slice(0, 4)) {
      const before = await backdrop.getAttribute('src');
      await page.getByTestId(`world-${id}`).focus();
      await expect.poll(() => backdrop.getAttribute('src')).not.toBe(before);
      seen.add((await backdrop.getAttribute('src')) ?? '');
    }
    expect(seen.size).toBe(4);
    await page.waitForTimeout(1200);
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBe(selected);
    // Choosing a world shows its picture in the setup until the game builds it.
    const chosen = ids.find((i) => i !== selected) as string;
    await page.getByTestId(`world-${chosen}`).click();
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    await expect(page.locator('.world-backdrop img')).toHaveCount(1);
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 20_000 }).toBe('running');
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBe(chosen);
  });

  test('a long world list scrolls to its first and last worlds', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await openMenu(page);
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-world').click();
    await expect(page.getByTestId('stage-select')).toBeVisible();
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
