/**
 * A step of a movement: one span of a player or a ball, from a keyframe to the next, or a screen
 * set at an instant. `group` says whose step it is (a player, a ball, a screener), so that each
 * of them has its own current step.
 */
export interface StepItem {
  key: string;
  group: string;
  fromT: number;
}

/**
 * The keys of the current step of each group at time `t`: the latest step that has started, so a
 * movement stays drawn after it ends until the next one starts, and a group that has not started
 * yet shows its first step, so nothing is left without a path. A time that is not a number
 * is the start of the play.
 */
export function currentStepKeys(items: readonly StepItem[], t: number): string[] {
  const now = Number.isFinite(t) ? t : 0;
  const byGroup = new Map<string, StepItem[]>();
  for (const item of items) {
    byGroup.set(item.group, [...(byGroup.get(item.group) ?? []), item]);
  }

  return [...byGroup.values()].flatMap((steps) => {
    const ordered = [...steps].sort((a, b) => a.fromT - b.fromT);
    const started = ordered.filter((step) => step.fromT <= now);
    const current = started.at(-1) ?? ordered[0];

    return current === undefined ? [] : [current.key];
  });
}
