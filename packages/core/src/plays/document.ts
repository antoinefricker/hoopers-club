// A new, empty play document. Nothing moves in it yet: one branch, no player. The editor fills
// it in, and a play with nothing in it has no issue, so it can be saved at once.
import type { BranchId, CourtExtent, Play, PlayId } from './engine';

/** The name of the branch every play starts with. */
export const ROOT_BRANCH_NAME = 'Principal';

/**
 * An empty play. The id and the name are only placeholders: the server gives the document the id
 * and the title of the row when it stores it.
 */
export function emptyPlayDocument(court: Play['court'], extent: CourtExtent = 'full'): Play {
  const rootBranchId = crypto.randomUUID() as BranchId;
  return {
    id: crypto.randomUUID() as PlayId,
    name: '',
    court,
    extent,
    players: [],
    balls: [{ id: 'ball', number: 1 }],
    branches: [
      {
        id: rootBranchId,
        parentId: null,
        forkStepId: null,
        name: ROOT_BRANCH_NAME,
        tracks: { ball: [] },
        steps: [],
        screens: [],
      },
    ],
    rootBranchId,
  };
}
