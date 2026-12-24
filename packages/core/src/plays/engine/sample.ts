import { isBallId } from './ball';
import { lutToParam, pointOnCubic } from './curve';
import { applyEasing } from './easing';
import type {
  BallId,
  BallState,
  EntityId,
  Keyframe,
  PlayerId,
  PlayState,
  PreparedSpan,
  ResolvedTimeline,
  SpanKind,
  Step,
  Vec2,
} from './types';
import { lerp } from './vec2';

const ORIGIN: Vec2 = { x: 0, y: 0 };

// Smallest span length, in metres, that counts as movement. A span between identical points
// still measures ~1e-14 m, because its arc length is the sum of 32 chords of floating-point
// noise. One micrometre sits eight orders above that noise and far below any real move on a
// 28 m court. Not vec2's 1e-9 point-equality tolerance: that compares two positions, this
// bounds an accumulated length.
const MOVING_EPSILON = 1e-6;

// Clamp to the entity's anchored range; a non-finite time samples the start.
function clampTime(anchors: readonly Keyframe[], t: number): number {
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (first === undefined || last === undefined) return 0;
  if (Number.isNaN(t)) return first.t;
  return Math.min(last.t, Math.max(first.t, t));
}

// Span containing t, with a boundary instant belonging to the span that starts there.
// Zero-duration spans never match [fromT, toT), so they are skipped. At the very end of
// the track the last span is returned.
function spanIndexAt(spans: readonly PreparedSpan[], t: number): number {
  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i];
    if (span !== undefined && t >= span.fromT && t < span.toT) return i;
  }
  const last = spans[spans.length - 1];
  return last !== undefined && t >= last.toT ? spans.length - 1 : -1;
}

// Fraction of the span elapsed, eased. Never NaN: a zero-length span is already complete.
function easedProgress(span: PreparedSpan, t: number): number {
  const length = span.toT - span.fromT;
  if (!(length > 0)) return 1;
  const p = Math.min(1, Math.max(0, (t - span.fromT) / length));
  return applyEasing(span.ease, p);
}

function pointInSpan(span: PreparedSpan, t: number): Vec2 {
  if (!(span.toT - span.fromT > 0)) return span.p3;
  return pointOnCubic(
    span.p0,
    span.p1,
    span.p2,
    span.p3,
    lutToParam(span.lut, easedProgress(span, t)),
  );
}

// Position of a player, from their own positional track only.
function playerPositionAt(
  timeline: ResolvedTimeline,
  id: PlayerId,
  rawT: number,
): Vec2 | undefined {
  const anchors = timeline.anchors[id] ?? [];
  const spans = timeline.spans[id] ?? [];
  const first = anchors[0];
  if (first === undefined) return undefined;
  const t = clampTime(anchors, rawT);

  const index = spanIndexAt(spans, t);
  const span = spans[index];
  if (span !== undefined) return pointInSpan(span, t);

  // No spans: a single-keyframe track.
  const last = anchors[anchors.length - 1];
  return last?.position ?? first.position;
}

/**
 * Who has a ball once its track has run out, at or after its last keyframe: the player that
 * keyframe is attached to, or nobody when it is a position.
 *
 * A track holds no more keyframes to say the ball moved on, so a ball caught last stays with
 * its carrier for the rest of the play, wherever he goes. Clamping the time to the keyframe, as
 * every track does, would leave it where he stood when he caught it.
 */
function carrierAfterEnd(
  timeline: ResolvedTimeline,
  ballId: BallId,
  rawT: number,
): PlayerId | null {
  const anchors = timeline.anchors[ballId] ?? [];
  const last = anchors[anchors.length - 1];
  if (last === undefined || Number.isNaN(rawT) || rawT < last.t) return null;
  return last.attachedTo ?? null;
}

function ballPositionAt(timeline: ResolvedTimeline, ballId: BallId, rawT: number): Vec2 {
  const anchors = timeline.anchors[ballId] ?? [];
  const spans = timeline.spans[ballId] ?? [];
  const first = anchors[0];
  if (first === undefined) return ORIGIN;
  const carrier = carrierAfterEnd(timeline, ballId, rawT);
  if (carrier !== null) return playerPositionAt(timeline, carrier, rawT) ?? ORIGIN;
  const t = clampTime(anchors, rawT);

  // An attached endpoint has no position of its own: it is its carrier's position then.
  const endpoint = (k: Keyframe): Vec2 =>
    k.position ??
    (k.attachedTo === undefined ? undefined : playerPositionAt(timeline, k.attachedTo, k.t)) ??
    ORIGIN;

  const index = spanIndexAt(spans, t);
  const span = spans[index];
  const from = anchors[index];
  const to = anchors[index + 1];

  if (span === undefined || from === undefined || to === undefined) {
    // No spans: a single-keyframe track.
    return endpoint(anchors[anchors.length - 1] ?? first);
  }

  if (span.attachedTo !== null) {
    return playerPositionAt(timeline, span.attachedTo, t) ?? ORIGIN;
  }
  if (from.position !== undefined && to.position !== undefined) {
    return pointInSpan(span, t);
  }
  // In flight: an eased lerp between the endpoints' resolved positions, matching the
  // synthesis resolveBranch performs at a fork.
  return lerp(endpoint(from), endpoint(to), easedProgress(span, t));
}

/** Who holds a ball at time t, or null while it is in flight or loose. */
export function holderAt(
  timeline: ResolvedTimeline,
  ballId: BallId,
  rawT: number,
): PlayerId | null {
  const carrier = carrierAfterEnd(timeline, ballId, rawT);
  if (carrier !== null) return carrier;
  const anchors = timeline.anchors[ballId] ?? [];
  const spans = timeline.spans[ballId] ?? [];
  const t = clampTime(anchors, rawT);
  const span = spans[spanIndexAt(spans, t)];
  if (span !== undefined) return span.attachedTo;
  return anchors[anchors.length - 1]?.attachedTo ?? null;
}

function isMoving(timeline: ResolvedTimeline, entity: EntityId, rawT: number): boolean {
  const spans = timeline.spans[entity] ?? [];
  const t = clampTime(timeline.anchors[entity] ?? [], rawT);
  const span = spans[spanIndexAt(spans, t)];
  if (span === undefined || t >= span.toT) return false;
  return span.length > MOVING_EPSILON;
}

export function stateAt(timeline: ResolvedTimeline, rawT: number): PlayState {
  const t = Number.isNaN(rawT) ? 0 : rawT;
  const players: PlayState['players'] = {};

  for (const entity of Object.keys(timeline.anchors)) {
    if (isBallId(entity)) continue;
    const id = entity as PlayerId;
    players[id] = {
      position: playerPositionAt(timeline, id, t) ?? ORIGIN,
      moving: isMoving(timeline, id, t),
    };
  }

  const balls = {} as PlayState['balls'];
  for (const { id } of timeline.balls) {
    balls[id] = {
      position: ballPositionAt(timeline, id, t),
      attachedTo: holderAt(timeline, id, t),
    };
  }

  return {
    t,
    players,
    balls,
    activeScreens: timeline.screens.filter((s) => t >= s.t && t <= s.t + s.duration),
  };
}

/**
 * How far a ball is in a carrier's hands, from 1 (held) to 0 (loose), continuously.
 *
 * A view draws a held ball offset from its carrier's centre, so that it reads as being carried
 * rather than stood on. `attachedTo` alone cannot scale that offset: it steps from a player to
 * null the instant a pass or a shot leaves, and the ball would teleport by the whole offset on
 * every release and every catch, while its sampled position stayed continuous.
 *
 * Across a flight the fraction is interpolated between its value at each end, with the SAME
 * easing the position uses, so the offset tracks the ball rather than sliding against it. A
 * pass between two carriers therefore holds at 1 — the ball is beside a token the whole way —
 * and a shot, whose far end is a point on the court, is spent to 0 by the time it arrives, so
 * the ball lands on its target rather than beside it.
 */
export function ballCarryAt(timeline: ResolvedTimeline, ballId: BallId, rawT: number): number {
  const anchors = timeline.anchors[ballId] ?? [];
  const spans = timeline.spans[ballId] ?? [];
  const t = clampTime(anchors, rawT);
  const index = spanIndexAt(spans, t);
  const span = spans[index];

  // No span to be in: a single-keyframe track, or none at all. The last anchor says whether
  // the ball ends up in someone's hands.
  if (span === undefined) return anchors[anchors.length - 1]?.attachedTo === undefined ? 0 : 1;
  if (span.attachedTo !== null) return 1;

  const carried = (keyframe: Keyframe | undefined) => (keyframe?.attachedTo === undefined ? 0 : 1);
  const from = carried(anchors[index]);
  const to = carried(anchors[index + 1]);

  return from + (to - from) * easedProgress(span, t);
}

export function ballStateAt(timeline: ResolvedTimeline, ballId: BallId, t: number): BallState {
  return holderAt(timeline, ballId, t) === null ? 'inFlight' : 'held';
}

/** A moving player dribbles while they hold any ball of the timeline, and only moves otherwise. */
export function spanKindAt(timeline: ResolvedTimeline, playerId: PlayerId, t: number): SpanKind {
  if (!isMoving(timeline, playerId, t)) return 'idle';
  const holds = timeline.balls.some(({ id }) => holderAt(timeline, id, t) === playerId);
  return holds ? 'dribble' : 'move';
}

export const duration = (timeline: ResolvedTimeline): number => timeline.duration;

export const stepsOf = (timeline: ResolvedTimeline): Step[] => timeline.steps;
