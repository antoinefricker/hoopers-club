import type { BranchId, Play } from '@hoopers-club/core/plays/engine/index';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useEffect, useMemo } from 'react';

import { HiddenEntitiesContextProvider } from '../../view/hidden-entities-context-provider';
import { PlaybackContextProvider } from '../../view/playback-context-provider';
import { usePlaybackContext } from '../../view/use-playback-context';
import { ViewStateContext } from '../../view/use-view-state-context';
import { ActionsMenu } from '../actions-menu';
import { EditorContextProvider } from '../editor-context-provider';
import { ModeToggle } from '../mode-toggle';
import { TimelineViewportContextProvider } from '../timeline-viewport-context-provider';
import { useEditorContext } from '../use-editor-context';

// Mirrors the Play the editor currently holds into the DOM, so a test can assert on the model
// rather than on pixels. Gestures over SVG do not produce geometry in jsdom, so what a drag
// WROTE is the only thing worth asserting about it.
function PlayProbe() {
  const { play, mode, selection } = useEditorContext();

  return <output data-testid="probe">{JSON.stringify({ play, mode, selection })}</output>;
}

type Probed = {
  play: Play;
  mode: 'play' | 'edit';
  selection: unknown;
};

export function readProbe(): Probed {
  const text = screen.getByTestId('probe').textContent ?? '{}';

  return JSON.parse(text) as Probed;
}

export function trackOf(play: Play, branchId: BranchId, entityId: string): { t: number }[] {
  return (
    play.branches.find((b) => b.id === branchId)?.tracks[
      entityId as keyof Play['branches'][number]['tracks']
    ] ?? []
  );
}

type Options = {
  /**
   * Wrap the children in a `PlaybackContextProvider`. Pass `false` when the children bring their
   * own: a nested provider would silently shadow the outer clock.
   */
  wrapPlayback?: boolean;
  /** Starts in this mode; the editor starts watching. */
  mode?: 'play' | 'edit';
};

// The view state the court and the clock read, which the editor itself provides in the app.
function ViewState({ children }: { children: ReactNode }) {
  const { mode, selection } = useEditorContext();
  const value = useMemo(
    () => ({ editing: mode === 'edit', selectedEntityId: selection?.entityId }),
    [mode, selection?.entityId],
  );

  return <ViewStateContext value={value}>{children}</ViewStateContext>;
}

function StartMode({ mode }: { mode: 'play' | 'edit' }) {
  const { setMode } = useEditorContext();
  useEffect(() => setMode(mode), [mode, setMode]);

  return null;
}

// The app mounts the viewport around the whole time region, so anything that positions by pixels
// can read the scale; the harness does the same, sized to the playback's own duration.
function Viewport({ children }: { children: ReactNode }) {
  const { timeline, currentTimeRef } = usePlaybackContext();

  return (
    <TimelineViewportContextProvider duration={timeline.duration} playheadTimeRef={currentTimeRef}>
      {children}
    </TimelineViewportContextProvider>
  );
}

export function renderEditor(
  initialPlay: Play,
  children: ReactNode,
  { wrapPlayback = true, mode = 'play' }: Options = {},
) {
  return render(
    <EditorContextProvider initialPlay={initialPlay}>
      <StartMode mode={mode} />
      {/* In the app the mode switch and the actions menu are in the form header, outside the editor. */}
      <ModeToggle />
      <ActionsMenu />
      <ViewState>
        <HiddenEntitiesContextProvider>
          {wrapPlayback ? (
            <PlaybackContextProvider play={initialPlay}>
              <Viewport>{children}</Viewport>
              <PlayProbe />
            </PlaybackContextProvider>
          ) : (
            <>
              {children}
              <PlayProbe />
            </>
          )}
        </HiddenEntitiesContextProvider>
      </ViewState>
    </EditorContextProvider>,
  );
}

/**
 * Feeds the playback provider the editor's LIVE play rather than the one it started with, as the
 * app does. Without it the view is frozen at `initialPlay`: a commit reaches the model but the
 * component still renders the old times, so a second gesture counts from a stale starting point.
 * Use it with `wrapPlayback: false`, which leaves this the only provider.
 */
export function LivePlayback({ children }: { children: ReactNode }) {
  const { play } = useEditorContext();

  return (
    <PlaybackContextProvider play={play}>
      <Viewport>{children}</Viewport>
    </PlaybackContextProvider>
  );
}

/** A button that selects a branch through the playback context, as the branch tree does. */
export function SelectBranch({ branchId }: { branchId: BranchId }) {
  const { selectBranch } = usePlaybackContext();

  return (
    <button type="button" onClick={() => selectBranch(branchId)}>
      select {branchId}
    </button>
  );
}

/** A button that seeks the shared clock. */
export function SeekTo({ t }: { t: number }) {
  const { seek } = usePlaybackContext();

  return (
    <button type="button" onClick={() => seek(t)}>
      seek {t}
    </button>
  );
}

const MOVES = [
  { clientX: 50, clientY: 50 },
  { clientX: 80, clientY: 60 },
  { clientX: 120, clientY: 90 },
];

/** Press on an element, move three times, release. Three moves is deliberate: see the commit rule. */
export async function dragElement(element: HTMLElement) {
  const user = userEvent.setup();

  await user.pointer([
    { keys: '[MouseLeft>]', target: element },
    ...MOVES.map((coords) => ({ target: element, coords })),
    { keys: '[/MouseLeft]', target: element },
  ]);
}

/** Drag an edit token on the court by entity id (a player id, or `ball`). */
export const dragToken = (entityId: string) =>
  dragElement(screen.getByTestId(`edit-token-${entityId}`));

/** Drag a timeline marker, found by its test id. */
export const dragMarker = (testId: string) => dragElement(screen.getByTestId(testId));

const pickMode = async (name: string) => userEvent.click(screen.getByRole('button', { name }));

export const enterEditMode = () => pickMode('Mode édition');
export const leaveEditMode = () => pickMode('Mode lecture');

/**
 * The branch tree lives behind the « Variantes » button, so a test that touches a branch opens it
 * first. Idempotent: picking a branch closes the popover, and the next call reopens it.
 */
export async function branchMenu() {
  const trigger = screen.getByRole('button', { name: 'Variantes' });
  if (trigger.getAttribute('aria-expanded') !== 'true') await userEvent.click(trigger);

  return within(await screen.findByRole('navigation', { name: 'Variantes du système' }));
}

/** A button inside the branch tree — a branch itself, or one of its fork and delete actions. */
export async function branchButton(name: string) {
  return (await branchMenu()).getByRole('button', { name });
}

/** A token of the variant breadcrumb: it moves the playhead to where that variant departs. */
export async function breadcrumbButton(name: string) {
  const nav = await screen.findByRole('navigation', { name: 'Variante affichée' });

  return within(nav).getByRole('button', { name });
}
