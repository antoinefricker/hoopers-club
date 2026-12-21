// @vitest-environment node
import type { Actor } from '@hoopers-club/core/access/types';
import { listPublishedPlaysForViewer } from '@hoopers-club/core/plays/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { loader } from '../../app/routes/admin.systemes.choix';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/plays/queries.server', () => ({
  listPublishedPlaysForViewer: vi.fn(),
}));

const editor: Actor = { userId: 'e1', assignments: [{ role: 'editor', scopeId: null }] };
const request = new Request('http://localhost:5173/admin/systemes/choix');

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: editor } as never);
});

describe('play picker loader', () => {
  it('requires an editor and lists the published plays that person may see', async () => {
    vi.mocked(listPublishedPlaysForViewer).mockResolvedValue([{ id: 'p1', title: 'Horns' }]);

    const result = await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(listPublishedPlaysForViewer).toHaveBeenCalledWith({ marker: 'db' }, editor);
    expect(result).toEqual({ plays: [{ id: 'p1', title: 'Horns' }] });
  });

  it('lists nothing for someone who is refused', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(loader({ request } as never)).rejects.toBe(refusal);
    expect(listPublishedPlaysForViewer).not.toHaveBeenCalled();
  });
});
