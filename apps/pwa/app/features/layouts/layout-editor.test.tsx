import type { Actor } from '@hoopers-club/core/access/types';
import { MAX_BLOCKS } from '@hoopers-club/core/layouts/constants';
import type { EditableLayout, LockedBlock, StoredBlock } from '@hoopers-club/core/layouts/types';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { stubBlockRects } from '../../../test/block-rects';
import { LayoutEditor } from './layout-editor';

const editor: Actor = { userId: 'u1', assignments: [{ role: 'editor', scopeId: null }] };
const subject = { scopeId: null };

const text = (
  id: string,
  markdown = `Texte ${id}`,
  minRole: StoredBlock['minRole'] = 'public',
): StoredBlock => ({
  id,
  type: 'markdown',
  minRole,
  data: { markdown },
});
const gallery = (
  id: string,
  imageIds: string[] = [],
  minRole: StoredBlock['minRole'] = 'viewer',
): StoredBlock => ({
  id,
  type: 'gallery',
  minRole,
  data: { imageIds },
});
const locked = (id: string): LockedBlock => ({
  id,
  type: 'markdown',
  minRole: 'manager',
  locked: true,
});

const layoutOf = (
  blocks: EditableLayout['blocks'],
  overrides: Partial<EditableLayout> = {},
): EditableLayout => ({
  id: 'layout-1',
  contentType: 'page',
  version: 3,
  blocks,
  allowedTypes: ['markdown', 'separator', 'gallery'],
  ...overrides,
});

const library = [
  {
    id: 'img-ok',
    filename: 'ok.png',
    altText: 'Une image visible',
    minRole: 'viewer',
    src: '/m/ok/320',
  },
  {
    id: 'img-high',
    filename: 'high.png',
    altText: 'Une image réservée',
    minRole: 'editor',
    src: '/m/high/320',
  },
];

type Props = {
  layout: EditableLayout;
  actor?: Actor;
  onDirtyChange?: (dirty: boolean) => void;
};

function Harness(props: Props & { reloaded?: EditableLayout }) {
  // A host that loads the layout again after a save shows the new one.
  const [layout, setLayout] = useState(props.layout);
  return (
    <>
      <LayoutEditor
        layout={layout}
        actor={props.actor ?? editor}
        subject={subject}
        {...(props.onDirtyChange ? { onDirtyChange: props.onDirtyChange } : {})}
      />
      {props.reloaded && (
        <button type="button" onClick={() => setLayout(props.reloaded!)}>
          Recharger
        </button>
      )}
    </>
  );
}

function renderEditor(props: Props & { reloaded?: EditableLayout }) {
  const Stub = createRoutesStub([
    {
      path: '/page',
      Component: () => <Harness {...props} />,
    },
    {
      path: '/admin/medias',
      loader: () => ({ images: library, total: library.length, page: 1, pageSize: 24 }),
    },
  ]);
  return render(<Stub initialEntries={['/page']} />);
}

/** The value the host form would submit. */
const submitted = (container: HTMLElement) =>
  JSON.parse(container.querySelector<HTMLInputElement>('input[name="layout"]')!.value);

const cards = () =>
  screen
    .getAllByRole('listitem')
    .filter((item) => item.getAttribute('aria-label')?.startsWith('Bloc '));

stubBlockRects();

describe('LayoutEditor', () => {
  it('shows a card for each block, in order', async () => {
    renderEditor({ layout: layoutOf([text('a'), text('b')]) });

    expect(cards().map((card) => card.getAttribute('aria-label'))).toEqual([
      'Bloc 1 : Texte',
      'Bloc 2 : Texte',
    ]);
  });

  it('offers only the block types that are allowed, and adds the one chosen', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({
      layout: layoutOf([], { allowedTypes: ['markdown', 'separator'] }),
    });

    await user.click(screen.getByRole('button', { name: 'Ajouter un bloc' }));

    expect(screen.queryByRole('button', { name: "Galerie d'images" })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Séparateur' }));

    expect(submitted(container).blocks).toEqual([
      expect.objectContaining({ type: 'separator', minRole: 'public', data: {} }),
    ]);
    expect(screen.getByRole('listitem', { name: 'Bloc 1 : Séparateur' })).toBeInTheDocument();
  });

  it('lists the block types in a popover that closes once one is chosen', async () => {
    const user = userEvent.setup();
    renderEditor({ layout: layoutOf([]) });

    expect(screen.queryByRole('button', { name: 'Texte' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter un bloc' }));
    const choice = screen.getByRole('button', { name: 'Texte' });
    expect(choice.closest('ul')).toContainElement(
      screen.getByRole('button', { name: 'Séparateur' }),
    );

    await user.click(choice);
    expect(screen.queryByRole('button', { name: 'Séparateur' })).not.toBeInTheDocument();
  });

  it('starts a new text block empty', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([]) });

    await user.click(screen.getByRole('button', { name: 'Ajouter un bloc' }));
    await user.click(screen.getByRole('button', { name: 'Texte' }));

    expect(submitted(container).blocks[0]).toMatchObject({
      type: 'markdown',
      data: { markdown: '' },
    });
  });

  it('opens a new block in its editor, and every block in preview again after a reload', async () => {
    const user = userEvent.setup();
    renderEditor({
      layout: layoutOf([text('a')]),
      reloaded: layoutOf([text('a')], { version: 4 }),
    });

    await user.click(screen.getByRole('button', { name: 'Ajouter un bloc à la fin' }));
    await user.click(screen.getByRole('button', { name: 'Texte' }));
    expect(within(cards()[1]!).getByRole('textbox', { name: 'Texte' })).toBeInTheDocument();
    expect(within(cards()[0]!).queryByRole('textbox', { name: 'Texte' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Recharger' }));
    expect(screen.queryByRole('textbox', { name: 'Texte' })).not.toBeInTheDocument();
  });

  it('cannot add a block above the limit', () => {
    const blocks = Array.from({ length: MAX_BLOCKS }, (_, index) => text(`b${index}`));
    renderEditor({ layout: layoutOf(blocks) });

    for (const button of screen.getAllByRole('button', { name: /^Ajouter un bloc/ })) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByText(/pas contenir plus de 50 blocs/)).toBeInTheDocument();
  });

  it('offers an add button at the start, between each pair of blocks and at the end', () => {
    renderEditor({ layout: layoutOf([text('a'), text('b'), text('c')]) });

    expect(
      screen.getAllByRole('button', { name: /^Ajouter un bloc/ }).map((b) => b.ariaLabel),
    ).toEqual([
      'Ajouter un bloc au début',
      'Ajouter un bloc entre le bloc 1 et le bloc 2',
      'Ajouter un bloc entre le bloc 2 et le bloc 3',
      'Ajouter un bloc à la fin',
    ]);
  });

  it('keeps one always-visible add button when the layout is empty', () => {
    renderEditor({ layout: layoutOf([]) });

    const buttons = screen.getAllByRole('button', { name: /^Ajouter un bloc/ });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).not.toHaveClass('opacity-0');
  });

  it.each([
    ['Ajouter un bloc au début', ['n', 'a', 'b', 'c']],
    ['Ajouter un bloc entre le bloc 1 et le bloc 2', ['a', 'n', 'b', 'c']],
    ['Ajouter un bloc entre le bloc 2 et le bloc 3', ['a', 'b', 'n', 'c']],
    ['Ajouter un bloc à la fin', ['a', 'b', 'c', 'n']],
  ])('inserts the block where the button « %s » is', async (label, order) => {
    const user = userEvent.setup();
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(
      'n' as `${string}-${string}-${string}-${string}-${string}`,
    );
    const { container } = renderEditor({ layout: layoutOf([text('a'), text('b'), text('c')]) });

    await user.click(screen.getByRole('button', { name: label }));
    await user.click(screen.getByRole('button', { name: 'Séparateur' }));

    expect(submitted(container).blocks.map((block: { id: string }) => block.id)).toEqual(order);
    vi.restoreAllMocks();
  });

  it('hides the buttons between blocks until the strip is hovered or focused', () => {
    renderEditor({ layout: layoutOf([text('a'), text('b')]) });

    const button = screen.getByRole('button', {
      name: 'Ajouter un bloc entre le bloc 1 et le bloc 2',
    });
    expect(button).toHaveClass(
      'opacity-0',
      'group-hover:opacity-100',
      'group-focus-within:opacity-100',
    );
  });

  it('always shows the button at the end of the layout', () => {
    renderEditor({ layout: layoutOf([text('a'), text('b')]) });

    expect(screen.getByRole('button', { name: 'Ajouter un bloc à la fin' })).not.toHaveClass(
      'opacity-0',
    );
  });

  it('reorders with the keyboard, from the handle of a block', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a'), text('b'), text('c')]) });

    await user.click(within(cards()[2]!).getByRole('button', { name: /Déplacer le bloc/ }));
    // The click took the block: the arrow moves it, the space bar drops it.
    await user.keyboard('{ArrowUp}');
    await user.keyboard(' ');

    expect(submitted(container).blocks.map((block: { id: string }) => block.id)).toEqual([
      'a',
      'c',
      'b',
    ]);
  });

  it('focuses the handle of a block on a click, and starts a keyboard drag', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a'), text('b'), text('c')]) });
    const handle = within(cards()[0]!).getByRole('button', { name: /Déplacer le bloc/ });

    await user.click(handle);

    expect(handle).toHaveFocus();
    expect(handle).toHaveClass('focus:ring-3');
    // While it is taken, the block has no transition: it must follow a scroll of the page.
    await waitFor(() => expect(cards()[0]!.style.transition).toBe(''));
    await user.keyboard('{ArrowDown}');
    // The block that shifts does not animate either.
    await waitFor(() => expect(cards()[1]!.style.transition).toBe(''));
    await user.keyboard(' ');
    await waitFor(() =>
      expect(submitted(container).blocks.map((block: { id: string }) => block.id)).toEqual([
        'b',
        'a',
        'c',
      ]),
    );
  });

  it('drops a block taken with the keyboard where it is when the page is scrolled', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a'), text('b'), text('c')]) });
    const handle = within(cards()[0]!).getByRole('button', { name: /Déplacer le bloc/ });

    await user.click(handle);
    await waitFor(() => expect(handle).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.wheel(window);

    await waitFor(() => expect(handle).not.toHaveAttribute('aria-pressed', 'true'));
    expect(submitted(container).blocks.map((block: { id: string }) => block.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('has no buttons to move a block up or down', () => {
    renderEditor({ layout: layoutOf([text('a'), text('b')]) });

    expect(screen.queryByRole('button', { name: /Monter le bloc/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descendre le bloc/ })).not.toBeInTheDocument();
  });

  it('removes a block', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a'), text('b')]) });

    await user.click(within(cards()[0]!).getByRole('button', { name: 'Supprimer le bloc' }));

    expect(submitted(container).blocks.map((block: { id: string }) => block.id)).toEqual(['b']);
  });

  it('shows the audience of a block as an icon button, with no text', () => {
    renderEditor({ layout: layoutOf([text('a')]) });

    const trigger = within(cards()[0]!).getByRole('button', { name: 'Visible par : Public' });
    // Nothing is written on the button: the icon says it, the name is for screen readers.
    expect(trigger).toHaveTextContent('');
    expect(trigger.querySelector('svg')).toBeInTheDocument();
  });

  it('offers a minimum role up to the role of the person, and no higher', async () => {
    const user = userEvent.setup();
    renderEditor({ layout: layoutOf([text('a')]) });

    await user.click(within(cards()[0]!).getByRole('button', { name: /^Visible par/ }));

    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Public', 'Lecteur', 'Membre', 'Éditeur']);
  });

  it('changes the minimum role of a block', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a')]) });

    await user.click(within(cards()[0]!).getByRole('button', { name: /^Visible par/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Membre' }));

    expect(submitted(container).blocks[0]).toMatchObject({ id: 'a', minRole: 'member' });
    expect(
      within(cards()[0]!).getByRole('button', { name: 'Visible par : Membre' }),
    ).toBeInTheDocument();
  });

  it('edits the text of a block', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a', 'Avant')]) });

    await user.click(within(cards()[0]!).getByRole('button', { name: 'Modifier le bloc' }));
    const field = within(cards()[0]!).getByRole('textbox', { name: 'Texte' });
    await user.clear(field);
    await user.type(field, 'Après');

    expect(submitted(container).blocks[0].data).toEqual({ markdown: 'Après' });
  });

  it('opens every block in preview, with the public rendering and no editor', () => {
    renderEditor({ layout: layoutOf([text('a', '# Titre'), text('b')]) });

    expect(screen.getAllByRole('button', { name: 'Modifier le bloc' })).toHaveLength(2);
    expect(screen.queryByRole('textbox', { name: 'Texte' })).not.toBeInTheDocument();
    expect(within(cards()[0]!).getByRole('heading', { name: 'Titre' })).toBeInTheDocument();
  });

  it('switches one block at a time between its editor and its preview', async () => {
    const user = userEvent.setup();
    renderEditor({ layout: layoutOf([text('a'), text('b')]) });

    await user.click(within(cards()[1]!).getByRole('button', { name: 'Modifier le bloc' }));
    expect(within(cards()[1]!).getByRole('textbox', { name: 'Texte' })).toBeInTheDocument();
    expect(within(cards()[0]!).queryByRole('textbox', { name: 'Texte' })).not.toBeInTheDocument();

    await user.click(within(cards()[1]!).getByRole('button', { name: 'Aperçu du bloc' }));
    expect(screen.queryByRole('textbox', { name: 'Texte' })).not.toBeInTheDocument();
  });

  it('shows in preview what was typed, and posts the same data in both modes', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a', 'Avant')]) });

    await user.click(within(cards()[0]!).getByRole('button', { name: 'Modifier le bloc' }));
    const field = within(cards()[0]!).getByRole('textbox', { name: 'Texte' });
    await user.clear(field);
    await user.type(field, '**Après**');
    const inEdit = submitted(container);

    await user.click(within(cards()[0]!).getByRole('button', { name: 'Aperçu du bloc' }));
    expect(within(cards()[0]!).getByText('Après')).toBeInTheDocument();
    expect(submitted(container)).toEqual(inEdit);
    expect(inEdit.blocks[0].data).toEqual({ markdown: '**Après**' });
  });

  it('says so when a block has nothing to show in preview', () => {
    renderEditor({ layout: layoutOf([text('a', '')]) });

    expect(within(cards()[0]!).getByText(/Bloc vide/)).toBeInTheDocument();
  });

  it('does not mark the form as changed when only the mode changes', async () => {
    const user = userEvent.setup();
    const onDirtyChange = vi.fn();
    renderEditor({ layout: layoutOf([text('a')]), onDirtyChange });

    await user.click(within(cards()[0]!).getByRole('button', { name: 'Modifier le bloc' }));

    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it('keeps a locked block as an id only, with no way to edit or remove it', async () => {
    const { container } = renderEditor({ layout: layoutOf([text('a'), locked('l')]) });

    const card = screen.getByRole('listitem', { name: /Bloc 2/ });
    expect(within(card).getByText('Bloc réservé')).toBeInTheDocument();
    expect(
      within(card).getByText(
        'Ce bloc est réservé à un rôle supérieur au vôtre : vous pouvez le déplacer, pas le modifier.',
      ),
    ).toBeInTheDocument();
    expect(
      within(card).queryByRole('button', { name: 'Supprimer le bloc' }),
    ).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /^Visible par/ })).not.toBeInTheDocument();
    expect(within(card).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Déplacer le bloc/ })).toBeEnabled();
    expect(submitted(container).blocks[1]).toEqual({ id: 'l', locked: true });
  });

  it('lets a locked block be moved', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([text('a'), locked('l')]) });

    await user.click(within(cards()[0]!).getByRole('button', { name: /Déplacer le bloc/ }));
    // The click took the block: the arrow moves it, the space bar drops it.
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');

    expect(submitted(container).blocks.map((block: { id: string }) => block.id)).toEqual([
      'l',
      'a',
    ]);
  });

  it('sends the version that was loaded', () => {
    const { container } = renderEditor({ layout: layoutOf([text('a')], { version: 7 }) });

    expect(submitted(container).expectedVersion).toBe(7);
  });

  it('tells the host about the first change, and again after a reload of the layout', async () => {
    const user = userEvent.setup();
    const onDirtyChange = vi.fn();
    const props = {
      layout: layoutOf([text('a'), text('b')]),
      reloaded: layoutOf([text('b'), text('a')], { version: 4 }),
      onDirtyChange,
    };
    const view = renderEditor(props);
    expect(onDirtyChange).not.toHaveBeenCalled();

    await user.click(within(cards()[1]!).getByRole('button', { name: /Déplacer le bloc/ }));
    // The click took the block: the arrow moves it, the space bar drops it.
    await user.keyboard('{ArrowUp}');
    await user.keyboard(' ');

    expect(onDirtyChange.mock.calls).toEqual([[true]]);

    await user.click(screen.getByRole('button', { name: 'Recharger' }));

    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
    expect(submitted(view.container).expectedVersion).toBe(4);
  });
});

describe('the gallery editor and the image picker', () => {
  it('shows the images of the gallery and removes one', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([gallery('g', ['img-ok', 'img-x'])]) });
    await user.click(screen.getByRole('button', { name: 'Modifier le bloc' }));

    expect(screen.getByText('2 / 24 images')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "Retirer l'image 1" }));

    expect(submitted(container).blocks[0].data).toEqual({ imageIds: ['img-x'] });
  });

  it('reorders the images of the gallery', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([gallery('g', ['a', 'b'])]) });
    await user.click(screen.getByRole('button', { name: 'Modifier le bloc' }));

    await user.click(screen.getByRole('button', { name: "Monter l'image 2" }));

    expect(submitted(container).blocks[0].data).toEqual({ imageIds: ['b', 'a'] });
  });

  it('disables an image that is more restricted than the block, and adds one that fits', async () => {
    const user = userEvent.setup();
    const { container } = renderEditor({ layout: layoutOf([gallery('g', [], 'viewer')]) });
    await user.click(screen.getByRole('button', { name: 'Modifier le bloc' }));

    await user.click(screen.getByRole('button', { name: 'Ajouter des images' }));

    const fits = await screen.findByRole('button', { name: /Une image visible/ });
    const tooHigh = screen.getByRole('button', { name: /Une image réservée/ });
    expect(tooHigh).toBeDisabled();
    expect(screen.getByText('Visible par un rôle supérieur à celui du bloc.')).toBeInTheDocument();
    expect(fits).toBeEnabled();

    await user.click(fits);
    await user.click(screen.getByRole('button', { name: /Ajouter la sélection/ }));

    expect(submitted(container).blocks[0].data).toEqual({ imageIds: ['img-ok'] });
  });

  it('shows an image that the gallery already holds as taken', async () => {
    const user = userEvent.setup();
    renderEditor({ layout: layoutOf([gallery('g', ['img-ok'], 'viewer')]) });
    await user.click(screen.getByRole('button', { name: 'Modifier le bloc' }));

    await user.click(screen.getByRole('button', { name: 'Ajouter des images' }));

    expect(await screen.findByRole('button', { name: /Une image visible/ })).toBeDisabled();
    expect(screen.getByText('Déjà dans la galerie.')).toBeInTheDocument();
  });
});
