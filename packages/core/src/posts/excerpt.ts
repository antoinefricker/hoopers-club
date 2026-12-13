// The summary of a post in the feed and the RSS feed: the excerpt written by the editor, or a
// preview derived from the layout. Pure, so the post form can show the same preview as a
// placeholder while the layout is being edited.
import type { ExcerptBlock } from './types';

export const MAX_EXCERPT_LENGTH = 300;
export const DERIVED_EXCERPT_LENGTH = 160;

/** The text of a markdown source: no markup, one line. */
export function markdownToPlainText(markdown: string): string {
  return (
    markdown
      // Code fences and their content, then raw HTML.
      .replace(/```[\s\S]*?(```|$)/g, ' ')
      .replace(/~~~[\s\S]*?(~~~|$)/g, ' ')
      .replace(/<[^>]*>/g, ' ')
      // Images go, links keep their text.
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // Rules and the markers at the start of a line.
      .replace(/^\s{0,3}([-*_])(\s*\1){2,}\s*$/gm, ' ')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/^\s{0,3}>+\s?/gm, '')
      .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
      // Emphasis and inline code keep their text.
      .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
      .replace(/(\*|_)(\S(?:.*?\S)?)\1/g, '$2')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Cuts a text at a word, with an ellipsis; a text without spaces is cut where it is. */
export function truncateAtWord(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s.,;:!?\-–—]+$/, '')}…`;
}

/**
 * The preview of a layout: the first `maxLength` characters of the first markdown block that is
 * `public` and has some text, without the markdown and cut at a word. A block above `public` is
 * never used, so the preview is the same for everyone and cannot leak restricted text. Null when
 * there is no such block.
 */
export function deriveExcerpt(
  blocks: readonly ExcerptBlock[],
  maxLength: number = DERIVED_EXCERPT_LENGTH,
): string | null {
  const ordered = [...blocks].sort((a, b) => a.position - b.position);
  for (const block of ordered) {
    if (block.type !== 'markdown' || block.minRole !== 'public') continue;
    const markdown = (block.data as { markdown?: unknown } | null)?.markdown;
    if (typeof markdown !== 'string') continue;
    const text = markdownToPlainText(markdown);
    if (text !== '') return truncateAtWord(text, maxLength);
  }
  return null;
}

/** What the feed shows for a post: the excerpt when there is one, else the derived preview. */
export function postSummary(
  excerpt: string | null,
  blocks: readonly ExcerptBlock[],
): string | null {
  return excerpt && excerpt.trim() !== '' ? excerpt : deriveExcerpt(blocks);
}
