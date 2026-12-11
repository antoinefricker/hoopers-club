import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import {
  ArrowDown,
  ArrowUp,
  CalendarArrowLeft,
  CalendarArrowRight,
  Check,
  Eye,
  FileX,
  type LucideIcon,
  NotebookPen,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Form, Link } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';

import {
  audienceLabel,
  PUBLICATION_STATE_LABELS,
  type PublicationState,
  publicationState,
  publicationWindow,
  scopeLabel,
} from './publication';

/** What an action answers: a message to show, as a success or as an error. */
export type PagesActionData = { ok: boolean; message: string } | undefined;

type PagesScreenProps = {
  items: PageTreeItem[];
  /** The names of the scopes, by id. */
  scopeLabels: Record<string, string>;
  /** Whether the person may create a page at all (anywhere they can edit). */
  canCreate: boolean;
  /** The time the list was built at: the "Programmée" and "Expirée" states depend on it. */
  now: Date;
  result: PagesActionData;
};

/** Green for what is online, yellow for what is not online yet, red for what is no longer online. */
export const BADGE_VARIANT: Record<PublicationState, ComponentProps<typeof Badge>['variant']> = {
  published: 'success',
  scheduled: 'warning',
  draft: 'warning',
  withdrawn: 'destructive',
  expired: 'destructive',
};

/** The icon of each state, so that the states of the same color are told apart. */
export const STATE_ICON: Record<PublicationState, LucideIcon> = {
  published: Check,
  draft: NotebookPen,
  withdrawn: FileX,
  scheduled: CalendarArrowRight,
  expired: CalendarArrowLeft,
};

/** The public address of a page: the home page is `/`. */
const publicPath = (path: string) => `/${path}`;

export function PagesScreen({ items, scopeLabels, canCreate, now, result }: PagesScreenProps) {
  const names = new Map(Object.entries(scopeLabels));

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">Pages</h1>
        {canCreate && (
          <Button asChild variant="accent">
            <Link to="/admin/pages/nouvelle">Nouvelle page</Link>
          </Button>
        )}
      </div>

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}

      {items.length === 0 ? (
        <p>Aucune page pour le moment.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Titre</TableHead>
              <TableHead>État</TableHead>
              <TableHead>Visible par</TableHead>
              <TableHead>Périmètre</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <PageRow key={item.id} item={item} names={names} now={now} />
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function PageRow({
  item,
  names,
  now,
}: {
  item: PageTreeItem;
  names: ReadonlyMap<string, string>;
  now: Date;
}) {
  const state = publicationState(item, now);
  const StateIcon = STATE_ICON[state];
  const window = publicationWindow(item);

  return (
    <TableRow>
      <TableCell>
        <div
          className="flex items-center gap-2"
          style={{ paddingLeft: `${(item.depth - 1) * 1.5}rem` }}
        >
          <MoveButton item={item} direction="up" />
          <MoveButton item={item} direction="down" />
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="font-medium">{item.title}</span>
              </TooltipTrigger>
              <TooltipContent>{publicPath(item.path)}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </TableCell>
      <TableCell>
        {/* A published page is the normal case: only the other states get a badge. */}
        {state !== 'published' && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant={BADGE_VARIANT[state]}>
                  <StateIcon aria-hidden="true" />
                  {PUBLICATION_STATE_LABELS[state]}
                </Badge>
              </TooltipTrigger>
              {window && <TooltipContent>{window}</TooltipContent>}
            </Tooltip>
          </TooltipProvider>
        )}
      </TableCell>
      <TableCell>
        <Inheritable inherited={item.minRole === null && item.depth > 1}>
          {audienceLabel(item.effective.minRole)}
        </Inheritable>
      </TableCell>
      <TableCell>
        {item.effective.scopeId !== null && (
          <Inheritable inherited={item.scopeMode === 'inherit' && item.depth > 1}>
            {scopeLabel(item.effective.scopeId, names)}
          </Inheritable>
        )}
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline" size="icon-sm">
            <Link
              to={`/admin/pages/${item.id}`}
              title="Modifier"
              aria-label={`Modifier la page ${item.title}`}
            >
              <Pencil aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="icon-sm">
            <Link to={publicPath(item.path)} title="Voir" aria-label={`Voir la page ${item.title}`}>
              <Eye aria-hidden="true" />
            </Link>
          </Button>
          {item.canDelete && <DeleteDialog item={item} />}
        </div>
      </TableCell>
    </TableRow>
  );
}

/** A value the page takes from its parent is shown in italic and dimmed, with an "(hérité)" mark. */
function Inheritable({ inherited, children }: { inherited: boolean; children: ReactNode }) {
  if (!inherited) return <>{children}</>;
  return (
    <span className="italic opacity-70">
      {children}
      <span className="text-xs"> (hérité)</span>
    </span>
  );
}

function MoveButton({ item, direction }: { item: PageTreeItem; direction: 'up' | 'down' }) {
  const enabled = item.path !== '' && (direction === 'up' ? item.canMoveUp : item.canMoveDown);
  const label = direction === 'up' ? 'Monter' : 'Descendre';
  const icon =
    direction === 'up' ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />;
  // A move that is not possible stays visible but disabled, so the rows stay aligned.
  if (!enabled) {
    return (
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="disabled:opacity-15"
        disabled
        aria-label={`${label} la page ${item.title}`}
      >
        {icon}
      </Button>
    );
  }
  return (
    <Form method="post">
      <input type="hidden" name="intent" value="move" />
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="direction" value={direction} />
      <Button
        type="submit"
        variant="outline"
        size="icon-sm"
        title={label}
        aria-label={`${label} la page ${item.title}`}
      >
        {icon}
      </Button>
    </Form>
  );
}

function DeleteDialog({ item }: { item: PageTreeItem }) {
  if (item.hasChildren) {
    // `aria-disabled` rather than `disabled`: the button keeps the pointer and the focus, which
    // the tooltip needs.
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="destructive"
              size="icon-sm"
              aria-disabled="true"
              className="cursor-not-allowed opacity-50"
              aria-label={`Supprimer la page ${item.title}`}
              onClick={(event) => event.preventDefault()}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Cette page a des sous-pages : supprimez-les d’abord.</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Supprimer"
          aria-label={`Supprimer la page ${item.title}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={item.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer la page « {item.title} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive : la page, sa mise en page et ses anciennes adresses sont
              supprimées.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button type="submit" variant="destructive">
                Supprimer la page
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
