import { extentOf } from '@hoopers-club/core/plays/engine/index';
import { Eraser, Eye, FilePlus, GitBranch, Pencil } from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

import { FLOOR } from '../view/court';
import { HiddenEntitiesContextProvider } from '../view/hidden-entities-context-provider';
import { PlayCanvas } from '../view/play-canvas';
import { PlaybackContextProvider } from '../view/playback-context-provider';
import { PlaybackTransport } from '../view/playback-transport';
import { StepCaption } from '../view/step-caption';
import { usePlaybackContext } from '../view/use-playback-context';
import { ViewStateContext } from '../view/use-view-state-context';
import { ConfirmDelete } from './confirm-delete';
import { CourtEditLayer } from './court-edit-layer';
import { CreatePlayDialog } from './create-play-dialog';
import { EditableBranchTree } from './editable-branch-tree';
import { EditorTransport } from './editor-transport';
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
          {/* A column that may shrink below its content: the timeline is as wide as the play, and
              a track sized to it would push the whole page past the window. */}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <Toolbar />
            <TimeRegion />
            {mode === 'edit' && <SelectionActions />}
            <div
              className="relative aspect-video max-h-[70vh] min-h-[320px] w-full overflow-hidden rounded-lg ring-1 ring-foreground/10"
              style={{ background: FLOOR }}
            >
              <PlayCanvas extent={extentOf(play)} playName={play.name}>
                {mode === 'edit' && <CourtEditLayer onHint={setCourtHint} />}
              </PlayCanvas>
              {/* Outside the svg on purpose: its descendants are presentational. */}
              <StepCaption />
              {mode === 'edit' && courtHint !== null && (
                // Top right, clear of the step caption on the left. Polite: it explains a
                // gesture that changed nothing, it does not interrupt.
                <p
                  role="status"
                  className="pointer-events-none absolute top-2 right-2 rounded-md bg-background px-2 py-1 text-sm shadow-lg"
                >
                  {courtHint}
                </p>
              )}
            </div>
          </div>
        </HiddenEntitiesContextProvider>
      </PlaybackContextProvider>
    </ViewStateContext>
  );
}

/** What acts on the system as a whole: watching or authoring it, redrawing it, its variants. */
function Toolbar() {
  const { play, mode, setMode, clearPlay } = useEditorContext();
  const { selectBranch, seek } = usePlaybackContext();
  const [creating, setCreating] = useState({ opened: false, count: 0 });
  const [clearing, setClearing] = useState({ opened: false, count: 0 });
  const [branchesOpen, setBranchesOpen] = useState(false);
  const editing = mode === 'edit';

  const clear = () => {
    clearPlay();
    // Nothing remounts — it is the same system — so the branch on screen has to be put back by
    // hand, exactly as deleting the branch you are watching does. The variants are all gone.
    selectBranch(play.rootBranchId);
    seek(0);
    setClearing((c) => ({ ...c, opened: false }));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* One button, never two: the mode you are not in is the only one worth offering. */}
      <Button
        type="button"
        variant={editing ? 'default' : 'outline'}
        aria-keyshortcuts="Alt+Shift+E"
        onClick={() => setMode(editing ? 'play' : 'edit')}
      >
        {editing ? <Eye aria-hidden="true" /> : <Pencil aria-hidden="true" />}
        {editing ? 'Mode lecture' : 'Mode édition'}
      </Button>
      {editing && (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => setCreating((c) => ({ opened: true, count: c.count + 1 }))}
          >
            <FilePlus aria-hidden="true" />
            Nouveau dessin
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setClearing((c) => ({ opened: true, count: c.count + 1 }))}
          >
            <Eraser aria-hidden="true" />
            Vider
          </Button>
        </>
      )}
      {(play.branches.length > 1 || editing) && (
        <Popover open={branchesOpen} onOpenChange={setBranchesOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline">
              <GitBranch aria-hidden="true" />
              Variantes
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80">
            <EditableBranchTree play={play} onBranchSelected={() => setBranchesOpen(false)} />
          </PopoverContent>
        </Popover>
      )}
      <CreatePlayDialog
        key={`create-${creating.count}`}
        opened={creating.opened}
        onClose={() => setCreating((c) => ({ ...c, opened: false }))}
      />
      <ConfirmDelete
        key={`clear-${clearing.count}`}
        opened={clearing.opened}
        title="Vider le dessin ?"
        body="Tout ce qui est sur le terrain sera effacé : les joueurs, leurs déplacements, les étapes, les écrans et toutes les variantes. Le système garde son nom et son terrain."
        confirmLabel="Tout effacer"
        onConfirm={clear}
        onClose={() => setClearing((c) => ({ ...c, opened: false }))}
      />
    </div>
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
        <div className="flex items-center justify-end gap-2">
          <IssuesButton />
          <TimelineZoomControls />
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
