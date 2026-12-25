export type Vec2 = { x: number; y: number };

/** How much of the floor a system uses. A property of the system, never of the viewer. */
export type CourtExtent = 'full' | 'half';

export type PlayId = string & { readonly __brand: 'PlayId' };
export type PlayerId = string & { readonly __brand: 'PlayerId' };
export type BranchId = string & { readonly __brand: 'BranchId' };
export type StepId = string & { readonly __brand: 'StepId' };
export type ScreenId = string & { readonly __brand: 'ScreenId' };

/** The first ball is `ball`, which is how a play written with a single ball names it. Others are `ball-<uuid>`. */
export type BallId = 'ball' | `ball-${string}`;

export type EntityId = PlayerId | BallId;

export type EasingPreset = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
export type CubicBezierEasing = { x1: number; y1: number; x2: number; y2: number };
export type Easing = EasingPreset | CubicBezierEasing;

export interface Player {
  id: PlayerId;
  team: 'offense' | 'defense';
  /**
   * The number inside the symbol on the court, "1".."5". Each side is numbered on its own, so
   * both teams hold a player called "2" and the symbol's shape tells them apart.
   */
  number: string;
  /**
   * The coach's own name for this player — "Pivot", "Meneur", whatever they call them. Absent
   * or empty while they have not named one, which is the usual case: the views then fall back
   * to the side and the number, so a row is never nameless.
   */
  label?: string;
}

export interface Ball {
  id: BallId;
  /**
   * The number on the ball's badge. It belongs to the ball: it does not change when rows are
   * reordered or another ball is removed. The next ball gets the highest number plus one.
   */
  number: number;
  /** The coach's own name for this ball. Absent or empty: the views fall back to « Ballon N ». */
  label?: string;
}

export interface Keyframe {
  t: number;
  position?: Vec2;
  attachedTo?: PlayerId;
  handleOut?: Vec2;
  handleIn?: Vec2;
  ease?: Easing;
}

export interface Step {
  id: StepId;
  t: number;
  name: string;
  /**
   * Seconds the step's name is shown for, from `t`. Absent means "until the next step", which
   * is how a play written before this field reads. Display only: nothing in `resolveBranch` or
   * the sampler reads it.
   */
  duration?: number;
}

export interface ScreenEvent {
  id: ScreenId;
  t: number;
  duration: number;
  screenerId: PlayerId;
  beneficiaryId: PlayerId;
}

export interface Branch {
  id: BranchId;
  parentId: BranchId | null;
  forkStepId: StepId | null;
  name: string;
  /**
   * The keyframes of each entity on this branch. Partial: a variant starts with no track (every
   * entity is inherited from its ancestors), and a play whose first ball was removed has no
   * `ball` key at all.
   */
  tracks: Partial<Record<EntityId, Keyframe[]>>;
  steps: Step[];
  screens: ScreenEvent[];
}

export interface Play {
  id: PlayId;
  name: string;
  court: 'fiba' | 'nba';
  /**
   * How much of the floor this system uses. Persisted with the system rather than chosen by
   * whoever is looking at it, so a half-court set is drawn as one wherever it is opened.
   * Absent means the whole floor, which is how a play written before this field reads.
   */
  extent?: CourtExtent;
  /**
   * The floor for the system's length, in seconds. The resolved timeline runs for this long or
   * for as long as the animation, whichever is more — so a system with nothing moving yet still
   * has a timeline wide enough to drop a keyframe on. Absent means no floor.
   */
  duration?: number;
  players: Player[];
  /**
   * The balls of the system. Absent means one ball called `ball`, which is how a play written
   * before this field reads: use `ballsOf` rather than reading it.
   */
  balls?: Ball[];
  /**
   * The order of the rows of the timeline, players and balls together. Absent means the balls
   * first, then the players in `players` order. Display only: use `rowOrderOf`, which reconciles
   * it with the entities that exist.
   */
  rowOrder?: EntityId[];
  branches: Branch[];
  rootBranchId: BranchId;
}

export interface PreparedSpan {
  fromT: number;
  toT: number;
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
  ease: CubicBezierEasing;
  lut: number[];
  length: number;
  attachedTo: PlayerId | null;
}

export interface ResolvedTimeline {
  branchId: BranchId;
  players: Player[];
  /** The balls of the play (`ballsOf`). `anchors` and `spans` hold an entry for each, empty or not. */
  balls: Ball[];
  court: Play['court'];
  spans: Record<EntityId, PreparedSpan[]>;
  anchors: Record<EntityId, Keyframe[]>;
  steps: Step[];
  screens: ScreenEvent[];
  duration: number;
}

export type BallState = 'held' | 'inFlight';
export type SpanKind = 'idle' | 'move' | 'dribble';

export interface PlayState {
  t: number;
  players: Record<PlayerId, { position: Vec2; moving: boolean }>;
  /** One entry for every ball of the timeline. */
  balls: Record<BallId, { position: Vec2; attachedTo: PlayerId | null }>;
  activeScreens: ScreenEvent[];
}

export const COURT_DIMENSIONS = {
  fiba: { length: 28, width: 15 },
  nba: { length: 28.65, width: 15.24 },
} as const;

export type IssueCode =
  | 'fork-step-not-in-ancestors'
  | 'keyframe-before-fork'
  | 'ball-keyframe-missing-position'
  | 'ball-keyframe-position-and-attachment'
  | 'player-keyframe-has-attachment'
  | 'unknown-entity-track'
  | 'player-holds-several-balls'
  | 'keyframe-times-not-monotonic'
  | 'duplicate-id'
  | 'unknown-player-reference'
  | 'branch-cycle'
  | 'non-root-branch-without-fork'
  | 'root-branch-with-parent'
  | 'easing-out-of-range'
  | 'unknown-easing-preset'
  | 'non-finite-number'
  | 'step-duration-not-positive'
  | 'step-label-window-overruns'
  | 'root-branch-with-fork'
  | 'dangling-parent-branch'
  | 'unknown-root-branch'
  | 'malformed-play';

export interface Issue {
  code: IssueCode;
  message: string;
  entityId?: string;
}
