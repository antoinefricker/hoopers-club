// The export: reads the database and builds the files of `packages/seed/data`. It is
// deterministic: the same database gives the same bytes, so a commit only shows what changed.
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { variantKey } from '@hoopers-club/core/media/process.server';
import type { Bucket, ImageStorage } from '@hoopers-club/core/media/storage.server';
import type { RouteKey } from '@hoopers-club/core/menus/types';
import { type Database, schema } from '@hoopers-club/db';
import { DEMO_ACCOUNTS, LOCAL_ADMIN_EMAIL } from '@hoopers-club/db/seed-admin';
import { asc } from 'drizzle-orm';
import * as prettier from 'prettier';

import type { SeedBlock, SeedFiles, SeedMenuItem, SeedPage, SeedPlay, SeedPost } from './files';
import { fileSlug } from './slug';

/** Reads the bytes of an original image from the bucket that holds it. */
export type OriginalReader = (bucket: Bucket, key: string) => Promise<Buffer>;

/** Reads through the URLs of the storage: the CDN for a public image, a signed URL otherwise. */
export function readThroughUrls(storage: ImageStorage): OriginalReader {
  return async (bucket, key) => {
    const url = bucket === 'public' ? storage.publicUrl(key) : await storage.presignedUrl(key, 60);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Cannot read ${bucket}/${key}: HTTP ${response.status}.`);
    return Buffer.from(await response.arrayBuffer());
  };
}

export type ExportOptions = {
  readOriginal: OriginalReader;
  /** Accounts of the base seed, which a fresh install already has: they are left out. */
  baseEmails?: readonly string[];
};

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The emails of the accounts that the base seed creates. */
export function defaultBaseEmails(source: Record<string, string | undefined> = process.env) {
  return [
    LOCAL_ADMIN_EMAIL,
    ...DEMO_ACCOUNTS.map((account) => account.email),
    ...(source.SEED_ADMIN_EMAIL ? [source.SEED_ADMIN_EMAIL.toLowerCase()] : []),
  ];
}

/** Reads the whole database into the files of the data folder. */
export async function buildExport(db: Database, options: ExportOptions): Promise<SeedFiles> {
  const baseEmails = new Set(
    (options.baseEmails ?? defaultBaseEmails()).map((e) => e.toLowerCase()),
  );
  const files: SeedFiles = new Map();

  // Scopes.
  const scopeRows = await db.select().from(schema.scopes);
  const scopeName = new Map(scopeRows.map((scope) => [scope.id, scope.name]));
  const scopeOf = (id: string | null) => (id === null ? null : (scopeName.get(id) ?? null));
  /** The names of the scopes of each kind of content, sorted so that the export is stable. */
  const linkNames = (links: { scopeId: string; [key: string]: string }[], key: string) => {
    const found = new Map<string, string[]>();
    for (const link of links) {
      found.set(link[key]!, [...(found.get(link[key]!) ?? []), scopeName.get(link.scopeId)!]);
    }
    for (const names of found.values()) names.sort(byText);
    return (id: string) => found.get(id) ?? [];
  };
  const imageScopes = linkNames(await db.select().from(schema.imageScopes), 'imageId');
  const pageScopes = linkNames(await db.select().from(schema.pageScopes), 'pageId');
  const playScopes = linkNames(await db.select().from(schema.playScopes), 'playId');
  const postScopes = linkNames(await db.select().from(schema.postScopes), 'postId');
  files.set(
    'scopes.json',
    json(
      scopeRows.map(({ name, label }) => ({ name, label })).sort((a, b) => byText(a.name, b.name)),
    ),
  );

  // Images: a file name from the alt text, made unique with a numeric suffix, in creation order.
  const imageRows = await db
    .select()
    .from(schema.images)
    .orderBy(asc(schema.images.createdAt), asc(schema.images.id));
  const fileOf = new Map<string, string>();
  const taken = new Set<string>();
  for (const image of imageRows) {
    const extension = EXTENSIONS[image.mimeType] ?? 'bin';
    const base = fileSlug(image.altText);
    let name = `${base}.${extension}`;
    for (let n = 2; taken.has(name); n += 1) name = `${base}-${n}.${extension}`;
    taken.add(name);
    fileOf.set(image.id, name);
  }
  const imageFile = (id: string | null) => {
    if (id === null) return null;
    const name = fileOf.get(id);
    if (!name) throw new Error(`The image ${id} is used but does not exist.`);
    return name;
  };
  const imageEntries = [];
  for (const image of imageRows) {
    const file = fileOf.get(image.id)!;
    const bucket: Bucket = image.minRole === 'public' ? 'public' : 'private';
    const key = variantKey(image.id, 'original', image.mimeType as 'image/jpeg');
    files.set(`images/${file}`, await options.readOriginal(bucket, key));
    imageEntries.push({
      file,
      altText: image.altText,
      minRole: image.minRole,
      scopes: imageScopes(image.id),
    });
  }
  files.set('images.json', json(imageEntries.sort((a, b) => byText(a.file, b.file))));

  // Site header.
  const [settings] = await db.select().from(schema.siteSettings);
  if (!settings) throw new Error('The site settings row is missing.');
  files.set(
    'site.json',
    json({
      title: settings.title,
      headerColor: settings.headerColor,
      headerTextColor: settings.headerTextColor,
      headerImage: imageFile(settings.headerImageId),
      headerLogo: imageFile(settings.headerLogoId),
    }),
  );

  // Accounts, without the ones of the base seed.
  const users = await db.select().from(schema.user);
  const assignments = await db.select().from(schema.roleAssignments);
  files.set(
    'accounts.json',
    json(
      users
        .filter((user) => !baseEmails.has(user.email.toLowerCase()))
        .map((user) => ({
          name: user.name,
          email: user.email,
          roles: assignments
            .filter((assignment) => assignment.userId === user.id)
            .map((assignment) => ({ role: assignment.role, scope: scopeOf(assignment.scopeId) }))
            .sort((a, b) => byText(`${a.role}/${a.scope}`, `${b.role}/${b.scope}`)),
        }))
        .sort((a, b) => byText(a.email, b.email)),
    ),
  );

  // Pending invitations, expired ones included. The token is not exported: only its hash is stored.
  const invitationRows = await db.select().from(schema.invitations);
  const invitationRoleRows = await db.select().from(schema.invitationAssignments);
  files.set(
    'invitations.json',
    json(
      invitationRows
        .filter((invitation) => invitation.acceptedAt === null)
        .map((invitation) => ({
          email: invitation.email,
          roles: invitationRoleRows
            .filter((row) => row.invitationId === invitation.id)
            .map((row) => ({ role: row.role, scope: scopeOf(row.scopeId) }))
            .sort((a, b) => byText(`${a.role}/${a.scope}`, `${b.role}/${b.scope}`)),
          ...(invitation.expiresAt.getTime() <= Date.now() ? { expired: true as const } : {}),
        }))
        .sort((a, b) => byText(a.email, b.email)),
    ),
  );

  // Plays, by title. The `id` and the `name` of the document are the row's, so they are left out.
  const playRows = await db.select().from(schema.plays);
  const titleOfPlay = new Map(playRows.map((play) => [play.id, play.title]));
  files.set(
    'plays.json',
    json(
      playRows
        .map((play): SeedPlay => {
          const { id: _id, name: _name, ...document } = play.data as Record<string, unknown>;
          return {
            title: play.title,
            status: play.publicationStatus,
            scopes: playScopes(play.id),
            minRole: play.minRole,
            document: sortKeys(document) as Record<string, unknown>,
          };
        })
        .sort((a, b) => byText(a.title, b.title)),
    ),
  );

  // Pages: the tree in display order, with the blocks of each one.
  const pageRows = await db.select().from(schema.pages);
  const blockRows = await db
    .select()
    .from(schema.layoutBlocks)
    .orderBy(asc(schema.layoutBlocks.layoutId), asc(schema.layoutBlocks.position));
  const pathOf = new Map(pageRows.map((page) => [page.id, page.path]));
  const childrenOf = new Map<string | null, typeof pageRows>();
  for (const page of pageRows) {
    childrenOf.set(page.parentId, [...(childrenOf.get(page.parentId) ?? []), page]);
  }
  const imagesOfBlock = new Map<string, string[]>();
  for (const block of blockRows) {
    if (block.type === 'gallery') {
      const ids = (block.data as { imageIds: string[] }).imageIds;
      imagesOfBlock.set(
        block.id,
        ids.map((id) => imageFile(id)!),
      );
    }
  }
  // The blocks of a layout. The Markdown of each goes to its own file under `directory`.
  const blocksOf = (layoutId: string, directory: string): SeedBlock[] =>
    blockRows
      .filter((block) => block.layoutId === layoutId)
      .map((block, index): SeedBlock => {
        switch (block.type) {
          case 'markdown': {
            const file = `content/${directory}/${index}.md`;
            files.set(file, markdownText((block.data as { markdown: string }).markdown));
            return { type: 'markdown', minRole: block.minRole, file };
          }
          case 'separator':
            return { type: 'separator', minRole: block.minRole };
          case 'gallery':
            return {
              type: 'gallery',
              minRole: block.minRole,
              images: imagesOfBlock.get(block.id)!,
            };
          case 'play': {
            const playId = (block.data as { playId: string | null }).playId;
            const title = playId === null ? null : titleOfPlay.get(playId);
            if (title === undefined) {
              throw new Error(`A play block points to a play that was deleted.`);
            }
            return { type: 'play', minRole: block.minRole, play: title };
          }
          default:
            throw new Error(
              `The block type "${block.type}" has no mapping in the demo export. Add it to packages/seed.`,
            );
        }
      });
  const treeOf = (parentId: string | null): SeedPage[] =>
    (childrenOf.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position || byText(a.slug, b.slug))
      .map((page) => ({
        title: page.title,
        slug: page.slug,
        status: page.publicationStatus,
        publicationStartDate: page.publicationStartDate?.toISOString() ?? null,
        publicationEndDate: page.publicationEndDate?.toISOString() ?? null,
        scope:
          page.scopeMode === 'own'
            ? { mode: 'own', names: pageScopes(page.id) }
            : { mode: 'inherit' },
        minRole: page.minRole,
        seo: {
          title: page.seoTitle,
          description: page.seoDescription,
          image: imageFile(page.seoImageId),
        },
        blocks: blocksOf(page.layoutId, page.path === '' ? 'home' : page.path),
        children: treeOf(page.id),
      }));
  files.set('pages.json', json(treeOf(null)));

  // Categories and tags, by slug.
  const taxonomyFile = (rows: { slug: string; label: string }[]) =>
    rows.map(({ slug, label }) => ({ slug, label })).sort((a, b) => byText(a.slug, b.slug));
  const categoryRows = await db.select().from(schema.categories);
  const tagRows = await db.select().from(schema.tags);
  files.set('categories.json', json(taxonomyFile(categoryRows)));
  files.set('tags.json', json(taxonomyFile(tagRows)));
  const categorySlug = new Map(categoryRows.map((row) => [row.id, row.slug]));
  const tagSlug = new Map(tagRows.map((row) => [row.id, row.slug]));

  // Posts, by slug, with the blocks of their layout under `content/blog/<slug>/`.
  const postRows = await db.select().from(schema.posts);
  const postCategoryRows = await db.select().from(schema.postCategories);
  const postTagRows = await db.select().from(schema.postTags);
  const slugOfPost = new Map(postRows.map((post) => [post.id, post.slug]));
  files.set(
    'posts.json',
    json(
      postRows
        .map((post): SeedPost => ({
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt,
          status: post.publicationStatus,
          publicationStartDate: post.publicationStartDate?.toISOString() ?? null,
          publicationEndDate: post.publicationEndDate?.toISOString() ?? null,
          scopes: postScopes(post.id),
          minRole: post.minRole,
          seo: {
            title: post.seoTitle,
            description: post.seoDescription,
            image: imageFile(post.seoImageId),
          },
          categories: postCategoryRows
            .filter((row) => row.postId === post.id)
            .map((row) => categorySlug.get(row.categoryId)!)
            .sort(byText),
          tags: postTagRows
            .filter((row) => row.postId === post.id)
            .map((row) => tagSlug.get(row.tagId)!)
            .sort(byText),
          blocks: blocksOf(post.layoutId, `blog/${post.slug}`),
        }))
        .sort((a, b) => byText(a.slug, b.slug)),
    ),
  );

  // Menus.
  const menuRows = await db.select().from(schema.menus);
  const itemRows = await db.select().from(schema.menuItems).orderBy(asc(schema.menuItems.position));
  const menuTree = (menuId: string, parentId: string | null): SeedMenuItem[] =>
    itemRows
      .filter((item) => item.menuId === menuId && item.parentId === parentId)
      .map((item): SeedMenuItem => {
        let target: SeedMenuItem['target'];
        if (item.targetType === 'page') {
          const pagePath = item.pageId ? pathOf.get(item.pageId) : undefined;
          if (pagePath === undefined) {
            throw new Error(`The menu item "${item.label}" points to a page that was deleted.`);
          }
          target = { type: 'page', page: pagePath };
        } else if (item.targetType === 'post') {
          const slug = item.postId ? slugOfPost.get(item.postId) : undefined;
          if (slug === undefined) {
            throw new Error(`The menu item "${item.label}" points to a post that was deleted.`);
          }
          target = { type: 'post', post: slug };
        } else if (item.targetType === 'url') {
          target = { type: 'url', url: item.url! };
        } else if (item.targetType === 'route') {
          target = { type: 'route', route: item.route as RouteKey };
        } else {
          target = { type: 'none' };
        }
        return { label: item.label, target, children: menuTree(menuId, item.id) };
      });
  const menuOf = (key: string) => {
    const menu = menuRows.find((row) => row.key === key);
    return menu ? menuTree(menu.id, null) : [];
  };
  files.set('menus.json', json({ main: menuOf('main'), footer: menuOf('footer') }));

  // Redirects.
  const redirectRows = await db.select().from(schema.redirects);
  files.set(
    'redirects.json',
    json(
      redirectRows
        .map((redirect) => ({ from: redirect.fromPath, page: pathOf.get(redirect.pageId)! }))
        .sort((a, b) => byText(a.from, b.from)),
    ),
  );

  return formatFiles(files);
}

/**
 * The keys of every object in alphabetical order. The database keeps a document's keys in its own
 * order, so without this the file would change from one export to the next.
 */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => byText(a, b))
        .map(([key, child]) => [key, sortKeys(child)]),
    );
  }
  return value;
}

type JsonValue = unknown;
/** A JSON file, as text to be formatted. */
function json(value: JsonValue): string {
  return JSON.stringify(value);
}

function markdownText(markdown: string): string {
  return markdown.endsWith('\n') ? markdown : `${markdown}\n`;
}

/** Formats the JSON and Markdown files with the repository's Prettier configuration. */
async function formatFiles(files: SeedFiles): Promise<SeedFiles> {
  const config = (await prettier.resolveConfig(path.join(process.cwd(), 'x.json'))) ?? {};
  const formatted: SeedFiles = new Map();
  for (const [name, content] of files) {
    if (typeof content !== 'string') formatted.set(name, content);
    else if (name.endsWith('.json')) {
      formatted.set(name, await prettier.format(content, { ...config, parser: 'json' }));
    } else {
      formatted.set(name, await prettier.format(content, { ...config, parser: 'markdown' }));
    }
  }
  return formatted;
}

/** Rewrites the data folder: files of removed pages and images disappear, `git diff` is the review. */
export async function writeFiles(directory: string, files: SeedFiles): Promise<void> {
  const existing = await readdir(directory).catch(() => []);
  for (const entry of existing) await rm(path.join(directory, entry), { recursive: true });
  await mkdir(directory, { recursive: true });
  for (const [name, content] of files) {
    const target = path.join(directory, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}
