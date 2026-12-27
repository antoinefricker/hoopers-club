import type {
  BallId,
  Branch,
  BranchId,
  EntityId,
  Keyframe,
  Play,
  PlayerId,
  Vec2,
} from '@hoopers-club/core/plays/engine/index';
import { isBallId } from '@hoopers-club/core/plays/engine/index';

import { writable } from './fork';

const mapBranch = (play: Play, branchId: BranchId, mutate: (branch: Branch) => Branch): Play => ({
  ...play,
  branches: play.branches.map((b) => (b.id === branchId ? mutate(b) : b)),
});

// Keyframes are stored in ascending time order; every writer goes through this so the model's
// monotonic ordering is a property of the module rather than of each call site.
const upsert = (keyframes: readonly Keyframe[], next: Keyframe): Keyframe[] =>
  [...keyframes.filter((k) => k.t !== next.t), next].sort((a, b) => a.t - b.t);

function writeKeyframe(play: Play, branchId: BranchId, entityId: EntityId, next: Keyframe): Play {
  if (!writable(play, branchId, next.t)) return play;

  return mapBranch(play, branchId, (branch) => ({
    ...branch,
    tracks: { ...branch.tracks, [entityId]: upsert(branch.tracks[entityId] ?? [], next) },
  }));
}

export const setKeyframe = (
  play: Play,
  branchId: BranchId,
  entityId: EntityId,
  t: number,
  position: Vec2,
): Play => writeKeyframe(play, branchId, entityId, { t, position });

/**
 * Writes one keyframe attaching the ball to a player, and nothing else. The drop gesture uses
 * `holdBall`, which also closes the holds on both sides.
 */
export function attachBall(
  play: Play,
  branchId: BranchId,
  ballId: BallId,
  t: number,
  playerId: PlayerId,
): Play {
  if (!play.players.some((p) => p.id === playerId)) return play;

  return writeKeyframe(play, branchId, ballId, { t, attachedTo: playerId });
}

/** How long a pass or a shot flies, in seconds, when a drop closes the hold before it. */
export const PASS_LEAD = 0.5;

// Where a closing keyframe goes between `from` and `to`: `PASS_LEAD` before `to`, so the ball
// flies for that long, or halfway when the gap is shorter. A gap of exactly `PASS_LEAD` needs no closing
// keyframe: the neighbour already is one, which is what makes the same drop made twice a no-op.
function closingTime(from: number, to: number): number | undefined {
  const gap = to - from;
  if (gap === PASS_LEAD) return undefined;
  const t = gap > PASS_LEAD ? to - PASS_LEAD : from + gap / 2;

  // Guards against a gap so small that halving it lands on a neighbour.
  return t > from && t < to ? t : undefined;
}

// The state a keyframe holds the ball in, without its curve: who has it, or where it lies.
const restingAs = (keyframe: Keyframe, t: number): Keyframe =>
  keyframe.attachedTo !== undefined
    ? { t, attachedTo: keyframe.attachedTo }
    : { t, position: keyframe.position };

const sameRest = (a: Keyframe, b: Keyframe): boolean =>
  a.attachedTo !== undefined
    ? a.attachedTo === b.attachedTo
    : b.attachedTo === undefined &&
      a.position?.x === b.position?.x &&
      a.position?.y === b.position?.y;

const ownTrack = (play: Play, branchId: BranchId, ballId: BallId): readonly Keyframe[] =>
  play.branches.find((b) => b.id === branchId)?.tracks[ballId] ?? [];

// Rule 1 of the hold: whoever had the ball before `t` (or the place it lay) keeps it until
// `PASS_LEAD` before `t`, so it flies for that long rather than across the whole gap. Measured
// against the branch's own track, so nothing is written in the span a variant inherits.
function closeBefore(
  play: Play,
  branchId: BranchId,
  ballId: BallId,
  t: number,
  skip: (previous: Keyframe) => boolean,
): Play {
  const track = ownTrack(play, branchId, ballId);
  const index = track.findLastIndex((k) => k.t < t);
  const previous = track[index];
  if (previous === undefined || skip(previous)) return play;
  // The previous keyframe is already the closing one when it sits inside the lead window and the
  // one before it is the same hold (or rest), which is what an earlier drop closer than
  // `PASS_LEAD` leaves. Closing it again would add a keyframe each time that drop is repeated.
  // A hold that ends earlier than the window still gets its lead.
  const before = track[index - 1];
  const alreadyClosed =
    previous.t >= t - PASS_LEAD && before !== undefined && sameRest(before, previous);
  if (alreadyClosed) return play;
  const at = closingTime(previous.t, t);

  return at === undefined ? play : writeKeyframe(play, branchId, ballId, restingAs(previous, at));
}

/**
 * The drop of a ball on a player: they hold it from `t` until the next change.
 *
 * One keyframe is not a hold: the ball is held between two keyframes naming the same player, so
 * a single drop used to give a pass that was never held. Besides `{ t, attachedTo }`, this writes
 * a closing keyframe on each side that needs one: the previous holder (or the place the ball
 * lay) keeps it until `PASS_LEAD` before `t`, and the new holder keeps it until `PASS_LEAD`
 * before the next keyframe of the ball, when that one is not theirs. A gap shorter than
 * `PASS_LEAD` puts the closing keyframe halfway, so it never lands on a used time.
 */
export function holdBall(
  play: Play,
  branchId: BranchId,
  ballId: BallId,
  t: number,
  playerId: PlayerId,
): Play {
  const held = attachBall(play, branchId, ballId, t, playerId);
  if (held === play) return play;

  const closed = closeBefore(held, branchId, ballId, t, (k) => k.attachedTo === playerId);

  const next = ownTrack(closed, branchId, ballId).find((k) => k.t > t);
  if (next === undefined || next.attachedTo === playerId) return closed;
  const at = closingTime(t, next.t);

  return at === undefined
    ? closed
    : writeKeyframe(closed, branchId, ballId, { t: at, attachedTo: playerId });
}

/**
 * A shot or a loose drop: the ball lies at `position` from `t`. Whoever held it before keeps it
 * until `PASS_LEAD` before `t` (rule 1 of `holdBall`); nothing is closed after it.
 */
export function releaseBall(
  play: Play,
  branchId: BranchId,
  ballId: BallId,
  t: number,
  position: Vec2,
): Play {
  const released = writeKeyframe(play, branchId, ballId, { t, position });
  if (released === play) return play;

  return closeBefore(released, branchId, ballId, t, (k) => k.attachedTo === undefined);
}

/**
 * Adds a keyframe holding exactly what the entity is at `keyframe.t`, so nothing moves. Refused
 * (the play comes back as it was) where one already sits at that time in the branch's own track,
 * or where the branch may not write.
 */
export function addKeyframe(
  play: Play,
  branchId: BranchId,
  entityId: EntityId,
  keyframe: Keyframe,
): Play {
  const own = play.branches.find((b) => b.id === branchId)?.tracks[entityId] ?? [];
  if (own.some((k) => k.t === keyframe.t)) return play;

  return writeKeyframe(play, branchId, entityId, keyframe);
}

export function removeKeyframe(
  play: Play,
  branchId: BranchId,
  entityId: EntityId,
  t: number,
): Play {
  const branch = play.branches.find((b) => b.id === branchId);
  const current = branch?.tracks[entityId] ?? [];
  if (!current.some((k) => k.t === t)) return play;
  if (!isBallId(entityId) && current.length <= 1) return play;

  return mapBranch(play, branchId, (b) => ({
    ...b,
    tracks: { ...b.tracks, [entityId]: current.filter((k) => k.t !== t) },
  }));
}

export function moveKeyframe(
  play: Play,
  branchId: BranchId,
  entityId: EntityId,
  fromT: number,
  toT: number,
): Play {
  const branch = play.branches.find((b) => b.id === branchId);
  const current = branch?.tracks[entityId] ?? [];
  const moving = current.find((k) => k.t === fromT);
  if (moving === undefined) return play;
  if (!writable(play, branchId, toT)) return play;
  if (current.some((k) => k.t === toT)) return play;

  return mapBranch(play, branchId, (b) => ({
    ...b,
    tracks: {
      ...b.tracks,
      [entityId]: upsert(
        current.filter((k) => k.t !== fromT),
        { ...moving, t: toT },
      ),
    },
  }));
}

/** Which of a keyframe's two handles: the one the curve arrives by, or the one it leaves by. */
export type HandleSide = 'in' | 'out';

const handleField = (side: HandleSide): 'handleIn' | 'handleOut' =>
  side === 'in' ? 'handleIn' : 'handleOut';

/**
 * Writes one handle of a player's keyframe, as an absolute court point, and nothing else. Refused
 * (the play comes back as it was) when the keyframe is not in this variant's own track at a time
 * it may write to: a keyframe a variant inherits belongs to its parent, and a ball has no handles
 * because its spans end on a carrier, not on a position.
 *
 * `opposite`, when given, is written in the same change as the keyframe's other handle: a smooth
 * keyframe moves its two handles together, as one edit.
 */
export function setHandle(
  play: Play,
  branchId: BranchId,
  playerId: PlayerId,
  t: number,
  side: HandleSide,
  point: Vec2,
  opposite?: Vec2,
): Play {
  const finite = (p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.y);
  if (!finite(point) || (opposite !== undefined && !finite(opposite))) return play;

  return changeHandle(play, branchId, playerId, t, (keyframe) => ({
    ...keyframe,
    [handleField(side)]: point,
    ...(opposite === undefined ? {} : { [handleField(side === 'in' ? 'out' : 'in')]: opposite }),
  }));
}

/** Takes a stored handle back, so the engine's own handle applies again. */
export function resetHandle(
  play: Play,
  branchId: BranchId,
  playerId: PlayerId,
  t: number,
  side: HandleSide,
): Play {
  return changeHandle(play, branchId, playerId, t, (keyframe) => {
    const { [handleField(side)]: _removed, ...rest } = keyframe;

    return rest;
  });
}

function changeHandle(
  play: Play,
  branchId: BranchId,
  playerId: PlayerId,
  t: number,
  change: (keyframe: Keyframe) => Keyframe,
): Play {
  if (isBallId(playerId) || !play.players.some((p) => p.id === playerId)) return play;
  if (!writable(play, branchId, t)) return play;

  const keyframe = play.branches
    .find((b) => b.id === branchId)
    ?.tracks[playerId]?.find((k) => k.t === t);
  if (keyframe?.position === undefined) return play;

  return writeKeyframe(play, branchId, playerId, change(keyframe));
}
