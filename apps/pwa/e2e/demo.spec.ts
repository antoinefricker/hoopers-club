import { DEMO } from './support/demo';
import { expect, test as base } from './support/fixtures';
import { signIn } from './support/pages';

// The demo set is read-only for the tests: this file only reads it. The fixtures that reset the
// header and the menus for the other specs are turned off here, since they would hide it.
const test = base.extend({
  // Playwright requires the destructuring pattern, even when nothing is used.
  // eslint-disable-next-line no-empty-pattern
  siteSettings: async ({}, provide) => provide(),
  // eslint-disable-next-line no-empty-pattern
  menus: async ({}, provide) => provide(),
});

// The tests share the rate limit counters, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const { pages, accounts, posts } = DEMO;

test.describe('the demo set', () => {
  // The production build enforces the sign-in rate limit, which the other specs clear through
  // their own fixtures: clear it here too, since these tests sign in several times.
  test.beforeEach(async ({ database }) => {
    await database.pool.query('delete from rate_limit');
  });

  test('a visitor sees the header and the two menus', async ({ page }) => {
    await page.goto(pages.home.path);
    const header = page.locator('header').first();
    await expect(header).toContainText(DEMO.siteTitle);
    await expect(header).toHaveCSS('background-color', DEMO.headerColor);
    for (const label of DEMO.menus.main) {
      // A heading without a link is not a link: look for the text.
      await expect(header.getByText(label, { exact: true }).first()).toBeAttached();
    }
    const footer = page.locator('footer');
    for (const label of DEMO.menus.footer) {
      // The external link says that it opens in a new tab: match the start of the name.
      await expect(footer.getByRole('link', { name: label }).first()).toBeVisible();
    }
  });

  test('a visitor reads a published page and its gallery', async ({ page }) => {
    await page.goto(pages.sm1.path);
    await expect(page.getByRole('heading', { level: 1, name: pages.sm1.title })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Senior Masculins 1' })).toBeVisible();
  });

  test('a visitor does not see a draft, a withdrawn, a scheduled or an expired page', async ({
    page,
  }) => {
    for (const { path } of [pages.draft, pages.withdrawn, pages.scheduled, pages.expired]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
    }
  });

  test('a visitor reads the demo blog, without the posts that are not public', async ({ page }) => {
    await page.goto('/blog');
    await expect(page.getByRole('link', { name: posts.published.title })).toBeVisible();
    await expect(page.getByRole('link', { name: posts.withMenu.title })).toBeVisible();
    for (const hidden of [
      posts.members,
      posts.draft,
      posts.withdrawn,
      posts.scheduled,
      posts.expired,
    ]) {
      await expect(page.getByRole('link', { name: hidden.title })).toHaveCount(0);
    }
    for (const hidden of [posts.draft, posts.withdrawn, posts.scheduled, posts.expired]) {
      expect((await page.goto(`/blog/${hidden.slug}`))?.status(), hidden.slug).toBe(404);
    }
    // The post for members needs an account: a visitor is sent to the login page.
    await page.goto(`/blog/${posts.members.slug}`);
    await expect(page).toHaveURL(/\/auth\/connexion/);
  });

  test('an old address leads to the page that was moved', async ({ page }) => {
    // The moved page needs an editor: the redirect comes first, then the access rule.
    await signIn(page, accounts.editor);
    await page.goto(pages.systemsOldPath);
    await expect(page).toHaveURL(new RegExp(`${pages.systems.path}$`));
    await expect(page.getByRole('heading', { level: 1, name: pages.systems.title })).toBeVisible();
  });

  test('the page of the coaches is for editors of its scope, not for another coach', async ({
    page,
    browser,
    baseURL,
  }) => {
    // A visitor is sent to the login page.
    await page.goto(pages.coaches.path);
    await expect(page).toHaveURL(/\/auth\/connexion/);

    // A global editor reads it.
    await signIn(page, accounts.editor);
    await page.goto(pages.coaches.path);
    await expect(page.getByRole('heading', { level: 1, name: pages.coaches.title })).toBeVisible();

    // The coach of another team is signed in but refused.
    const other = await browser.newContext({ baseURL });
    const otherPage = await other.newPage();
    await signIn(otherPage, accounts.coachSm1);
    const response = await otherPage.goto(pages.coaches.path);
    expect(response?.status()).toBe(403);
    await other.close();
  });

  test('the systems page shows the sample play to an editor of its scope, with its player', async ({
    page,
    browser,
    baseURL,
  }) => {
    await signIn(page, accounts.editor);
    await page.goto(pages.systems.path);
    await expect(page.getByRole('img', { name: /Schéma du système/ })).toBeVisible();
    await expect(page.getByText('Horns : entrée et écran')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lecture' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Variantes' })).toBeVisible();

    // The coach of another team does not reach the page, so does not see the play either.
    const other = await browser.newContext({ baseURL });
    const otherPage = await other.newPage();
    await signIn(otherPage, accounts.coachSm1);
    const response = await otherPage.goto(pages.systems.path);
    expect(response?.status()).toBe(403);
    await other.close();
  });

  test('the blocks of the members page follow the role of the viewer', async ({
    page,
    browser,
    baseURL,
  }) => {
    // A visitor is sent to the login page.
    await page.goto(pages.members.path);
    await expect(page).toHaveURL(/\/auth\/connexion/);

    // A member reads the public block and not the one for managers.
    await signIn(page, accounts.member);
    await page.goto(pages.members.path);
    await expect(page.getByText(DEMO.blocks.membersPublic)).toBeVisible();
    await expect(page.getByText(DEMO.blocks.membersManagers)).toHaveCount(0);
    for (const label of DEMO.memberMenuItems) {
      await expect(page.locator('header').getByRole('link', { name: label })).toBeVisible();
    }

    // A manager reads both.
    const other = await browser.newContext({ baseURL });
    const managerPage = await other.newPage();
    await signIn(managerPage, accounts.manager);
    await managerPage.goto(pages.members.path);
    await expect(managerPage.getByText(DEMO.blocks.membersPublic)).toBeVisible();
    await expect(managerPage.getByText(DEMO.blocks.membersManagers)).toBeVisible();
    await other.close();
  });

  test('a coach sees the pages of their own team in the administration, not the others', async ({
    page,
  }) => {
    await signIn(page, accounts.coachSm1);
    await page.goto('/admin/pages');
    await expect(
      page.getByRole('link', { name: `Modifier la page ${pages.sm1.title}` }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: `Modifier la page ${pages.sf1.title}` }),
    ).toHaveCount(0);
  });

  test('an admin sees the pending invitation and the scopes', async ({ page }) => {
    await signIn(page, accounts.admin);
    // 26 invitations, 20 per page, in the order of the seed file: the pending coach is the last of
    // the first page.
    await page.goto('/admin/invitations');
    await expect(page.getByText(DEMO.invitedEmail)).toBeVisible();
    await page.goto('/admin/perimetres');
    for (const name of Object.values(DEMO.scopes)) {
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }
  });
});
