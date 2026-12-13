// What the layouts do with the images of the library, read for the media module.
//
// It only reads `layout_block_images`, `layout_blocks`, `pages`, `posts` and `site_settings`, so media never
// imports the layouts, pages or site modules: the tables are the contract between them.
import { schema } from '@hoopers-club/db';
import { count, eq, inArray } from 'drizzle-orm';

import type { Executor } from '../access/queries.server';
import { roleRank } from '../access/rules';
import type { Role } from '../access/types';

const { layoutBlockImages, layoutBlocks, pages, posts, siteSettings } = schema;

export type ImageUsage = {
  /** How many blocks use the image. */
  blocks: number;
  /** The role of the least restricted block that uses it: the image may not be above it. */
  lowestMinRole: Role;
  /** How many of those blocks are public. */
  publicBlocks: number;
};

/**
 * How the blocks use each of the images, in one query. An image that no block uses is not in
 * the map.
 */
export async function imageUsage(
  db: Executor,
  imageIds: readonly string[],
): Promise<Map<string, ImageUsage>> {
  const usage = new Map<string, ImageUsage>();
  if (imageIds.length === 0) return usage;

  const rows = await db
    .select({
      imageId: layoutBlockImages.imageId,
      minRole: layoutBlocks.minRole,
      blocks: count(),
    })
    .from(layoutBlockImages)
    .innerJoin(layoutBlocks, eq(layoutBlocks.id, layoutBlockImages.blockId))
    .where(inArray(layoutBlockImages.imageId, [...imageIds]))
    .groupBy(layoutBlockImages.imageId, layoutBlocks.minRole);

  for (const row of rows) {
    const found = usage.get(row.imageId);
    const publicBlocks = row.minRole === 'public' ? row.blocks : 0;
    if (!found) {
      usage.set(row.imageId, { blocks: row.blocks, lowestMinRole: row.minRole, publicBlocks });
    } else {
      found.blocks += row.blocks;
      found.publicBlocks += publicBlocks;
      if (roleRank(row.minRole) < roleRank(found.lowestMinRole)) found.lowestMinRole = row.minRole;
    }
  }
  return usage;
}

/**
 * How many pages use each of the images as their SEO image, in one query. An image that no page
 * uses is not in the map. A SEO image must be public, so it may not be restricted or deleted
 * while a page uses it.
 */
export async function seoImageUsage(
  db: Executor,
  imageIds: readonly string[],
): Promise<Map<string, number>> {
  const usage = new Map<string, number>();
  if (imageIds.length === 0) return usage;

  const rows = await db
    .select({ imageId: pages.seoImageId, pages: count() })
    .from(pages)
    .where(inArray(pages.seoImageId, [...imageIds]))
    .groupBy(pages.seoImageId);
  for (const row of rows) usage.set(row.imageId!, row.pages);
  return usage;
}

/** How many posts use each of the images as their SEO image: like pages, they must stay public. */
export async function postSeoImageUsage(
  db: Executor,
  imageIds: readonly string[],
): Promise<Map<string, number>> {
  const usage = new Map<string, number>();
  if (imageIds.length === 0) return usage;

  const rows = await db
    .select({ imageId: posts.seoImageId, posts: count() })
    .from(posts)
    .where(inArray(posts.seoImageId, [...imageIds]))
    .groupBy(posts.seoImageId);
  for (const row of rows) usage.set(row.imageId!, row.posts);
  return usage;
}

/** How the header of the site uses an image: as its banner, as its logo, or as both. */
export type SiteImageUsage = { banner: boolean; logo: boolean };

/**
 * Which of the images the header of the site uses, in one query. An image that the header does
 * not use is not in the map. The header is shown to everyone, so its images must be public and
 * may not be deleted while it uses them.
 */
export async function siteImageUsage(
  db: Executor,
  imageIds: readonly string[],
): Promise<Map<string, SiteImageUsage>> {
  const usage = new Map<string, SiteImageUsage>();
  if (imageIds.length === 0) return usage;

  const [row] = await db
    .select({ banner: siteSettings.headerImageId, logo: siteSettings.headerLogoId })
    .from(siteSettings);
  if (!row) return usage;

  for (const id of imageIds) {
    const banner = row.banner === id;
    const logo = row.logo === id;
    if (banner || logo) usage.set(id, { banner, logo });
  }
  return usage;
}
