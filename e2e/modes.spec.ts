import type { Page } from '@playwright/test';
import { test, expect, openNewMenu, hooks, restPointer } from './fixtures';

interface Setup {
  readonly lastMode: string;
  readonly stageId: string;
  readonly variants: Record<string, string>;
  readonly worlds: Record<string, string>;
  readonly loadout: string[];
}
const setup = (page: Page): Promise<Setup> => hooks<Setup>(page, 'h.getSettings().setup');
const running = (page: Page): Promise<void> => expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');

/** What a canvas shows, as a number that changes with it. */
const picture = (page: Page): Promise<number> =>
  page.getByTestId('mode-preview').locator('canvas').evaluate((el) => {
    const c = el as HTMLCanvasElement;
    // Off a copy: a canvas that is read itself moves from the graphics card to the CPU, and its pixels change a little.
    const copy = new OffscreenCanvas(c.width, c.height).getContext('2d', { willReadFrequently: true })!;
    copy.drawImage(c, 0, 0);
    const { data } = copy.getImageData(0, 0, c.width, c.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum = (sum * 31 + data[i]! + data[i + 1]! * 7 + data[i + 2]! * 13) % 1_000_000_007;
    return sum;
  });

test.describe('the mode screen', () => {
  test('every mode stands under its category, and the one in focus says what it is and plays itself', async ({ page }) => {
    await openNewMenu(page);
    await page.getByTestId('menu-play').click();
    await restPointer(page);
    await expect(page.getByTestId('mode-marathon')).toBeFocused();
    // Two challenges, forty-two modes, and the card to make one.
    await expect(page.locator('.mode-tile')).toHaveCount(45);
    await expect(page.locator('.mode-tile .mode-emblem')).toHaveCount(45);
    await expect(page.locator('.mode-section h2')).toHaveText([/^Today/, /^Classic/, /^Relax/, /^Challenge/, /^Chaos/, /^Experimental/, /^My modes/]);

    // The keys for tabs go from one category to the next, and round.
    await page.keyboard.press('e');
    await expect(page.getByTestId('mode-zen')).toBeFocused();
    await expect(page.getByTestId('category-relax')).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('q');
    await page.keyboard.press('q');
    await expect(page.getByTestId('mode-daily')).toBeFocused();
    await page.keyboard.press('q');
    await expect(page.getByTestId('category-mine')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('mode-new')).toBeFocused();
    await page.getByTestId('category-chaos').click();
    await expect(page.getByTestId('mode-mystery')).toBeFocused();

    await page.getByTestId('mode-jelly').focus();
    await expect(page.getByTestId('mode-details').locator('h2')).toHaveText('Jelly');
    await expect(page.getByTestId('mode-details')).toContainText('No record yet');
    await expect(page.getByTestId('mode-preview')).toHaveAttribute('data-ready', '');
    const before = await picture(page);
    await expect.poll(() => picture(page)).not.toBe(before);
    // Its world stands behind it.
    await expect.poll(() => hooks<string | null>(page, 'h.appStore.getState().picture')).toBe('coral-shallows');
    // From the card to the buttons beside it and back.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.mode-hero :focus')).toHaveCount(1);
  });

  test('a mode keeps its settings, plays with them, and starts at once the next time', async ({ page }) => {
    await openNewMenu(page);
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-jelly').click();
    await expect(page.getByTestId('setup-start')).toBeFocused();
    await restPointer(page);
    // With the keys: up to the row, right to the next choice.
    await page.getByTestId('setup-variant').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('setup-variant').locator('[aria-checked="true"]')).toHaveText('Runny');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('setup-variant').locator('[aria-checked="true"]')).toHaveText('Runny');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('setup-length')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.getByTestId('setup-power').getByText('On', { exact: true }).click();
    expect((await setup(page)).variants.jelly).toBe('runny+length.full+power.on');

    // Three power-ups go along: a fourth takes the place of the first.
    await expect(page.locator('.loadout-item.is-in')).toHaveCount(3);
    await page.getByTestId('loadout-shield').click();
    expect((await setup(page)).loadout).toEqual(['shield', 'bomb', 'lineCleaner']);

    await page.getByTestId('setup-start').click();
    await running(page);
    expect(await hooks<string>(page, 'h.shell.session.mode.id')).toBe('jelly');
    expect(await hooks<unknown>(page, 'h.shell.session.engine.rules.goal')).toEqual({ kind: 'lines', lines: 100 });
    expect(await hooks<unknown>(page, 'h.shell.session.engine.rules.mods')).toMatchObject({ list: [{ id: 'jelly', runny: true }], abilities: ['shield', 'bomb', 'lineCleaner'] });
    await expect(page.getByTestId('power-shield')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByTestId('pause-quit').click();

    // Play on the mode screen begins with the same settings.
    await page.getByTestId('menu-play').click();
    await expect(page.getByTestId('mode-jelly')).toBeFocused();
    await page.getByTestId('modes-play').click();
    await running(page);
    expect(await hooks<string>(page, 'h.shell.session.config.variantId')).toBe('runny+length.full+power.on');
  });

  test('a world picked for a mode is its own: the others keep theirs', async ({ page }) => {
    await openNewMenu(page);
    const chosen = (await setup(page)).stageId;
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-bomb').click();
    await expect(page.getByTestId('setup-world')).toContainText('Ember Core');
    await expect(page.getByTestId('setup-home-world')).toHaveCount(0);
    await page.getByTestId('setup-world').click();
    await expect(page.getByTestId('world-ember-core')).toHaveAttribute('aria-current', 'true');
    await page.getByTestId('world-moving-sands').click();
    await expect(page.getByTestId('setup-world')).toContainText('Moving Sands');
    expect((await setup(page)).worlds).toEqual({ bomb: 'moving-sands' });
    expect((await setup(page)).stageId).toBe(chosen);
    await page.getByTestId('setup-home-world').click();
    await expect(page.getByTestId('setup-world')).toContainText('Ember Core');
    expect((await setup(page)).worlds).toEqual({});

    // Marathon has no world of its own: it follows the one chosen for play in general.
    await page.keyboard.press('Escape');
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-world').click();
    await page.getByTestId('world-moving-sands').click();
    expect((await setup(page)).stageId).toBe('moving-sands');
    await page.keyboard.press('Escape');
    await page.getByTestId('mode-zen').click();
    await expect(page.getByTestId('setup-world')).toContainText('Moving Sands');
  });

  test('without movement in the menus the well is a still picture', async ({ page }) => {
    await openNewMenu(page);
    await page.evaluate(() => (window as unknown as { __GAME__: { updateSection(s: string, p: unknown): void } }).__GAME__.updateSection('interface', { menuAnimations: false }));
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-bomb').click();
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    await expect(page.getByTestId('mode-preview')).toHaveAttribute('data-ready', '');
    const before = await picture(page);
    expect(before).not.toBe(0);
    await page.waitForTimeout(400);
    expect(await picture(page)).toBe(before);
  });
});
