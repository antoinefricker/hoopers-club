import type { BlockDefinition } from '../registry';
import { galleryBlock } from './gallery';
import { markdownBlock } from './markdown';
import { playBlock } from './play';
import { separatorBlock } from './separator';

export { galleryBlock, type GalleryData } from './gallery';
export { markdownBlock, type MarkdownData } from './markdown';
export { playBlock, type PlayData, type ViewPlayBlock } from './play';
export { separatorBlock, type SeparatorData } from './separator';

/** The blocks every app has, in display order. */
export const builtInBlocks: readonly BlockDefinition[] = [
  markdownBlock,
  separatorBlock,
  galleryBlock,
  playBlock,
];
