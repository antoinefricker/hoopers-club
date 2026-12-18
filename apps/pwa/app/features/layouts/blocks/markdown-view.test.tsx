import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownView } from './markdown-view';

const show = (markdown: string) => render(<MarkdownView data={{ markdown }} />);

describe('MarkdownView', () => {
  it('renders headings, lists and links', () => {
    show('# Titre\n\n- un\n- deux\n\n[Le club](https://example.com/club)');

    expect(screen.getByRole('heading', { level: 1, name: 'Titre' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['un', 'deux']);
    expect(screen.getByRole('link', { name: 'Le club' })).toHaveAttribute(
      'href',
      'https://example.com/club',
    );
  });

  it('renders a table', () => {
    show('| Équipe | Coach |\n| --- | --- |\n| SM1 | Karim |\n| SF1 | Sophie |');

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Équipe',
      'Coach',
    ]);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('cell', { name: 'Sophie' })).toBeInTheDocument();
  });

  it('opens no window and leaks no referrer from a link', () => {
    show('[Le club](https://example.com/club)');

    const link = screen.getByRole('link', { name: 'Le club' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('drops raw HTML: a script and an image with a handler do not appear', () => {
    const { container } = show(
      'avant <script>alert(1)</script> <img src=x onerror="alert(2)"> après',
    );

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('onerror');
    // What was inside the tags stays as plain text: it is shown, never run.
    expect(container.querySelectorAll('[onerror], [onclick]')).toHaveLength(0);
  });

  it('removes the address of a javascript: link', () => {
    show('[Piège](javascript:alert(1))');

    const link = screen.queryByRole('link', { name: 'Piège' });
    expect(link?.getAttribute('href') ?? '').not.toMatch(/javascript/i);
  });

  it('renders no image, so a tracking pixel is never requested', () => {
    const { container } = show('![x](https://example.com/p.png)');

    expect(container.querySelector('img')).toBeNull();
  });

  it('renders nothing for data that is not a text', () => {
    const { container } = render(<MarkdownView data={{ markdown: 3 }} />);

    expect(container).toBeEmptyDOMElement();
  });
});
