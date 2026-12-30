// The import: creates the demo from the files of `packages/seed/data`, as the first admin, through
// the domain modules of `packages/core`. Redirects are the one direct insert: a redirect only
// exists as a side effect of renaming a page.
import { randomUUID } from 'node:crypto';

import {
  assignRole,
  createInvitation,
  createScope,
} from '@hoopers-club/core/access/mutations.server';
import { getActor } from '@hoopers-club/core/access/queries.server';
import { uploadImage } from '@hoopers-club/core/media/mutations.server';
import type { ImageStorage } from '@hoopers-club/core/media/storage.server';
import { saveMenu } from '@hoopers-club/core/menus/mutations.server';
import { createPage } from '@hoopers-club/core/pages/mutations.server';
import { createPlay } from '@hoopers-club/core/plays/mutations.server';
import { createCategory, createPost, createTag } from '@hoopers-club/core/posts/mutations.server';
import { updateSiteSettings } from '@hoopers-club/core/site/mutations.server';
import { type Database, schema } from '@hoopers-club/db';
import { createAccount, LOCAL_ADMIN_PASSWORD } from '@hoopers-club/db/seed-admin';
import { eq } from 'drizzle-orm';

import type { SeedBlock, SeedMenuItem, SeedPage } from './files';
import { type ParsedSeed, SeedDataError, walkPages } from './read';

export type ImportResult =
  | { status: 'imported'; pages: number; posts: number; images: number; plays: number }
  | { status: 'skipped'; reason: string };

/**
 * Creates the demo. Stops, without touching anything, when the site already has a page: images
 * have no natural key, so merging with existing content would be guesswork.
 */
export async function runImport(
  db: Database,
  storage: ImageStorage,
  seed: ParsedSeed,
  adminEmail: string,
): Promise<ImportResult> {
  const [existing] = await db.select({ id: schema.pages.id }).from(schema.pages).limit(1);
  if (existing) {
    return {
      status: 'skipped',
      reason:
        'The site already has pages, so the demo is not imported. Run `make db-reset` to start over.',
    };
  }

  const [admin] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, adminEmail.toLowerCase()));
  if (!admin)
    throw new SeedDataError(
      `The first admin ${adminEmail} does not exist: run the base seed first.`,
    );
  const actor = await getActor(db, admin.id);
  if (!actor) throw new SeedDataError(`The first admin ${adminEmail} has no roles.`);

  const { data, files } = seed;

  // Scopes.
  const scopeId = new Map<string, string>();
  for (const scope of data['scopes.json']) {
    const created = await createScope(db, admin.id, { label: scope.label, name: scope.name });
    scopeId.set(scope.name, created.id);
  }
  const scopeOf = (name: string | null) => (name === null ? null : scopeId.get(name)!);
  const scopesOf = (names: readonly string[]) => names.map((name) => scopeId.get(name)!);

  // Accounts and their roles.
  for (const account of data['accounts.json']) {
    const { userId } = await createAccount(
      db,
      { email: account.email, password: LOCAL_ADMIN_PASSWORD },
      account.name,
    );
    for (const { role, scope } of account.roles) {
      await assignRole(db, admin.id, userId, { role, scopeId: scopeOf(scope) });
    }
  }

  // Images.
  const imageId = new Map<string, string>();
  for (const image of data['images.json']) {
    const created = await uploadImage(db, storage, actor, {
      file: { name: image.file, bytes: files.get(`images/${image.file}`) as Buffer },
      altText: image.altText,
      minRole: image.minRole,
      scopeIds: scopesOf(image.scopes),
    });
    imageId.set(image.file, created.id);
  }
  const imageOf = (file: string | null) => (file === null ? null : imageId.get(file)!);

  // Site header.
  const site = data['site.json'];
  await updateSiteSettings(db, admin.id, {
    title: site.title,
    headerColor: site.headerColor,
    headerTextColor: site.headerTextColor,
    headerImageId: imageOf(site.headerImage),
    headerLogoId: imageOf(site.headerLogo),
  });

  // Plays, before the pages whose blocks show them.
  const playId = new Map<string, string>();
  for (const play of data['plays.json']) {
    const created = await createPlay(db, actor, {
      title: play.title,
      publicationStatus: play.status,
      scopeIds: scopesOf(play.scopes),
      minRole: play.minRole,
      data: play.document,
    });
    playId.set(play.title, created.id);
  }

  // Pages, parents first.
  const pageId = new Map<string, string>();
  const blockOf = (block: SeedBlock) => ({
    id: randomUUID(),
    type: block.type,
    minRole: block.minRole,
    data:
      block.type === 'markdown'
        ? { markdown: files.get(block.file) as string }
        : block.type === 'gallery'
          ? { imageIds: block.images.map((file) => imageId.get(file)!) }
          : block.type === 'play'
            ? { playId: block.play === null ? null : playId.get(block.play)! }
            : {},
  });
  const createTree = async (pages: readonly SeedPage[], parentId: string | null) => {
    for (const page of pages) {
      const saved = await createPage(
        db,
        actor,
        {
          title: page.title,
          slug: page.slug,
          parentId,
          publicationStatus: page.status,
          publicationStartDate: page.publicationStartDate
            ? new Date(page.publicationStartDate)
            : null,
          publicationEndDate: page.publicationEndDate ? new Date(page.publicationEndDate) : null,
          scope:
            page.scope.mode === 'own'
              ? { mode: 'own', scopeIds: scopesOf(page.scope.names) }
              : { mode: 'inherit', scopeIds: [] },
          minRole: page.minRole,
          seoTitle: page.seo.title,
          seoDescription: page.seo.description,
          seoImageId: imageOf(page.seo.image),
        },
        { expectedVersion: 1, blocks: page.blocks.map(blockOf) },
      );
      pageId.set(saved.page.path, saved.page.id);
      await createTree(page.children, saved.page.id);
    }
  };
  await createTree(data['pages.json'], null);
  let pageCount = 0;
  walkPages(data['pages.json'], () => (pageCount += 1));

  // Categories and tags, then the posts with their layouts.
  const categoryId = new Map<string, string>();
  for (const category of data['categories.json']) {
    categoryId.set(category.slug, (await createCategory(db, actor, category)).id);
  }
  const tagId = new Map<string, string>();
  for (const tag of data['tags.json']) {
    tagId.set(tag.slug, (await createTag(db, actor, tag)).id);
  }
  const postId = new Map<string, string>();
  for (const post of data['posts.json']) {
    const saved = await createPost(
      db,
      actor,
      {
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        publicationStatus: post.status,
        publicationStartDate: post.publicationStartDate
          ? new Date(post.publicationStartDate)
          : null,
        publicationEndDate: post.publicationEndDate ? new Date(post.publicationEndDate) : null,
        scopeIds: scopesOf(post.scopes),
        minRole: post.minRole,
        categoryIds: post.categories.map((slug) => categoryId.get(slug)!),
        tagIds: post.tags.map((slug) => tagId.get(slug)!),
        seoTitle: post.seo.title,
        seoDescription: post.seo.description,
        seoImageId: imageOf(post.seo.image),
      },
      { expectedVersion: 1, blocks: post.blocks.map(blockOf) },
    );
    postId.set(post.slug, saved.post.id);
  }

  // Menus.
  for (const key of ['main', 'footer'] as const) {
    const [menu] = await db.select().from(schema.menus).where(eq(schema.menus.key, key));
    const items: {
      id: string;
      parentId: string | null;
      position: number;
      label: string;
      target: unknown;
    }[] = [];
    const flatten = (nodes: readonly SeedMenuItem[], parentId: string | null) => {
      nodes.forEach((node, position) => {
        const id = randomUUID();
        const target =
          node.target.type === 'page'
            ? { type: 'page', pageId: pageId.get(node.target.page)! }
            : node.target.type === 'post'
              ? { type: 'post', postId: postId.get(node.target.post)! }
              : node.target;
        items.push({ id, parentId, position, label: node.label, target });
        flatten(node.children, id);
      });
    };
    flatten(data['menus.json'][key], null);
    await saveMenu(db, admin.id, key, { version: menu!.version, items });
  }

  // Redirects: a path that a page used to have.
  for (const redirect of data['redirects.json']) {
    await db
      .insert(schema.redirects)
      .values({ fromPath: redirect.from, pageId: pageId.get(redirect.page)! });
  }

  // Invitations, last: they expire 7 days after the import, except the ones that are made expired
  // by creating them in the past.
  const longAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  for (const invitation of data['invitations.json']) {
    await createInvitation(
      db,
      admin.id,
      {
        email: invitation.email,
        assignments: invitation.roles.map((role) => ({
          role: role.role,
          scopeId: scopeOf(role.scope),
        })),
      },
      invitation.expired ? longAgo : undefined,
    );
  }

  return {
    status: 'imported',
    pages: pageCount,
    posts: data['posts.json'].length,
    images: data['images.json'].length,
    plays: data['plays.json'].length,
  };
}
