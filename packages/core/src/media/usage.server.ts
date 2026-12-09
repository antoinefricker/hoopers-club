// What the layouts do with the images of the library, read for the media module.
//
// It only reads `layout_block_images` and `layout_blocks`, so media never imports the layouts
// module: the tables are the contract between the two.
import { schema } from '@hoopers-club/db';
import { count, eq, inArray } from 'drizzle-orm';

import type { Executor } from '../access/queries.server';
import { roleRank } from '../access/rules';
import type { Role } from '../access/types';

const { layoutBlockImages, layoutBlocks } = schema;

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
