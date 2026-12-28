import type { Page } from '@playwright/test';

import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';

// The menu is a shared piece of the layout, so these specs sign in as the lowest rank that sees it.
test.describe.configure({ mode: 'serial' });

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]');
const rail = (page: Page) => page.locator('[data-slot="sidebar-container"]');
const toggle = (page: Page, name: 'Réduire le menu' | 'Déployer le menu') =>
  page.getByRole('button', { name });
const navigation = (page: Page) => page.getByRole('list', { name: 'Administration' });

/** The horizontal position and width of the page content. */
async function contentBox(page: Page) {
  const box = await page.locator('[data-slot="sidebar-inset"]').boundingBox();
  expect(box, 'the page content is on screen').not.toBeNull();
  return { x: Math.round(box!.x), width: Math.round(box!.width) };
}

/** The vertical position of every item under the header, to check that none moves. */
async function rowTops(page: Page) {
  return page
    .locator(
      '[data-slot="sidebar-content"] a, [data-slot="sidebar-footer"] a, [data-slot="sidebar-footer"] button',
    )
    .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
}

async function openAdmin(page: Page, person: Parameters<typeof signIn>[1]) {
  await signIn(page, person);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
}

test.describe('the collapsible administration menu', () => {
  test('folds to a rail, half-opens over the content, and is remembered', async ({
    page,
    makeAccount,
  }) => {
    await openAdmin(page, await makeAccount({ roles: [{ role: 'editor' }] }));
    await expect(sidebar(page)).toHaveAttribute('data-state', 'expanded');
    const expandedBox = await rail(page).boundingBox();
    const expandedContent = await contentBox(page);

    await toggle(page, 'Réduire le menu').click();
    await page.mouse.move(700, 500);
    await expect(sidebar(page)).toHaveAttribute('data-state', 'collapsed');
    await expect(sidebar(page)).toHaveAttribute('data-collapsible', 'icon');
    await expect.poll(async () => (await rail(page).boundingBox())?.width).toBeLessThan(60);
    // The content takes the room that the menu gave back.
    const collapsedContent = await contentBox(page);
    expect(collapsedContent.x).toBeLessThan(expandedContent.x);

    // Resting on the rail shows the labels over the content, which does not move. The rows do not
    // move either: a person who aims at an icon must not find another row under the pointer.
    const rowsBefore = await rowTops(page);
    const toggleBefore = await toggle(page, 'Déployer le menu').boundingBox();
    await rail(page).hover();
    await expect(sidebar(page)).toHaveAttribute('data-peek', 'true');
    await expect
      .poll(async () => (await rail(page).boundingBox())?.width)
      .toBeGreaterThanOrEqual(expandedBox!.width - 1);
    expect(await contentBox(page)).toEqual(collapsedContent);
    expect(await rowTops(page)).toEqual(rowsBefore);
    expect(await toggle(page, 'Déployer le menu').boundingBox()).toEqual(toggleBefore);

    // Leaving it folds it back.
    await page.mouse.move(700, 500);
    await expect(sidebar(page)).toHaveAttribute('data-peek', 'false');

    // The choice survives a reload, and the server already renders it: no flash of the other state.
    await page.reload();
    await expect(sidebar(page)).toHaveAttribute('data-state', 'collapsed');
    const html = await (await page.request.get('/admin')).text();
    expect(html).toMatch(/data-state="collapsed"/);

    // A page is reached from the collapsed menu by the name of its link.
    await navigation(page).getByRole('link', { name: 'Pages' }).click();
    await expect(page).toHaveURL(/\/admin\/pages$/);
    await expect(sidebar(page)).toHaveAttribute('data-state', 'collapsed');

    await toggle(page, 'Déployer le menu').click();
    await expect(sidebar(page)).toHaveAttribute('data-state', 'expanded');
    await page.reload();
    await expect(sidebar(page)).toHaveAttribute('data-state', 'expanded');
  });

  test('keeps working just above the mobile breakpoint', async ({ page, makeAccount }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await openAdmin(page, await makeAccount({ roles: [{ role: 'editor' }] }));

    await toggle(page, 'Réduire le menu').click();
    await expect(sidebar(page)).toHaveAttribute('data-state', 'collapsed');
    await page.mouse.move(700, 500);
    await rail(page).hover();
    await expect(sidebar(page)).toHaveAttribute('data-peek', 'true');
    await expect(navigation(page).getByRole('link', { name: 'Pages' })).toBeVisible();
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('a tap does not half-open the rail: the toggle is the way to expand', async ({
      page,
      makeAccount,
    }) => {
      await openAdmin(page, await makeAccount({ roles: [{ role: 'editor' }] }));
      await toggle(page, 'Réduire le menu').tap();
      await expect(sidebar(page)).toHaveAttribute('data-state', 'collapsed');

      // Tap the empty part of the rail, between the last item and the footer.
      const empty = await page.locator('[data-slot="sidebar-content"]').boundingBox();
      await page.touchscreen.tap(empty!.x + empty!.width / 2, empty!.y + empty!.height - 8);
      await page.waitForTimeout(500);
      await expect(sidebar(page)).toHaveAttribute('data-peek', 'false');

      await toggle(page, 'Déployer le menu').tap();
      await expect(sidebar(page)).toHaveAttribute('data-state', 'expanded');
    });
  });
});
