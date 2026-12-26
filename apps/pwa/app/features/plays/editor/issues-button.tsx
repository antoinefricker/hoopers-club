import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

import { usePlaybackContext } from '../view/use-playback-context';
import { useEditorContext } from './use-editor-context';

/**
 * A message with its ids drawn as code. The engine puts an id between backticks (`idMark`), so
 * the odd pieces of the split are the ids and the even ones the words around them.
 */
function messageWithIds(message: string) {
  return message.split('`').map((piece, index) =>
    index % 2 === 1 ? (
      <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
        {piece}
      </code>
    ) : (
      piece
    ),
  );
}

/**
 * Lists what `validatePlay` found, in a menu under a button that says how many.
 *
 * Reports, never blocks: a play under construction is invalid by nature, so nothing here gates
 * editing or playback. A system with nothing to report has nothing to list, so the button is
 * disabled rather than opening an empty menu.
 */
export function IssuesButton() {
  const { issues, play, select } = useEditorContext();
  const { selectBranch, seek } = usePlaybackContext();
  const [opened, setOpened] = useState(false);
  // Derived, so a menu left open by the last problem being fixed closes with it rather than
  // reopening empty when the next one arrives.
  const shown = opened && issues.length > 0;
  const close = () => setOpened(false);

  return (
    <Popover open={shown} onOpenChange={setOpened}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Problèmes (${issues.length})`}
          disabled={issues.length === 0}
          className="relative"
        >
          <TriangleAlert aria-hidden="true" />
          {issues.length > 0 && (
            <span
              data-testid="issue-count"
              className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-medium text-white"
            >
              {issues.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[90vw]">
        <ol className="m-0 grid list-none gap-1 p-0">
          {issues.map((issue, index) => {
            const entityId = issue.entityId;
            const player = play.players.find((p) => p.id === entityId);
            // Most issues carry a branch id: jump there. Screen ids are left alone, since a
            // selection has no screen kind.
            const branch = play.branches.find((b) => b.id === entityId);

            return (
              <li key={`${issue.code}-${entityId ?? ''}-${index}`} className="flex gap-2 text-sm">
                {/* Drawn, not announced: the list is ordered, and the number would be read
                    into the name of the row. */}
                <span
                  aria-hidden="true"
                  className="min-w-5 shrink-0 text-right text-muted-foreground tabular-nums"
                >
                  {index + 1}.
                </span>
                {player !== undefined ? (
                  <button
                    type="button"
                    className="text-left underline-offset-2 hover:underline"
                    onClick={() => {
                      select({ kind: 'entity', entityId: player.id });
                      close();
                    }}
                  >
                    {messageWithIds(issue.message)}
                  </button>
                ) : branch !== undefined ? (
                  <button
                    type="button"
                    className="text-left underline-offset-2 hover:underline"
                    onClick={() => {
                      selectBranch(branch.id);
                      seek(0);
                      close();
                    }}
                  >
                    {messageWithIds(issue.message)}
                  </button>
                ) : (
                  <span>{messageWithIds(issue.message)}</span>
                )}
              </li>
            );
          })}
        </ol>
      </PopoverContent>
    </Popover>
  );
}
