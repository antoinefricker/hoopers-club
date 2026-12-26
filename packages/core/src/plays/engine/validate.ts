import { ballsOf, isBallId } from './ball';
import { EASING_PRESETS } from './easing';
import { idMark, namesOf, type PlayNames } from './labels';
import { resolveBranch } from './resolve';
import type {
  BallId,
  Branch,
  BranchId,
  Issue,
  IssueCode,
  Keyframe,
  Play,
  PlayerId,
  ResolvedTimeline,
} from './types';

function issue(code: IssueCode, message: string, entityId?: string): Issue {
  return entityId === undefined ? { code, message } : { code, message, entityId };
}

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return [...repeated];
}

function ancestorChain(play: Play, branch: Branch): Branch[] | 'cycle' {
  const byId = new Map(play.branches.map((b) => [b.id, b]));
  const chain: Branch[] = [];
  const seen = new Set<string>();
  let current: Branch | undefined = branch;

  while (current !== undefined) {
    if (seen.has(current.id)) return 'cycle';
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }

  return chain;
}

function forkTime(chain: readonly Branch[], branch: Branch): number | undefined {
  if (branch.forkStepId === null) return 0;
  for (const ancestor of chain) {
    if (ancestor.id === branch.id) break;
    const step = ancestor.steps.find((s) => s.id === branch.forkStepId);
    if (step !== undefined) return step.t;
  }
  return undefined;
}

function checkKeyframes(
  entity: string,
  names: PlayNames,
  keyframes: readonly Keyframe[],
  knownPlayers: ReadonlySet<string>,
  branchId: string,
  fork: number | undefined,
  issues: Issue[],
): void {
  const isBall = isBallId(entity);
  const who = names.entity(entity);
  let previous = Number.NEGATIVE_INFINITY;

  for (const keyframe of keyframes) {
    if (keyframe.t <= previous) {
      issues.push(
        issue(
          'keyframe-times-not-monotonic',
          `Les images clés de ${who} ne sont pas dans l’ordre croissant`,
          branchId,
        ),
      );
    }
    previous = keyframe.t;

    if (fork !== undefined && keyframe.t < fork) {
      issues.push(
        issue(
          'keyframe-before-fork',
          `${who} a une image clé avant le point de départ de la variante`,
          branchId,
        ),
      );
    }

    if (isBall) {
      if (keyframe.position === undefined && keyframe.attachedTo === undefined) {
        issues.push(
          issue(
            'ball-keyframe-missing-position',
            'Une image clé du ballon n’a ni position ni joueur',
            branchId,
          ),
        );
      }
      if (keyframe.position !== undefined && keyframe.attachedTo !== undefined) {
        issues.push(
          issue(
            'ball-keyframe-position-and-attachment',
            'Une image clé du ballon a à la fois une position et un joueur',
            branchId,
          ),
        );
      }
      if (keyframe.attachedTo !== undefined && !knownPlayers.has(keyframe.attachedTo)) {
        issues.push(
          issue(
            'unknown-player-reference',
            `Joueur inconnu : ${idMark(keyframe.attachedTo)}`,
            branchId,
          ),
        );
      }
    } else if (keyframe.attachedTo !== undefined) {
      issues.push(
        issue(
          'player-keyframe-has-attachment',
          `Une image clé de ${who} désigne un joueur, ce que seul un ballon peut faire`,
          branchId,
        ),
      );
    }

    const numbers: number[] = [keyframe.t];
    for (const point of [keyframe.position, keyframe.handleIn, keyframe.handleOut]) {
      if (point !== undefined) numbers.push(point.x, point.y);
    }
    const ease = keyframe.ease;
    if (ease !== undefined && typeof ease !== 'string')
      numbers.push(ease.x1, ease.y1, ease.x2, ease.y2);
    if (!numbers.every(Number.isFinite)) {
      issues.push(
        issue('non-finite-number', `Une image clé de ${who} contient un nombre invalide`, branchId),
      );
    }

    if (typeof ease === 'string' && !Object.hasOwn(EASING_PRESETS, ease)) {
      issues.push(
        issue(
          'unknown-easing-preset',
          `L’accélération « ${ease} » de ${who} n’existe pas`,
          branchId,
        ),
      );
    }
    if (ease !== undefined && typeof ease !== 'string') {
      if (ease.x1 < 0 || ease.x1 > 1 || ease.x2 < 0 || ease.x2 > 1) {
        issues.push(
          issue(
            'easing-out-of-range',
            `L’accélération de ${who} sort de l’intervalle [0, 1]`,
            branchId,
          ),
        );
      }
    }
  }
}

/** What `severalBallHolders` leaves out of its count. */
export interface HoldCountOptions {
  /**
   * When given, a hold after the last keyframe (the ball stays with the player to the end of
   * the play) counts for this ball only. The editor judges a drop this way: a ball another
   * player keeps to the end has not been given away YET, which is no reason to refuse the drop
   * that starts the swap. The validator leaves it out and counts every such hold.
   */
  openHoldsOf?: BallId;
}

// The players who hold two balls at once on one branch, as it plays out (inherited keyframes
// included). A hold is a span between two keyframes attached to the same player, or what follows
// the last keyframe when it is attached: the ball stays there to the end of the play. Only an
// overlap of positive length counts, so a swap at an instant is not a breach.
function holdersOnBranch(play: Play, branchId: BranchId, options: HoldCountOptions): PlayerId[] {
  let timeline: ResolvedTimeline;
  try {
    timeline = resolveBranch(play, branchId);
  } catch {
    // A branch that cannot be resolved (a missing parent, a cycle, a fork that is not found) has
    // no timeline to judge. Its own structural issue is reported elsewhere.
    return [];
  }
  const holds = new Map<PlayerId, { from: number; to: number; ball: string }[]>();
  const add = (player: PlayerId, ball: string, from: number, to: number) => {
    if (to <= from) return;
    holds.set(player, [...(holds.get(player) ?? []), { from, to, ball }]);
  };

  for (const { id } of ballsOf(play)) {
    for (const span of timeline.spans[id] ?? []) {
      if (span.attachedTo !== null) add(span.attachedTo, id, span.fromT, span.toT);
    }
    const last = timeline.anchors[id]?.at(-1);
    const countsOpen = options.openHoldsOf === undefined || options.openHoldsOf === id;
    if (last?.attachedTo !== undefined && countsOpen) {
      add(last.attachedTo, id, last.t, timeline.duration);
    }
  }

  return [...holds]
    .filter(([, intervals]) =>
      intervals.some((a, i) =>
        intervals.some(
          (b, j) => j > i && a.ball !== b.ball && Math.min(a.to, b.to) > Math.max(a.from, b.from),
        ),
      ),
    )
    .map(([player]) => player);
}

/**
 * Each player who holds two balls at once, with the branch they do it on: what the validator
 * reports as `player-holds-several-balls`, over the whole play. Never throws.
 */
export function severalBallHolders(
  play: Play,
  options: HoldCountOptions = {},
): { branchId: BranchId; playerId: PlayerId }[] {
  return play.branches.flatMap((branch) =>
    holdersOnBranch(play, branch.id, options).map((playerId) => ({
      branchId: branch.id,
      playerId,
    })),
  );
}

function checkOneBallPerPlayer(
  play: Play,
  names: PlayNames,
  branchId: BranchId,
  issues: Issue[],
): void {
  for (const player of holdersOnBranch(play, branchId, {})) {
    issues.push(
      issue(
        'player-holds-several-balls',
        `${names.entity(player)} tient plusieurs ballons à la fois sur la variante ${names.branch(branchId)}`,
        player,
      ),
    );
  }
}

function collectIssues(play: Play, issues: Issue[]): void {
  const names = namesOf(play);
  const knownPlayers = new Set<string>(play.players.map((p) => p.id));
  // How long the play is, as the timeline reads it: its last keyframe, or the length the system
  // was created with if that is longer (`duration` is a floor, see `resolveBranch`). A label
  // window may not outlast it, there being no time past it for the transport to reach. Measured
  // by the last keyframe alone, a window reaching the floor of a new, still empty system was
  // reported as overrunning the very timeline it is drawn on.
  const floor =
    typeof play.duration === 'number' && Number.isFinite(play.duration) ? play.duration : 0;
  const playDuration = Math.max(
    0,
    floor,
    ...play.branches.flatMap((b) =>
      Object.values(b.tracks).flatMap((track) => (track ?? []).map((k) => k.t)),
    ),
  );

  for (const id of duplicates(play.players.map((p) => p.id))) {
    issues.push(
      issue(
        'duplicate-id',
        `Identifiant de joueur en double : ${names.repeated(names.entity(id), id)}`,
        id,
      ),
    );
  }
  for (const id of duplicates(ballsOf(play).map((b) => b.id))) {
    issues.push(
      issue(
        'duplicate-id',
        `Identifiant de ballon en double : ${names.repeated(names.entity(id), id)}`,
        id,
      ),
    );
  }
  for (const id of duplicates(play.branches.map((b) => b.id))) {
    issues.push(
      issue(
        'duplicate-id',
        `Identifiant de variante en double : ${names.repeated(names.branch(id), id)}`,
        id,
      ),
    );
  }
  for (const id of duplicates(play.branches.flatMap((b) => b.steps.map((s) => s.id)))) {
    issues.push(
      issue(
        'duplicate-id',
        `Identifiant d’étape en double : ${names.repeated(names.step(id), id)}`,
        id,
      ),
    );
  }
  for (const id of duplicates(play.branches.flatMap((b) => b.screens.map((s) => s.id)))) {
    issues.push(
      issue(
        'duplicate-id',
        `Identifiant d’écran en double : ${names.repeated(names.screen(id), id)}`,
        id,
      ),
    );
  }

  if (!play.branches.some((b) => b.id === play.rootBranchId)) {
    issues.push(
      issue('unknown-root-branch', `Variante de départ introuvable : ${idMark(play.rootBranchId)}`),
    );
  }
  const branchIds = new Set<string>(play.branches.map((b) => b.id));
  const knownBalls = new Set<string>(ballsOf(play).map((b) => b.id));

  for (const branch of play.branches) {
    const isRoot = branch.id === play.rootBranchId;

    if (isRoot && branch.parentId !== null) {
      issues.push(issue('root-branch-with-parent', 'La variante de départ a un parent', branch.id));
    }
    if (isRoot && branch.forkStepId !== null) {
      issues.push(
        issue('root-branch-with-fork', 'La variante de départ a un point de départ', branch.id),
      );
    }
    const dangling = branch.parentId !== null && !branchIds.has(branch.parentId);
    if (dangling) {
      issues.push(
        issue(
          'dangling-parent-branch',
          `Variante parente introuvable : ${idMark(String(branch.parentId))}`,
          branch.id,
        ),
      );
    }
    if (!isRoot && branch.forkStepId === null) {
      issues.push(
        issue('non-root-branch-without-fork', 'Une variante n’a pas de point de départ', branch.id),
      );
    }

    const chain = ancestorChain(play, branch);
    if (chain === 'cycle') {
      issues.push(issue('branch-cycle', 'Les parents des variantes forment une boucle', branch.id));
      continue;
    }

    const fork = isRoot ? 0 : forkTime(chain, branch);
    if (!isRoot && fork === undefined && !dangling) {
      issues.push(
        issue(
          'fork-step-not-in-ancestors',
          `Point de départ introuvable : ${idMark(String(branch.forkStepId))}`,
          branch.id,
        ),
      );
    }

    for (const screen of branch.screens) {
      for (const playerId of [screen.screenerId, screen.beneficiaryId] as PlayerId[]) {
        if (!knownPlayers.has(playerId)) {
          issues.push(
            issue('unknown-player-reference', `Joueur inconnu : ${idMark(playerId)}`, screen.id),
          );
        }
      }
    }

    // A label's window may not reach the next step's instant, nor the end of the play. The
    // editor's handle cannot produce either, but a retime or an inserted step can, so the state
    // is reported rather than assumed away. Judged per branch: two branches' steps are never
    // shown together, so one's step does not bound the other's window.
    const ordered = [...branch.steps].sort((a, b) => a.t - b.t);
    ordered.forEach((step, index) => {
      if (step.duration === undefined) return;
      if (!Number.isFinite(step.duration) || step.duration <= 0) {
        issues.push(
          issue(
            'step-duration-not-positive',
            `L’étape « ${names.step(step.id)} » a une durée nulle ou négative`,
            step.id,
          ),
        );

        return;
      }
      const limit = ordered[index + 1]?.t ?? playDuration;
      if (step.t + step.duration > limit) {
        issues.push(
          issue(
            'step-label-window-overruns',
            `Le libellé de l’étape « ${names.step(step.id)} » dépasse sa fenêtre`,
            step.id,
          ),
        );
      }
    });

    for (const [entity, keyframes] of Object.entries(branch.tracks)) {
      if (!knownPlayers.has(entity) && !knownBalls.has(entity)) {
        issues.push(
          issue(
            'unknown-entity-track',
            `La piste ${idMark(entity)} n’est ni un joueur ni un ballon`,
            branch.id,
          ),
        );
      }
      checkKeyframes(entity, names, keyframes ?? [], knownPlayers, branch.id, fork, issues);
    }

    checkOneBallPerPlayer(play, names, branch.id, issues);
  }
}

/**
 * Reports structural problems the type system cannot catch. Never throws: input that is
 * malformed beyond what the checks can traverse yields the issues found before the failure
 * plus a `malformed-play` issue.
 */
export function validatePlay(play: Play): Issue[] {
  const issues: Issue[] = [];
  try {
    collectIssues(play, issues);
  } catch (error) {
    // Validation stops here. Report it rather than implying the play is clean.
    const reason = error instanceof Error ? error.message : String(error);
    issues.push(issue('malformed-play', `Le système est mal formé : ${reason}`));
  }
  return issues;
}
