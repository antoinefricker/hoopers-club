import type {
  Ball,
  Branch,
  BranchId,
  CourtExtent,
  Keyframe,
  Play,
  Player,
  PlayerId,
  PlayId,
  Vec2,
} from '@hoopers-club/core/plays/engine/index';
import { ballsOf, extentOf } from '@hoopers-club/core/plays/engine/index';

import type { CourtChoice } from '../bounds';
import { displayedCentre, freeSpot } from '../bounds';
import type { LineupKind } from '../lineups';
import { LINEUPS } from '../lineups';

/**
 * How close a player has to be to the ball's resting place for it to move aside, in metres.
 *
 * A ball drawn under a token is invisible: the coach cannot see that it is loose, let alone
 * decide who picks it up. 0.7 m is the court layer's own player hit radius, so this is the
 * distance at which a token's reach starts covering the ball.
 */
export const BALL_CLEARANCE = 0.7;

/**
 * Where a new ball lies: loose rather than held, because the coach decides who has it, and in
 * the middle of what is on screen, because that is where the eye lands — stepped aside when a
 * token already stands there, which half-court three-on-three does exactly.
 */
export const looseBallSpot = (choice: CourtChoice, taken: readonly Vec2[]): Vec2 =>
  freeSpot(choice, displayedCentre(choice), taken, BALL_CLEARANCE);

/** The one ball of a new play, listed so that the play states its balls rather than implying them. */
const FIRST_BALL: Ball = { id: 'ball', number: 1 };

export interface CreatePlayOptions {
  name: string;
  court: Play['court'];
  extent: CourtExtent;
  lineup: LineupKind;
  /** The floor for the system's length, in seconds. */
  duration: number;
}

/** Every id the new system needs, minted by the caller so this stays a pure function. */
export interface CreatePlayIds {
  playId: PlayId;
  rootBranchId: BranchId;
  offense: PlayerId[];
  defense: PlayerId[];
}

/**
 * The play with a ball on its court. A document that starts empty has no ball keyframe, and the
 * ball is drawn, and can be picked up, only once its track has one: without it there is nothing
 * on the court to drag.
 *
 * Only the root branch is given one: a variant reads the ball from the branch it forks from.
 * Nothing is added when the play no longer lists the first ball (the coach removed it), or the
 * track would name a ball the play does not have.
 */
export function ensureBall(play: Play): Play {
  const root = play.branches.find((branch) => branch.id === play.rootBranchId);
  if (root === undefined || (root.tracks.ball?.length ?? 0) > 0) return play;
  if (!ballsOf(play).some((ball) => ball.id === 'ball')) return play;

  const placed = play.players.flatMap((player) => root.tracks[player.id]?.[0]?.position ?? []);
  const ball: Keyframe = {
    t: 0,
    position: looseBallSpot({ court: play.court, extent: extentOf(play) }, placed),
  };

  return {
    ...play,
    branches: play.branches.map((branch) =>
      branch === root ? { ...branch, tracks: { ...branch.tracks, ball: [ball] } } : branch,
    ),
  };
}

/**
 * Builds a whole system from a name, a court and a starting placement. The « empty » placement
 * has no ball either; the others have one, loose at the centre of what is shown.
 *
 * Everything is written in one pass rather than through `addPlayer` ten times, so the result is
 * a valid play at once: every player carries a keyframe at t=0, which is what makes their token
 * appear, and the root branch is named after the system.
 */
export function createPlay(options: CreatePlayOptions, ids: CreatePlayIds): Play {
  // « Vide » means empty: no player and no ball. Any other placement comes with its ball.
  return buildPlay(options, ids, options.lineup !== 'empty');
}

function buildPlay(options: CreatePlayOptions, ids: CreatePlayIds, withBall: boolean): Play {
  const { name, court, extent, lineup, duration } = options;
  const positions = LINEUPS[lineup];
  const players: Player[] = [];
  const tracks: Record<string, Keyframe[]> = {};

  for (const team of ['offense', 'defense'] as const) {
    ids[team].forEach((id, index) => {
      const position = positions[team][index];
      if (position === undefined) return;
      // Each side is numbered on its own, from 1, the symbol's shape telling the teams apart.
      players.push({ id, team, number: String(index + 1) });
      tracks[id] = [{ t: 0, position }];
    });
  }

  if (withBall) {
    const placed = players.flatMap((player) => tracks[player.id]?.[0]?.position ?? []);
    tracks.ball = [{ t: 0, position: looseBallSpot({ court, extent }, placed) }];
  }

  const root: Branch = {
    id: ids.rootBranchId,
    parentId: null,
    forkStepId: null,
    name,
    tracks,
    steps: [],
    screens: [],
  };

  return {
    id: ids.playId,
    name,
    court,
    extent,
    duration,
    players,
    // `balls: []` states that there is none: an absent list would read as the implicit first ball.
    balls: withBall ? [{ ...FIRST_BALL }] : [],
    rootBranchId: ids.rootBranchId,
    branches: [root],
  };
}

/**
 * Empties the open system without replacing it: the same id, name, court, extent, length and
 * root branch, on a court holding nothing but the ball.
 *
 * Not `createPlay` with the same name, which is what this looks like: `createPlay` mints a new
 * `PlayId`, and the draft's origin is matched on that id. Clearing through it would quietly turn
 * the next save from an overwrite into an insert, leaving the coach's stored system behind.
 *
 * The root branch keeps its id as well, so a playback context pointing at it survives the clear;
 * a caller watching a variant has to select the root itself, as deleting a branch already does.
 * Every variant goes with the players, not only the ones forked from the root: a branch forks at
 * a step, and there are no steps left for one to fork at. So does every ball but the first, and
 * the row order, which would only name what is gone.
 */
export function clearPlay(play: Play): Play {
  // The ball stays: clearing empties the court of players, not of its ball, unlike the « Vide »
  // placement of a new drawing.
  const empty = buildPlay(
    // Only the court matters here: everything else is taken from `play` below, so an absent
    // extent or duration stays absent rather than being written out with a default.
    { name: play.name, court: play.court, extent: extentOf(play), lineup: 'empty', duration: 0 },
    { playId: play.id, rootBranchId: play.rootBranchId, offense: [], defense: [] },
    true,
  );

  const { rowOrder: _rowOrder, ...kept } = play;

  return { ...kept, players: empty.players, balls: empty.balls, branches: empty.branches };
}
