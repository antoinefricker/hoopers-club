// A new, empty play document. Nothing moves in it yet: one branch, no player. The editor fills
// it in, and a play with nothing in it has no issue, so it can be saved at once.
import type { BranchId, CourtExtent, Play, PlayId } from './engine';

/** The name of the branch every play starts with. */
export const ROOT_BRANCH_NAME = 'Principal';

/**
 * How long a play is, in seconds, when nobody has set a length.
 *
 * A floor, not a cap. Without it the timeline of a system nobody has animated yet has no width
 * at all, and there is nowhere to drop the first keyframe or add the first step.
 */
export const DEFAULT_PLAY_DURATION = 8;

/**
 * The play with the default length when it has none to speak of: no length of its own and
 * nothing placed after the first instant, which is how a system created before the default
 * existed reads, and gives a timeline of zero seconds with nowhere to add a step.
 *
 * A play that has a length, or that is animated past t=0 (its length is then where it ends), is
 * returned as it is.
 */
export function withDurationFloor(play: Play): Play {
  if (play.duration !== undefined && play.duration > 0) return play;
  const times = play.branches.flatMap((branch) => [
    ...Object.values(branch.tracks).flatMap((track) => (track ?? []).map((keyframe) => keyframe.t)),
    ...branch.steps.map((step) => step.t),
    ...branch.screens.map((screen) => screen.t + screen.duration),
  ]);
  return times.some((t) => t > 0) ? play : { ...play, duration: DEFAULT_PLAY_DURATION };
}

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
    duration: DEFAULT_PLAY_DURATION,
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
