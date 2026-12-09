import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ImagePicker } from './image-picker';

const library = [
  {
    id: 'img-public',
    filename: 'a.png',
    altText: 'Image publique',
    minRole: 'public',
    src: '/m/a/320',
  },
  {
    id: 'img-viewer',
    filename: 'b.png',
    altText: 'Image des lecteurs',
    minRole: 'viewer',
    src: '/m/b/320',
  },
];

function renderPicker(props: Partial<Parameters<typeof ImagePicker>[0]> = {}) {
  const onPick = vi.fn();
  const Stub = createRoutesStub([
    {
      path: '/page',
      Component: () => (
        <ImagePicker blockMinRole="viewer" takenIds={[]} room={1} onPick={onPick} {...props} />
      ),
    },
    {
      path: '/admin/medias',
      loader: () => ({ images: library, total: library.length, page: 1, pageSize: 24 }),
    },
  ]);
  render(<Stub initialEntries={['/page']} />);
  return { onPick };
}

describe('ImagePicker', () => {
  it('lets a block for viewers take a viewer image', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole('button', { name: 'Ajouter des images' }));

    expect(await screen.findByRole('button', { name: /Image des lecteurs/ })).toBeEnabled();
  });

  it('offers only public images when the image is for everyone, whatever the block role', async () => {
    const user = userEvent.setup();
    const { onPick } = renderPicker({ publicOnly: true, label: 'Choisir une image' });

    await user.click(screen.getByRole('button', { name: 'Choisir une image' }));
    const dialog = await screen.findByRole('dialog');

    expect(
      within(dialog).getByText(
        'Seules les images visibles par tout le monde peuvent être choisies.',
      ),
    ).toBeInTheDocument();
    expect(
      await within(dialog).findByRole('button', { name: /Image des lecteurs/ }),
    ).toBeDisabled();
    expect(
      within(dialog).getByText('Cette image n’est pas visible par tout le monde.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Image publique/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter la sélection (1)' }));

    expect(onPick).toHaveBeenCalledWith([
      { id: 'img-public', altText: 'Image publique', src: '/m/a/320' },
    ]);
  });
});
