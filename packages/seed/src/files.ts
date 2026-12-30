// The shape of the files in `packages/seed/data`. The export writes them, the import reads them
// through these schemas, and every reference between records is by natural key: a scope by its
// name, an image by its file name, a page by its path, a post, a category and a tag by their slug, a play by its title.
import { ASSIGNABLE_ROLES, ROLES } from '@hoopers-club/core/access/types';
import { ROUTE_KEYS } from '@hoopers-club/core/menus/types';
import { z } from 'zod';

const role = z.enum(ROLES);
const assignableRole = z.enum(ASSIGNABLE_ROLES);
const isoDate = z.iso.datetime();
const text = z.string().min(1);
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/);

export const siteFileSchema = z.strictObject({
  title: text,
  headerColor: hexColor,
  headerTextColor: hexColor.nullable(),
  /** The file name of an image of `images.json`. */
  headerImage: text.nullable(),
  headerLogo: text.nullable(),
});

export const scopesFileSchema = z.array(z.strictObject({ name: text, label: text }));

const assignment = z.strictObject({
  role: assignableRole,
  /** The name of a scope, or null for a global role. */
  scope: text.nullable(),
});

export const accountsFileSchema = z.array(
  z.strictObject({ name: text, email: z.email(), roles: z.array(assignment) }),
);

/** Like an account, an invitation lists its roles: none means a plain viewer. */
export const invitationsFileSchema = z.array(
  z.strictObject({
    email: z.email(),
    roles: z.array(assignment),
    /** True for an invitation whose link is past its date. Left out when it is still valid. */
    expired: z.literal(true).optional(),
  }),
);

export const imagesFileSchema = z.array(
  z.strictObject({
    /** The name of the file in `images/`. */
    file: text,
    altText: text,
    minRole: role,
    /** The names of the scopes of the image; none means an image for everybody. */
    scopes: z.array(text),
  }),
);

const blockSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('markdown'),
    minRole: role,
    /** The path of a Markdown file, relative to the data folder. */
    file: text,
  }),
  z.strictObject({ type: z.literal('separator'), minRole: role }),
  z.strictObject({
    type: z.literal('gallery'),
    minRole: role,
    /** File names of images of `images.json`, in display order. */
    images: z.array(text),
  }),
  z.strictObject({
    type: z.literal('play'),
    minRole: role,
    /** The title of a play of `plays.json`: or null for a block with no play picked. */
    play: text.nullable(),
  }),
]);
export type SeedBlock = z.infer<typeof blockSchema>;

export type SeedPage = {
  title: string;
  slug: string;
  status: 'draft' | 'published' | 'withdrawn';
  publicationStartDate: string | null;
  publicationEndDate: string | null;
  scope: { mode: 'inherit' } | { mode: 'own'; names: string[] };
  minRole: (typeof ROLES)[number] | null;
  seo: { title: string | null; description: string | null; image: string | null };
  blocks: SeedBlock[];
  children: SeedPage[];
};

const pageSchema: z.ZodType<SeedPage> = z.lazy(() =>
  z.strictObject({
    title: text,
    slug: z.string(),
    status: z.enum(['draft', 'published', 'withdrawn']),
    publicationStartDate: isoDate.nullable(),
    publicationEndDate: isoDate.nullable(),
    scope: z.discriminatedUnion('mode', [
      z.strictObject({ mode: z.literal('inherit') }),
      z.strictObject({ mode: z.literal('own'), names: z.array(text) }),
    ]),
    minRole: role.nullable(),
    seo: z.strictObject({
      title: text.nullable(),
      description: text.nullable(),
      image: text.nullable(),
    }),
    blocks: z.array(blockSchema),
    children: z.array(pageSchema),
  }),
);

export const pagesFileSchema = z.array(pageSchema);

const menuTargetSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('none') }),
  /** `page` is the path of a page; a deleted page cannot be exported. */
  z.strictObject({ type: z.literal('page'), page: z.string() }),
  /** `post` is the slug of a post. */
  z.strictObject({ type: z.literal('post'), post: text }),
  z.strictObject({ type: z.literal('url'), url: text }),
  z.strictObject({ type: z.literal('route'), route: z.enum(ROUTE_KEYS) }),
]);

export type SeedMenuItem = {
  label: string;
  target: z.infer<typeof menuTargetSchema>;
  children: SeedMenuItem[];
};

const menuItemSchema: z.ZodType<SeedMenuItem> = z.lazy(() =>
  z.strictObject({
    label: text,
    target: menuTargetSchema,
    children: z.array(menuItemSchema),
  }),
);

export const menusFileSchema = z.strictObject({
  main: z.array(menuItemSchema),
  footer: z.array(menuItemSchema),
});

/** A category or a tag: the slug is its key, in the posts and in the filters of the blog. */
export const taxonomyFileSchema = z.array(z.strictObject({ slug: text, label: text }));

export const postsFileSchema = z.array(
  z.strictObject({
    title: text,
    slug: text,
    excerpt: text.nullable(),
    status: z.enum(['draft', 'published', 'withdrawn']),
    publicationStartDate: isoDate.nullable(),
    publicationEndDate: isoDate.nullable(),
    /** The names of the scopes of the post; none means a post for everybody. */
    scopes: z.array(text),
    /** A post has no parent to inherit from: the minimum role is always set. */
    minRole: role,
    seo: z.strictObject({
      title: text.nullable(),
      description: text.nullable(),
      image: text.nullable(),
    }),
    /** Slugs of the categories and of the tags of `categories.json` and `tags.json`. */
    categories: z.array(text),
    tags: z.array(text),
    blocks: z.array(blockSchema),
  }),
);
export type SeedPost = z.infer<typeof postsFileSchema>[number];

/**
 * A play, by its title. The document is the stored play without the `id` and the `name`, which
 * the server sets from the row.
 */
export const playsFileSchema = z.array(
  z.strictObject({
    title: text,
    status: z.enum(['draft', 'published', 'withdrawn']),
    /** The names of the scopes of the play; none means a play for everybody. */
    scopes: z.array(text),
    minRole: role,
    document: z.record(z.string(), z.unknown()),
  }),
);
export type SeedPlay = z.infer<typeof playsFileSchema>[number];

export const redirectsFileSchema = z.array(z.strictObject({ from: text, page: z.string() }));

/** Every file of the data folder that is JSON, by name. */
export const JSON_FILES = {
  'site.json': siteFileSchema,
  'scopes.json': scopesFileSchema,
  'accounts.json': accountsFileSchema,
  'invitations.json': invitationsFileSchema,
  'images.json': imagesFileSchema,
  'pages.json': pagesFileSchema,
  'menus.json': menusFileSchema,
  'categories.json': taxonomyFileSchema,
  'tags.json': taxonomyFileSchema,
  'posts.json': postsFileSchema,
  'plays.json': playsFileSchema,
  'redirects.json': redirectsFileSchema,
} as const;

export type SeedData = {
  [Name in keyof typeof JSON_FILES]: z.output<(typeof JSON_FILES)[Name]>;
};

/** The whole data folder in memory: JSON, Markdown blocks and image originals, by relative path. */
export type SeedFiles = Map<string, string | Buffer>;

/**
 * The block types that the files know how to hold. A test fails when a type is registered in
 * `packages/core` without being here, so the plan that adds a block type cannot forget its export
 * and its import (a block that carries images needs its references turned into file names).
 */
export const SEEDED_BLOCK_TYPES = ['markdown', 'separator', 'gallery', 'play'] as const;
