import { extentOf } from '@hoopers-club/core/plays/engine/index';
import { Split } from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

import { BranchBreadcrumb } from '../view/branch-breadcrumb';
import { FLOOR } from '../view/court';
import { CourtDisplayControls } from '../view/court-display-controls';
import { HiddenEntitiesContextProvider } from '../view/hidden-entities-context-provider';
import { PathDisplayContextProvider } from '../view/path-display-context-provider';
import { PlayCanvas } from '../view/play-canvas';
import { PlaybackContextProvider } from '../view/playback-context-provider';
import { PlaybackTransport } from '../view/playback-transport';
import { StepCaption } from '../view/step-caption';
import { usePlaybackContext } from '../view/use-playback-context';
import { ViewStateContext } from '../view/use-view-state-context';
import { CourtEditLayer } from './court-edit-layer';
import { EditableBranchTree } from './editable-branch-tree';
import { EditorTransport } from './editor-transport';
import { HandleLayer } from './handle-layer';
import { IssuesButton } from './issues-button';
import { SelectionActions } from './selection-actions';
import { TimeGrid } from './time-grid';
import { TimeSurface } from './time-surface';
import { Timeline } from './timeline';
import { TimelineViewportContextProvider } from './timeline-viewport-context-provider';
import { TimelineZoomControls } from './timeline-zoom-controls';
import { useEditorContext } from './use-editor-context';
import { useModeShortcut } from './use-mode-shortcut';

/**
 * The drawing of a system: its court, its variants and its timeline. It reads and writes the
 * play held by the `EditorContextProvider` around it and saves nothing itself: the form around
 * it posts the document with the rest of the fields.
 */
export function PlayEditor(): ReactElement {
  const { play, mode, selection } = useEditorContext();
  // Why the last gesture on the court was refused. The court is an svg, so its edit layer reports
  // the words and they are drawn here, over the floor.
  const [courtHint, setCourtHint] = useState<string | null>(null);
  useModeShortcut();
  const view = useMemo(
    () => ({ editing: mode === 'edit', selectedEntityId: selection?.entityId }),
    [mode, selection?.entityId],
  );

  return (
    <ViewStateContext value={view}>
      {/* A fresh play id remounts the playback, so the clock and the branch on screen cannot
          outlive the drawing they pointed into. */}
      <PlaybackContextProvider key={play.id} play={play}>
        <HiddenEntitiesContextProvider>
          <PathDisplayContextProvider>
            {/* A column that may shrink below its content: the timeline is as wide as the play, and
              a track sized to it would push the whole page past the window. */}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
              {/* Editing, the variants button is in the row of the timeline's controls. */}
              {mode !== 'edit' && <Toolbar />}
              <TimeRegion />
              {mode === 'edit' && <SelectionActions />}
              <div
                className="relative aspect-video max-h-[70vh] min-h-[320px] w-full overflow-hidden rounded-lg ring-1 ring-foreground/10"
                style={{ background: FLOOR }}
              >
                <PlayCanvas extent={extentOf(play)} playName={play.name}>
                  {mode === 'edit' && <CourtEditLayer onHint={setCourtHint} />}
                  {/* After the edit layer, so a handle over a token takes the press. */}
                  {mode === 'edit' && <HandleLayer />}
                </PlayCanvas>
                {/* Outside the svg on purpose: its descendants are presentational. */}
                <StepCaption />
                <CourtDisplayControls />
                {mode === 'edit' && courtHint !== null && (
                  // Top right, clear of the step caption on the left and of the display controls on the right. Polite: it explains a
                  // gesture that changed nothing, it does not interrupt.
                  <p
                    role="status"
                    className="pointer-events-none absolute top-2 right-24 rounded-md bg-background px-2 py-1 text-sm shadow-lg"
                  >
                    {courtHint}
                  </p>
                )}
              </div>
            </div>
          </PathDisplayContextProvider>
        </HiddenEntitiesContextProvider>
      </PlaybackContextProvider>
    </ViewStateContext>
  );
}

/** Reading, the variants button has a row of its own above the timeline. */
function Toolbar() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <VariantsControls />
    </div>
  );
}

/** The variants button and, beside it, the path from the base to the variant on screen. */
function VariantsControls() {
  const { play, mode } = useEditorContext();

  if (play.branches.length <= 1 && mode !== 'edit') return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <VariantsButton />
      <BranchBreadcrumb play={play} />
    </div>
  );
}

/**
 * The variants of the system, in a popover. Shown when there is more than one to pick from, and
 * always in the editor, where it is also how a variant is added. The mode switch and the reset are
 * in the form header.
 */
function VariantsButton() {
  const { play, mode } = useEditorContext();
  const [branchesOpen, setBranchesOpen] = useState(false);

  if (play.branches.length <= 1 && mode !== 'edit') return null;

  return (
    <Popover open={branchesOpen} onOpenChange={setBranchesOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline">
          <Split aria-hidden="true" />
          Variantes
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[600px] max-w-[calc(100vw-2rem)]">
        <EditableBranchTree play={play} onBranchSelected={() => setBranchesOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

// Inside the playback provider, since the viewport's width follows the resolved timeline's
// duration. Mounted in both modes: the transport sits in it either way. The zoom level resets
// whenever this mounts, which is what keeps it to one editor session.
function TimeRegion() {
  const { mode } = useEditorContext();
  const { timeline, currentTimeRef } = usePlaybackContext();
  const editing = mode === 'edit';

  return (
    <TimelineViewportContextProvider duration={timeline.duration} playheadTimeRef={currentTimeRef}>
      {/* A row of its own, outside the box the grid fills: the grid's lines are measured from the
          transport's top, so a row inside it would have them running behind the buttons. */}
      {editing && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <VariantsControls />
          <div className="flex items-center gap-2">
            <IssuesButton />
            <TimelineZoomControls />
          </div>
        </div>
      )}
      <TimeSurface>
        {editing && <TimeGrid />}
        {/* Above the grid. */}
        <div className="flex min-h-0 flex-col gap-2" style={{ position: 'relative', zIndex: 1 }}>
          {editing ? <EditorTransport /> : <PlaybackTransport />}
          {editing && <Timeline />}
        </div>
      </TimeSurface>
    </TimelineViewportContextProvider>
  );
}
