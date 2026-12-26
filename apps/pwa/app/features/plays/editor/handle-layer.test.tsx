import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { resolveBranch } from '@hoopers-club/core/plays/engine/index';
import { act, screen } from '@testing-library/react';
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
    expect(keyframe(2)?.handleIn).toBeUndefined();
    expect(keyframe(2)?.position).toEqual(before);
    expect(keyframe(0)?.handleOut).toBeUndefined();
  });

  it('writes the incoming handle on the keyframe the span ends on', async () => {
    await mount();
    await userEvent.click(screen.getByRole('button', { name: `select ${P1}` }));

    await dragElement(screen.getAllByTestId('handle-in')[0] as HTMLElement);

    expect(keyframe(2)?.handleIn).toBeDefined();
    expect(keyframe(2)?.handleOut).toBeUndefined();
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

    expect(keyframe(2)).not.toHaveProperty('handleOut');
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
