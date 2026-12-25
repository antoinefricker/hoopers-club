import { Eye, Pencil } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '~/components/ui/button';

import { useEditorContext } from './use-editor-context';

/**
 * Switches the drawing between watching it and authoring it. It lives in the header of the form,
 * with the other actions of the screen, and reads the mode from the editor context around it.
 */
export function ModeToggle(): ReactElement {
  const { mode, setMode } = useEditorContext();
  const editing = mode === 'edit';

  return (
    // One button, never two: the mode you are not in is the only one worth offering.
    <Button
      type="button"
      variant={editing ? 'default' : 'outline'}
      aria-keyshortcuts="Alt+Shift+E"
      onClick={() => setMode(editing ? 'play' : 'edit')}
    >
      {editing ? <Eye aria-hidden="true" /> : <Pencil aria-hidden="true" />}
      {editing ? 'Mode lecture' : 'Mode édition'}
    </Button>
  );
}
