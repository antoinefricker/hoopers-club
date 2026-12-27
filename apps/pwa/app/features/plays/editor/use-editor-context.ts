import type {
  BallId,
  BranchId,
  EntityId,
  Issue,
  Keyframe,
  Play,
  PlayerId,
  ScreenId,
  StepId,
  Vec2,
} from '@hoopers-club/core/plays/engine/index';
import { createContext, useContext } from 'react';

import type { CreatePlayOptions, HandleSide } from './mutations';

export type Selection =
  | { kind: 'entity'; entityId: EntityId }
  | { kind: 'keyframe'; entityId: EntityId; t: number }
  | null;

export interface EditorContextValue {
  play: Play;
  mode: 'play' | 'edit';
  setMode: (mode: 'play' | 'edit') => void;
  selection: Selection;
  /** Changing the selection also cancels a pending screen placement: it was about the old one. */
  select: (selection: Selection) => void;
  /**
   * True between choosing "Place a screen" and the court click that names the beneficiary. The
   * screener is the selected player. Lives here, not in a component, because the control that
   * starts it (`SelectionActions`) and the court layer that finishes it are far apart.
   */
  placingScreen: boolean;
  setPlacingScreen: (placing: boolean) => void;
  issues: Issue[];
  /** The system's own name, as saved. Trimmed; a name of nothing but spaces changes nothing. */
  renamePlay: (name: string) => void;
  addPlayer: (team: 'offense' | 'defense') => void;
  /** One more ball, numbered after the others, its row first. Does nothing at `MAX_BALLS`. */
  addBall: () => void;
  removePlayer: (playerId: PlayerId) => void;
  /** The coach's own name for a player. An empty one takes the name back rather than storing it. */
  renamePlayer: (playerId: PlayerId, label: string) => void;
  /** Removes a ball, its track on every branch and its row. */
  removeBall: (ballId: BallId) => void;
  /** The coach's own name for a ball. An empty one takes the name back, as for a player. */
  renameBall: (ballId: BallId, label: string) => void;
  /**
   * Moves a row of the timeline, a ball or a player, to `toIndex` in the row order. A player
   * moved this way moves in the roster too.
   */
  moveRow: (entityId: EntityId, toIndex: number) => void;
  setKeyframe: (branchId: BranchId, entityId: EntityId, t: number, position: Vec2) => void;
  /**
   * Writes one handle of a player's keyframe, as a court point, and with `opposite` the other
   * handle of the same keyframe in the same change (a smooth keyframe).
   */
  setHandle: (
    branchId: BranchId,
    playerId: PlayerId,
    t: number,
    side: HandleSide,
    point: Vec2,
    opposite?: Vec2,
  ) => void;
  /** Takes a handle back, so the engine's own applies again. */
  resetHandle: (branchId: BranchId, playerId: PlayerId, t: number, side: HandleSide) => void;
  /** A drop of a ball on a player: they hold it until the next pass, shot or drop. */
  holdBall: (branchId: BranchId, ballId: BallId, t: number, playerId: PlayerId) => void;
  releaseBall: (branchId: BranchId, ballId: BallId, t: number, position: Vec2) => void;
  moveKeyframe: (branchId: BranchId, entityId: EntityId, fromT: number, toT: number) => void;
  /** Writes a keyframe as given, where none sits at its time. The state the entity is already in. */
  addKeyframe: (branchId: BranchId, entityId: EntityId, keyframe: Keyframe) => void;
  removeKeyframe: (branchId: BranchId, entityId: EntityId, t: number) => void;
  addStep: (branchId: BranchId, t: number, name: string) => void;
  renameStep: (stepId: StepId, name: string) => void;
  moveStep: (stepId: StepId, t: number) => void;
  removeStep: (stepId: StepId) => void;
  addScreen: (branchId: BranchId, t: number, screenerId: PlayerId, beneficiaryId: PlayerId) => void;
  setScreenDuration: (screenId: ScreenId, duration: number) => void;
  /** How long a step's name is shown for, in seconds from the step's own time. */
  setStepDuration: (stepId: StepId, duration: number) => void;
  /** Moves the start of a step's window to `t`, its end staying at `end`: the duration is what is left. */
  resizeStepStart: (stepId: StepId, t: number, end: number) => void;
  removeScreen: (screenId: ScreenId) => void;
  /** Returns the new branch's id, or `null` when the fork was refused (nothing was written). */
  forkBranch: (parentBranchId: BranchId, forkStepId: StepId, name: string) => BranchId | null;
  removeBranch: (branchId: BranchId) => void;
  /**
   * Replaces the whole play with a newly created one: new ids, one root branch holding the
   * chosen starting placement, the default duration, and nothing selected.
   */
  createPlay: (options: Omit<CreatePlayOptions, 'duration'>) => void;
}

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditorContext(): EditorContextValue {
  const value = useContext(EditorContext);

  if (value === null) {
    throw new Error('useEditorContext must be used inside an EditorContextProvider');
  }

  return value;
}
