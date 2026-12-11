import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import {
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
import { type ComponentProps, type ReactNode, useMemo, useState } from 'react';
import { Form, Link, useNavigation, useSubmit } from 'react-router';

import { SortableTree, type SortableTreeLabels } from '~/components/sortable-tree/sortable-tree';
import { TreeDragHandle, useTreeRow } from '~/components/sortable-tree/tree-row';
import { INDENT_PX, useTreeDrag } from '~/components/sortable-tree/use-tree-drag';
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

import { applyPlacement, moveEffects, PAGE_TREE, type Placement } from './page-drop';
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

/** What is said to a screen reader while a page is dragged. */
const DRAG_LABELS: SortableTreeLabels = {
  instructions:
    'Pour déplacer une page, appuyez sur la barre d’espace, puis sur les flèches haut et bas pour changer sa place et sur les flèches gauche et droite pour changer son niveau, et de nouveau sur la barre d’espace pour la déposer. Échap annule.',
  picked: (title) => `Page « ${title} » prise.`,
  over: (title, overTitle) => `Page « ${title} » au-dessus de « ${overTitle} ».`,
  dropped: (title) => `Page « ${title} » déposée.`,
  cancelled: (title) => `Déplacement de « ${title} » annulé.`,
};

export function PagesScreen({ items, scopeLabels, canCreate, now, result }: PagesScreenProps) {
  const names = new Map(Object.entries(scopeLabels));
  const submit = useSubmit();
  const navigation = useNavigation();
  // A move that changes the parent waits for a confirmation.
  const [pending, setPending] = useState<{ id: string; placement: Placement } | null>(null);

  // While a move is saved the list already shows it; if the server refuses, the loader's order
  // comes back with the alert.
  const saving = navigation.formData?.get('intent') === 'reposition' ? navigation.formData : null;
  const shown = useMemo(
    () =>
      saving
        ? applyPlacement(items, String(saving.get('id')), {
            parentId: String(saving.get('parentId') ?? '') || null,
            afterId: String(saving.get('afterId') ?? '') || null,
          })
        : items,
    [items, saving],
  );

  const tree = useTreeDrag({
    items: shown,
    tree: PAGE_TREE,
    onDrop: (id, placement, current) => {
      if (placement.parentId === current.parentId) send(id, placement);
      else setPending({ id, placement });
    },
  });
  const titleOf = (id: string | number) => shown.find((item) => item.id === id)?.title ?? '';

  function send(id: string, placement: Placement) {
    submit(
      {
        intent: 'reposition',
        id,
        parentId: placement.parentId ?? '',
        afterId: placement.afterId ?? '',
      },
      { method: 'post' },
    );
  }

  const effects = pending ? moveEffects(shown, pending.id, pending.placement) : null;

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
        <SortableTree tree={tree} titleOf={titleOf} labels={DRAG_LABELS}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Titre</TableHead>
                <TableHead>État</TableHead>
                <TableHead className="w-[180px]">Visible par</TableHead>
                <TableHead className="w-[180px]">Périmètre</TableHead>
                <TableHead className="w-px text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tree.rows.map((item) => (
                <PageRow
                  key={item.id}
                  item={item}
                  names={names}
                  now={now}
                  depth={tree.depthOf(item)}
                  folded={tree.foldedUnder(item.id)}
                />
              ))}
            </TableBody>
          </Table>
        </SortableTree>
      )}

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          {pending && effects && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Déplacer la page « {titleOf(pending.id)} » ?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="grid gap-2">
                    <p>
                      Son adresse passe de <code>{publicPath(effects.from)}</code> à{' '}
                      <code>{publicPath(effects.to)}</code>, comme celle de ses sous-pages.
                    </p>
                    {effects.redirects && (
                      <p>Les anciennes adresses redirigent vers les nouvelles.</p>
                    )}
                    {effects.scopeChanges && <p>Le périmètre hérité de cette page va changer.</p>}
                    {effects.audienceChanges && <p>L’audience héritée de cette page va changer.</p>}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
                <AlertDialogAction
                  type="button"
                  onClick={() => {
                    send(pending.id, pending.placement);
                    setPending(null);
                  }}
                >
                  Déplacer la page
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PageRow({
  item,
  names,
  now,
  depth,
  folded,
}: {
  item: PageTreeItem;
  names: ReadonlyMap<string, string>;
  now: Date;
  /** The level shown: the projected one while the page is dragged. */
  depth: number;
  /** How many sub-pages are folded under the page while it is moved. */
  folded: number;
}) {
  // The home page stays where it is: its handle is there but off.
  const row = useTreeRow(item.id, { disabled: item.path === '' });
  const state = publicationState(item, now);
  const StateIcon = STATE_ICON[state];
  const window = publicationWindow(item);

  return (
    <TableRow
      {...row.rowProps}
      className={
        row.isDragging
          ? 'relative z-10 [&>td]:bg-muted [&>td]:shadow-[inset_0_-2px_0_0_var(--color-brand)]'
          : undefined
      }
    >
      <TableCell>
        <div
          className="flex items-center gap-2"
          style={{ paddingLeft: `${(depth - 1) * (INDENT_PX / 16)}rem` }}
        >
          <TreeDragHandle
            row={row}
            disabled={item.path === ''}
            label={`Déplacer la page ${item.title} par glisser-déposer`}
          />
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="font-medium">{item.title}</span>
              </TooltipTrigger>
              <TooltipContent>{publicPath(item.path)}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          {/* The sub-pages folded away while the page is moved are counted. */}
          {folded > 0 && <span className="text-sm text-muted-foreground">(+ {folded})</span>}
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
      <TableCell className="w-px">
        <div className="flex justify-end gap-2">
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
