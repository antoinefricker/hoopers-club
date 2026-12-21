import { z } from 'zod';

import type { Play } from '../../plays/engine/index';
import { getPlayForViewer } from '../../plays/queries.server';
import type { BlockDefinition } from '../registry';

const dataSchema = z.strictObject({
  /** The play shown. Null while the editor has not picked one: such a block is not rendered. */
  playId: z.uuid({ error: 'Système de jeu invalide.' }).nullable(),
});

export type PlayData = z.infer<typeof dataSchema>;

/** A play as a viewer receives it in a block. */
export type ViewPlayBlock = { id: string; title: string; document: Play };

/**
 * One published play, shown with its player. The block stores only the id: a viewer always
 * receives the play as it is saved now, and only when it is published and they may see it.
 * A viewer receives `{ play: ViewPlayBlock | null }`; `null` when no play is picked, or when it
 * was deleted, is not published or is out of their reach.
 */
export const playBlock: BlockDefinition<PlayData> = {
  type: 'play',
  label: 'Système de jeu',
  dataSchema,
  initialData: () => ({ playId: null }),
  imageIds: () => [],
  async resolve(data, { db, viewer }) {
    if (data.playId === null) return { play: null };
    const found = await getPlayForViewer(db, viewer, data.playId);
    if (found === null) return { play: null };
    return { play: { id: found.id, title: found.title, document: found.play } };
  },
};
