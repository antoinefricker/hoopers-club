import { describe, expect, it } from 'vitest';

import { deriveExcerpt, markdownToPlainText, postSummary, truncateAtWord } from './excerpt';
import type { ExcerptBlock } from './types';

const markdown = (text: string, position = 0, minRole: ExcerptBlock['minRole'] = 'public') =>
  ({ type: 'markdown', position, minRole, data: { markdown: text } }) satisfies ExcerptBlock;

describe('markdownToPlainText', () => {
  it('removes headings, emphasis and inline code but keeps their text', () => {
    expect(markdownToPlainText('# Titre\n\nUn **gras**, un *italique* et du `code`.')).toBe(
      'Titre Un gras, un italique et du code.',
    );
  });

  it('keeps the text of a link and drops an image', () => {
    expect(markdownToPlainText('Voir [le club](https://example.com) ![logo](a.png) ici')).toBe(
      'Voir le club ici',
    );
  });

  it('removes list markers, quotes and rules', () => {
    expect(markdownToPlainText('- un\n- deux\n\n1. trois\n\n> cité\n\n---\n\nfin')).toBe(
      'un deux trois cité fin',
    );
  });

  it('drops code fences and raw html', () => {
    expect(markdownToPlainText('avant\n```js\nconst a = 1;\n```\naprès <b>gras</b>')).toBe(
      'avant après gras',
    );
  });

  it('collapses whitespace and handles an unterminated fence', () => {
    expect(markdownToPlainText('  a \n\n  b  ')).toBe('a b');
    expect(markdownToPlainText('début\n```\nsans fin')).toBe('début');
  });

  it('gives an empty text for an empty source', () => {
    expect(markdownToPlainText('')).toBe('');
    expect(markdownToPlainText('![seule](image.png)')).toBe('');
  });
});

describe('truncateAtWord', () => {
  it('leaves a short text alone', () => {
    expect(truncateAtWord('Court texte', 50)).toBe('Court texte');
  });

  it('cuts at a word and adds an ellipsis', () => {
    expect(truncateAtWord('un deux trois quatre cinq', 14)).toBe('un deux trois…');
  });

  it('cuts a text without spaces where it is', () => {
    expect(truncateAtWord('a'.repeat(50), 10)).toBe(`${'a'.repeat(10)}…`);
  });

  it('does not leave punctuation before the ellipsis', () => {
    expect(truncateAtWord('un deux, trois quatre', 9)).toBe('un deux…');
  });
});

describe('deriveExcerpt', () => {
  it('takes the first public markdown block, in position order', () => {
    const blocks = [markdown('Second', 1), markdown('Premier', 0)];
    expect(deriveExcerpt(blocks)).toBe('Premier');
  });

  it('skips a block above public and takes the next public one', () => {
    const blocks = [markdown('Réservé aux membres', 0, 'member'), markdown('Texte public', 1)];
    expect(deriveExcerpt(blocks)).toBe('Texte public');
  });

  it('never uses a restricted block, even when it is the only one', () => {
    expect(deriveExcerpt([markdown('Secret', 0, 'viewer')])).toBeNull();
  });

  it('skips an empty block and blocks of other types', () => {
    const blocks: ExcerptBlock[] = [
      { type: 'gallery', position: 0, minRole: 'public', data: {} },
      markdown('   ', 1),
      markdown('![image](a.png)', 2),
      markdown('Le texte', 3),
    ];
    expect(deriveExcerpt(blocks)).toBe('Le texte');
  });

  it('gives null when there is no layout text', () => {
    expect(deriveExcerpt([])).toBeNull();
    expect(
      deriveExcerpt([{ type: 'markdown', position: 0, minRole: 'public', data: null }]),
    ).toBeNull();
    expect(
      deriveExcerpt([{ type: 'markdown', position: 0, minRole: 'public', data: { markdown: 3 } }]),
    ).toBeNull();
  });

  it('cuts a long paragraph at 160 characters by default', () => {
    const excerpt = deriveExcerpt([markdown('mot '.repeat(100))]);
    expect(excerpt?.endsWith('…')).toBe(true);
    expect(excerpt?.length).toBeLessThanOrEqual(161);
  });

  it('cuts a text without spaces', () => {
    expect(deriveExcerpt([markdown('x'.repeat(500))])).toBe(`${'x'.repeat(160)}…`);
  });

  it('does not change the input order', () => {
    const blocks = [markdown('b', 1), markdown('a', 0)];
    deriveExcerpt(blocks);
    expect(blocks.map((block) => block.position)).toEqual([1, 0]);
  });
});

describe('postSummary', () => {
  it('prefers the stored excerpt over the derived one', () => {
    expect(postSummary('Mon extrait', [markdown('Texte du layout')])).toBe('Mon extrait');
  });

  it('falls back to the derived preview when the excerpt is empty or blank', () => {
    expect(postSummary(null, [markdown('Texte du layout')])).toBe('Texte du layout');
    expect(postSummary('  ', [markdown('Texte du layout')])).toBe('Texte du layout');
  });

  it('gives null when there is neither', () => {
    expect(postSummary(null, [])).toBeNull();
  });
});
