import { Minus, Plus } from 'lucide-react';

import { Button } from '~/components/ui/button';

import { useTimelineViewportContext } from './use-timeline-viewport-context';

// Outlined like the other view controls: a zoom changes the view, not the play. Disabled at
// either end rather than hidden, so the row keeps its shape under the hand.
export function TimelineZoomControls() {
  const { canZoomIn, canZoomOut, zoomIn, zoomOut } = useTimelineViewportContext();

  return (
    <div className="flex justify-end gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Réduire l’échelle"
        disabled={!canZoomOut}
        onClick={zoomOut}
      >
        <Minus aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Agrandir l’échelle"
        disabled={!canZoomIn}
        onClick={zoomIn}
      >
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}
