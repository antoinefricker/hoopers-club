import { setMenu } from './support/cms-menus';
import { addBlock, blockCards, openTab, savePage } from './support/cms-pages';
import { daysFromNow, hoursAgo, insertPost, insertTaxonomy } from './support/cms-posts';
import { expect, test } from './support/fixtures';
import { signIn, signInWithPassword } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters and the database, so they run one after the other.
test.describe.configure({ mode: 'serial' });

test.describe('writing and publishing a post', () => {
  test('an editor writes a post, a manager publishes it and a visitor reads it', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const title = `Victoire ${runId}`;
    const slug = `victoire-${runId}`;
    const matchs = `Matchs ${runId}`;
    const club = `Club ${runId}`;
    const tag = `U13 ${runId}`;
    await insertTaxonomy(database, 'category', `matchs-${runId}`, matchs);
    await insertTaxonomy(database, 'category', `club-${runId}`, club);
    await insertTaxonomy(database, 'tag', `u13-${runId}`, tag);

    // The editor writes the post: a text, two categories, a tag and a SEO title.
    await signIn(page, editor);
    await page.goto('/admin/articles/nouveau');
    await page.getByLabel('Titre', { exact: true }).fill(title);
    // The address follows the title until it is edited.
    await expect(page.getByLabel('Adresse', { exact: true })).toHaveValue(slug);
    await page.getByRole('checkbox', { name: matchs }).check();
    await page.getByRole('checkbox', { name: club }).check();
    await page.getByRole('checkbox', { name: tag }).check();
    await openTab(page, 'Référencement et partage');
    await page.getByLabel('Titre pour les moteurs de recherche').fill(`SEO ${runId}`);
    // An editor does not publish.
    await openTab(page, 'Publication et accès');
    await expect(page.getByLabel('État')).toBeDisabled();
    await addBlock(page, 'Texte');
    await blockCards(page).nth(0).getByLabel('Texte', { exact: true }).fill(`Bravo ${runId}`);
    await savePage(page);

    await expect(toasts(page, 'L’article a été créé.', 'success').first()).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/articles\/[0-9a-f-]{36}$/);
    const editUrl = page.url().replace(/\?.*$/, '');

    // A visitor does not see a draft.
    const visitorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const visitor = await visitorContext.newPage();
    expect((await visitor.goto(`/blog/${slug}`))?.status()).toBe(404);

    // The manager publishes it: the start date was filled in when the post was created.
    const managerContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, manager);
    await managerPage.goto(editUrl);
    // An existing post opens with every tab closed.
    await openTab(managerPage, 'Publication et accès');
    await expect(managerPage.getByLabel('État')).toBeEnabled();
    await managerPage.getByLabel('État').selectOption('published');
    await savePage(managerPage);
    await expect(
      toasts(managerPage, 'L’article a été enregistré.', 'success').first(),
    ).toBeVisible();

    // The visitor finds it in the feed, opens it and sees the SEO title in the tab.
    await visitor.goto('/blog');
    await visitor.getByRole('link', { name: title }).click();
    await expect(visitor).toHaveURL(new RegExp(`/blog/${slug}$`));
    await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(visitor.getByText(`Bravo ${runId}`)).toBeVisible();
    await expect(visitor).toHaveTitle(`SEO ${runId} – HoopersClub`);
    await expect(visitor.getByRole('link', { name: matchs })).toBeVisible();
    await expect(visitor.getByRole('link', { name: `#${tag}` })).toBeVisible();

    // And in the RSS feed and the sitemap, with absolute links.
    const rss = await visitor.request.get('/rss.xml');
    expect(rss.headers()['content-type']).toContain('application/rss+xml');
    const rssBody = await rss.text();
    expect(rssBody).toContain(`<title>${title}</title>`);
    expect(rssBody).toContain(`${baseURL}/blog/${slug}`);
    expect(rssBody).toContain(`<category>${matchs}</category>`);
    const sitemap = await (await visitor.request.get('/sitemap.xml')).text();
    expect(sitemap).toContain(`<loc>${baseURL}/blog/${slug}</loc>`);

    await visitorContext.close();
    await managerContext.close();
  });
});

test.describe('what a visitor does not see', () => {
  test('a draft, a withdrawn, a scheduled and an expired post are hidden, and the editor reads the draft', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const hidden = {
      draft: await insertPost(database, {
        title: `Brouillon ${runId}`,
        slug: `brouillon-${runId}`,
        status: 'draft',
        markdown: `Texte du brouillon ${runId}`,
      }),
      withdrawn: await insertPost(database, {
        title: `Retiré ${runId}`,
        slug: `retire-${runId}`,
        status: 'withdrawn',
      }),
      scheduled: await insertPost(database, {
        title: `Programmé ${runId}`,
        slug: `programme-${runId}`,
        start: daysFromNow(10),
      }),
      expired: await insertPost(database, {
        title: `Expiré ${runId}`,
        slug: `expire-${runId}`,
        start: hoursAgo(48),
        end: hoursAgo(24),
      }),
    };
    const visible = await insertPost(database, {
      title: `Visible ${runId}`,
      slug: `visible-${runId}`,
    });

    const visitorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const visitor = await visitorContext.newPage();
    await visitor.goto('/blog');
    await expect(visitor.getByRole('link', { name: visible.title })).toBeVisible();
    for (const post of Object.values(hidden)) {
      await expect(visitor.getByRole('link', { name: post.title })).toHaveCount(0);
      expect((await visitor.goto(`/blog/${post.slug}`))?.status(), post.slug).toBe(404);
    }
    const feeds = [
      await (await visitor.request.get('/rss.xml')).text(),
      await (await visitor.request.get('/sitemap.xml')).text(),
    ];
    for (const body of feeds) {
      expect(body).toContain(visible.slug);
      for (const post of Object.values(hidden)) expect(body).not.toContain(post.slug);
    }
    await visitorContext.close();

    // The editor reads the draft, with a banner that says nobody else can.
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    const response = await page.goto(`/blog/${hidden.draft.slug}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('status')).toContainText('Brouillon');
    await expect(page.getByText(`Texte du brouillon ${runId}`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Modifier cet article' })).toBeVisible();
  });

  test('a post for members sends a visitor to the login, refuses a viewer and shows to a member', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const post = await insertPost(database, {
      title: `Membres ${runId}`,
      slug: `membres-${runId}`,
      minRole: 'member',
      markdown: `Réservé aux membres ${runId}`,
    });
    const member = await makeAccount({ label: 'member', roles: [{ role: 'member' }] });
    const viewer = await makeAccount({ label: 'viewer' });

    // The feed does not list it for a visitor, and the post sends them to the login page.
    await page.goto('/blog');
    await expect(page.getByRole('link', { name: post.title })).toHaveCount(0);
    await page.goto(`/blog/${post.slug}`);
    await expect(page).toHaveURL(/\/auth\/connexion/);

    // Signing in brings them back to the post.
    await signInWithPassword(page, member.email, member.password);
    await expect(page).toHaveURL(new RegExp(`/blog/${post.slug}$`));
    await expect(page.getByText(`Réservé aux membres ${runId}`)).toBeVisible();
    await page.goto('/blog');
    await expect(page.getByRole('link', { name: post.title })).toBeVisible();

    // A viewer is signed in but refused, and the feed does not list it either.
    const viewerContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const viewerPage = await viewerContext.newPage();
    await signIn(viewerPage, viewer);
    const refused = await viewerPage.goto(`/blog/${post.slug}`);
    expect(refused?.status()).toBe(403);
    await expect(viewerPage.getByText('Accès refusé')).toBeVisible();
    await viewerPage.goto('/blog');
    await expect(viewerPage.getByRole('link', { name: post.title })).toHaveCount(0);
    await viewerContext.close();
  });
});

test.describe('the feed', () => {
  test('filters by category and tag, and paginates', async ({ page, database, runId }) => {
    const category = await insertTaxonomy(database, 'category', `cat-${runId}`, `Cat ${runId}`);
    const other = await insertTaxonomy(database, 'category', `autre-${runId}`, `Autre ${runId}`);
    const tag = await insertTaxonomy(database, 'tag', `tag-${runId}`, `Tag ${runId}`);
    // Eleven posts, newest first: the feed shows ten per page. Three carry the tag.
    for (let index = 0; index < 11; index++) {
      await insertPost(database, {
        title: `Article ${String(index).padStart(2, '0')} ${runId}`,
        slug: `article-${index}-${runId}`,
        start: hoursAgo(index + 1),
        categoryIds: [category],
        tagIds: index < 3 ? [tag] : [],
      });
    }
    await insertPost(database, {
      title: `Hors catégorie ${runId}`,
      slug: `hors-${runId}`,
      categoryIds: [other],
    });

    await page.goto(`/blog?categorie=cat-${runId}`);
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(10);
    await expect(page.getByRole('link', { name: `Article 00 ${runId}` })).toBeVisible();
    await expect(page.getByRole('link', { name: `Article 10 ${runId}` })).toHaveCount(0);
    await expect(page.getByRole('link', { name: `Hors catégorie ${runId}` })).toHaveCount(0);

    // The second page keeps the filter.
    await page.getByRole('link', { name: 'Page 2' }).click();
    await expect(page).toHaveURL(new RegExp(`categorie=cat-${runId}&page=2$`));
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
    await expect(page.getByRole('link', { name: `Article 10 ${runId}` })).toBeVisible();

    // The tag filter keeps the category and drops the page.
    await page.getByRole('link', { name: `Tag ${runId}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`categorie=cat-${runId}&etiquette=tag-${runId}$`));
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(3);

    // A filter that names nothing is a 404.
    expect((await page.goto('/blog?categorie=nope'))?.status()).toBe(404);
  });
});

test.describe('the administration', () => {
  test('an editor of one scope cannot leave a post without a scope and only sees their own', async ({
    page,
    database,
    makeAccount,
    makeScope,
    runId,
  }) => {
    const mine = await makeScope('mine');
    const theirs = await makeScope('theirs');
    const editor = await makeAccount({
      label: 'scoped-editor',
      roles: [{ role: 'editor', scope: mine }],
    });
    const own = await insertPost(database, {
      title: `Le mien ${runId}`,
      slug: `mien-${runId}`,
      scopeIds: [mine.id],
    });
    const foreign = await insertPost(database, {
      title: `Pas le mien ${runId}`,
      slug: `autre-${runId}`,
      scopeIds: [theirs.id],
    });

    await signIn(page, editor);
    await page.goto('/admin/articles');
    await expect(page.getByRole('link', { name: `Modifier l’article ${own.title}` })).toBeVisible();
    await expect(page.getByText(foreign.title)).toHaveCount(0);

    await page.goto('/admin/articles/nouveau');
    await openTab(page, 'Publication et accès');
    // The new post starts on the scope of the editor, the only one they may choose.
    const scope = page.getByLabel('Périmètre');
    await expect(scope).toHaveText(mine.name);
    await scope.click();
    const choices = page.getByRole('group', { name: 'Périmètres' }).getByRole('checkbox');
    await expect(choices).toHaveCount(1);
    await expect(choices.first()).toBeChecked();
  });

  test('a second save of the same post shows the conflict', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const post = await insertPost(database, {
      title: `Conflit ${runId}`,
      slug: `conflit-${runId}`,
    });
    const editUrl = `/admin/articles/${post.id}`;

    await signIn(page, manager);
    await page.goto(editUrl);
    const otherContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const other = await otherContext.newPage();
    await signIn(other, manager);
    await other.goto(editUrl);

    // Both have loaded the same version: the first save wins, the second is refused.
    await openTab(page, 'Article');
    await page.getByLabel('Extrait').fill('Premier changement');
    await savePage(page);
    await expect(toasts(page, 'L’article a été enregistré.', 'success').first()).toBeVisible();

    await openTab(other, 'Article');
    await other.getByLabel('Extrait').fill('Second changement');
    await savePage(other);
    await expect(toasts(other, /modifié par une autre personne/, 'error').first()).toBeVisible();
    await otherContext.close();
  });

  test('a post in the menu shows in the public header, and shows as deleted once it is gone', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const post = await insertPost(database, { title: `Menu ${runId}`, slug: `menu-${runId}` });
    await setMenu(database, 'main', [
      { label: `Lien ${runId}`, post: post.id },
      { label: `Blog ${runId}`, route: 'blog' },
    ]);

    const visitorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const visitor = await visitorContext.newPage();
    await visitor.goto('/');
    const header = visitor.locator('header').first();
    await expect(header.getByRole('link', { name: `Lien ${runId}` })).toHaveAttribute(
      'href',
      `/blog/${post.slug}`,
    );
    await expect(header.getByRole('link', { name: `Blog ${runId}` })).toHaveAttribute(
      'href',
      '/blog',
    );
    await visitorContext.close();

    // The manager deletes the post: the menu keeps the item and flags it.
    await signIn(page, manager);
    await page.goto('/admin/articles');
    await page.getByRole('button', { name: `Supprimer l’article ${post.title}` }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Supprimer l’article', exact: true })
      .click();
    await expect(toasts(page, 'L’article a été supprimé.', 'success').first()).toBeVisible();

    await page.goto('/admin/menus');
    await expect(page.getByText('Article supprimé').first()).toBeVisible();
  });
});
