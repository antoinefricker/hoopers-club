import { describe, expect, it } from 'vitest';

import type { StepItem } from './current-step';
import { currentStepKeys } from './current-step';

const items: StepItem[] = [
  { key: 'a0', group: 'a', fromT: 0 },
  { key: 'a1', group: 'a', fromT: 2 },
  { key: 'b0', group: 'b', fromT: 1 },
  { key: 'c0', group: 'c', fromT: 3 },
];

describe('currentStepKeys', () => {
  it('picks, for each group, the latest step that has started', () => {
    expect(currentStepKeys(items, 2.5).sort()).toEqual(['a1', 'b0', 'c0']);
  });

  it('changes a group only when its next step starts', () => {
    expect(currentStepKeys(items, 1.9).sort()).toEqual(['a0', 'b0', 'c0']);
    expect(currentStepKeys(items, 2).sort()).toEqual(['a1', 'b0', 'c0']);
  });

  it('keeps the last step after it ends', () => {
    expect(currentStepKeys(items, 100).sort()).toEqual(['a1', 'b0', 'c0']);
  });

  it('shows the first step of a group that has not started yet', () => {
    expect(currentStepKeys(items, 0)).toContain('b0');
  });

  it('treats a time that is not a number as the start', () => {
    expect(currentStepKeys(items, Number.NaN).sort()).toEqual(['a0', 'b0', 'c0']);
  });

  it('has no key for no step', () => {
    expect(currentStepKeys([], 1)).toEqual([]);
  });
});
