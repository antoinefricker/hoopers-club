import type { Actor } from '@hoopers-club/core/access/types';
import { parseSaveLayoutInput } from '@hoopers-club/core/layouts/schemas';
import type { EditableLayout } from '@hoopers-club/core/layouts/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, Form } from 'react-router';
import { describe, expect, it } from 'vitest';

import { stubBlockRects } from '../../../test/block-rects';
import { LayoutEditor } from './layout-editor';

const actor: Actor = { userId: 'u1', assignments: [{ role: 'editor', scopeId: null }] };
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const layout: EditableLayout = {
  id: 'layout-1',
  contentType: 'page',
  version: 5,
  allowedTypes: ['markdown', 'separator', 'gallery'],
  blocks: [
    { id: ID(1), type: 'markdown', minRole: 'public', data: { markdown: 'Bienvenue' } },
    { id: ID(2), type: 'markdown', minRole: 'manager', locked: true },
  ],
};

stubBlockRects();

describe('LayoutEditor inside a form', () => {
  it('submits a value that the action accepts, and keeps the locked block as a locked entry', async () => {
    const user = userEvent.setup();
    let posted: FormDataEntryValue | null = null;
    const Stub = createRoutesStub([
      {
        path: '/page',
        Component: () => (
          <Form method="post">
            <LayoutEditor layout={layout} actor={actor} subject={{ scopeId: null }} />
            <button type="submit">Enregistrer</button>
          </Form>
        ),
        action: async ({ request }) => {
          posted = (await request.formData()).get('layout');
          return null;
        },
      },
    ]);
    render(<Stub initialEntries={['/page']} />);

    await user.click(
      within(screen.getByRole('listitem', { name: /Bloc 1/ })).getByRole('button', {
        name: /Déplacer le bloc/,
      }),
    );
    // The click took the block: the arrow moves it, the space bar drops it.
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted).not.toBeNull();
    const parsed = parseSaveLayoutInput(String(posted));
    expect(parsed.expectedVersion).toBe(5);
    expect(parsed.blocks).toEqual([
      { id: ID(2), locked: true },
      { id: ID(1), type: 'markdown', minRole: 'public', data: { markdown: 'Bienvenue' } },
    ]);
  });
});
