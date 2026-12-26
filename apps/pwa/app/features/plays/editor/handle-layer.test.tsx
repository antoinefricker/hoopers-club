import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { resolveBranch } from '@hoopers-club/core/plays/engine/index';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PathDisplayContextProvider } from '../view/path-display-context-provider';
import { PATH_DISPLAY_STORAGE_KEY } from '../view/path-display-storage';
import { HandleLayer } from './handle-layer';
import {
  dragElement,
  enterEditMode,
  LivePlayback,
  readProbe,
  renderEditor,
  SelectBranch,
  trackOf,
} from './test-utils/render-editor';
import { useEditorContext } from './use-editor-context';

function Select({ entityId }: { entityId: string }) {
  const { select } = useEditorContext();

  return (
    <button type="button" onClick={() => select({ kind: 'entity', entityId } as never)}>
      select {entityId}
    </button>
  );
}

const remember = (display: { mode: string; handles: boolean }) =>
  window.localStorage.setItem(PATH_DISPLAY_STORAGE_KEY, JSON.stringify(display));

// The editor feeds the playback its live play; the layer needs both.
async function mount(display?: { mode: string; handles: boolean }) {
  remember(display ?? { mode: 'all', handles: true });
  renderEditor(
    fixturePlay,
    <LivePlayback>
      <PathDisplayContextProvider>
        <svg>
          <HandleLayer />
        </svg>
      </PathDisplayContextProvider>
      <Select entityId={P1} />
      <Select entityId={P2} />
      <SelectBranch branchId={SWITCH} />
      <SelectBranch branchId={ROOT} />
    </LivePlayback>,
    { wrapPlayback: false },
  );
  await enterEditMode();
}

const handles = () => screen.queryAllByTestId(/^handle-(in|out)$/);
const keyframe = (t: number, branch = ROOT, entity = P1) =>
  trackOf(readProbe().play, branch, entity).find((k) => k.t === t) as
    { t: number; handleOut?: unknown; handleIn?: unknown; position?: unknown } | undefined;

afterEach(() => window.localStorage.clear());

describe('HandleLayer', () => {
  it('draws nothing until a player is selected', async () => {
    await mount();

    expect(handles()).toHaveLength(0);
  });

  it('draws the two handles of each span of the selected player, derived ones included', async () => {
    await mount();

    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    // P1 has keyframes at 0, 2 and 4 in the fixture: two spans, four handles, none stored.
    expect(handles()).toHaveLength(4);
    expect(keyframe(2)?.handleOut).toBeUndefined();
    const spans = resolveBranch(fixturePlay, ROOT).spans[P1] ?? [];
    const out = screen.getAllByTestId('handle-out')[0]?.querySelector('[data-part="knob"]');
    expect(Number(out?.getAttribute('cx'))).toBeCloseTo(spans[0]?.p1.x ?? Number.NaN);
    expect(Number(out?.getAttribute('cy'))).toBeCloseTo(spans[0]?.p1.y ?? Number.NaN);
  });

  it('draws none when the display shows no path, or the handles are off', async () => {
    await mount({ mode: 'none', handles: true });
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));
    expect(handles()).toHaveLength(0);
  });

  it('draws none while the handles are off', async () => {
    await mount({ mode: 'all', handles: false });
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    expect(handles()).toHaveLength(0);
  });

  it('writes the handle on release, once, and leaves the keyframes where they are', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));
    const before = keyframe(2)?.position;

    await dragElement(screen.getAllByTestId('handle-out')[1] as HTMLElement);

    // A span's outgoing handle belongs to the keyframe it starts from: the second span starts at 2.
    expect(keyframe(2)?.handleOut).toBeDefined();
    expect(keyframe(2)?.position).toEqual(before);
    expect(keyframe(0)?.handleOut).toBeUndefined();
    expect(keyframe(4)?.handleIn).toBeUndefined();
  });

  it('moves the other handle of the keyframe with it, on the line through the keyframe', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    await dragElement(screen.getAllByTestId('handle-out')[1] as HTMLElement);

    const at = keyframe(2);
    const position = at?.position as { x: number; y: number };
    const out = at?.handleOut as { x: number; y: number };
    const into = at?.handleIn as { x: number; y: number };
    expect(into).toBeDefined();
    // Collinear: the cross product of the two arms is nil, and they point opposite ways.
    const cross =
      (out.x - position.x) * (into.y - position.y) - (out.y - position.y) * (into.x - position.x);
    const dot =
      (out.x - position.x) * (into.x - position.x) + (out.y - position.y) * (into.y - position.y);
    expect(cross).toBeCloseTo(0, 6);
    expect(dot).toBeLessThan(0);
  });

  it('moves the handle alone while Shift is held, which makes a corner', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    const handle = screen.getAllByTestId('handle-out')[1] as HTMLElement;
    const held = { shiftKey: true, pointerId: 1 };
    fireEvent.pointerDown(handle, { ...held, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle, { ...held, clientX: 80, clientY: 60 });
    fireEvent.pointerUp(handle, { ...held, clientX: 80, clientY: 60 });

    expect(keyframe(2)?.handleOut).toBeDefined();
    expect(keyframe(2)?.handleIn).toBeUndefined();
  });

  it('writes the incoming handle on the keyframe the span ends on, and the outgoing one with it', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    await dragElement(screen.getAllByTestId('handle-in')[0] as HTMLElement);

    expect(keyframe(2)?.handleIn).toBeDefined();
    expect(keyframe(2)?.handleOut).toBeDefined();
  });

  it('leaves the end of a path alone: a keyframe with a single side has nothing to follow', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    await dragElement(screen.getAllByTestId('handle-out')[0] as HTMLElement);

    expect(keyframe(0)?.handleOut).toBeDefined();
    expect(keyframe(0)?.handleIn).toBeUndefined();
  });

  it('writes nothing for a press that does not move', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));
    const before = JSON.stringify(readProbe().play);

    await userEvent.click(screen.getAllByTestId('handle-out')[0] as HTMLElement);

    expect(JSON.stringify(readProbe().play)).toBe(before);
  });

  it('takes a stored handle back on a double click', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));
    await dragElement(screen.getAllByTestId('handle-out')[1] as HTMLElement);
    expect(keyframe(2)?.handleOut).toBeDefined();

    await userEvent.dblClick(screen.getAllByTestId('handle-out')[1] as HTMLElement);

    // Only the handle that was double clicked goes back; the other keeps what it was given.
    expect(keyframe(2)).not.toHaveProperty('handleOut');
    expect(keyframe(2)?.handleIn).toBeDefined();
  });

  it('leaves a handle of an inherited keyframe inert', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));
    await userEvent.click(screen.getByRole('button', { name: `select ${SWITCH}` }));
    await act(async () => {});

    const inert = handles().filter((handle) => handle.dataset['movable'] === 'false');
    expect(inert.length).toBeGreaterThan(0);
    const before = JSON.stringify(readProbe().play);

    await dragElement(inert[0] as HTMLElement);

    expect(JSON.stringify(readProbe().play)).toBe(before);
  });
});
