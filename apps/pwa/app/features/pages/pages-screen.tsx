import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import {
  CalendarArrowLeft,
  CalendarArrowRight,
  Check,
  Eye,
  FileX,
  GripVertical,
  type LucideIcon,
  NotebookPen,
  Pencil,
  Trash2,
} from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Form, Link, useNavigation, useSubmit } from 'react-router';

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
  applyPlacement,
  currentPlacement,
  descendantIds,
  moveEffects,
  type Placement,
  projectDrop,
} from './page-drop';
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

/** The width of one level of the tree in the list: it is also how far a sideways drag counts as one level. */
const INDENT_PX = 24;

/** A drag in progress: the page, the row it is over and how far it went sideways. */
type Drag = {
  activeId: string;
  overId: string;
  offsetX: number;
  /** How far the arrows left and right moved the page sideways in a keyboard drag. */
  shift: number;
};

/** The arrows go at most two levels either way: a page has 3 levels to choose from. */
const MAX_SHIFT_PX = 2 * INDENT_PX;

export function PagesScreen({ items, scopeLabels, canCreate, now, result }: PagesScreenProps) {
  const names = new Map(Object.entries(scopeLabels));
  const submit = useSubmit();
  const navigation = useNavigation();
  const [drag, setDrag] = useState<Drag | null>(null);
  // A move that changes the parent waits for a confirmation.
  const [pending, setPending] = useState<{ id: string; placement: Placement } | null>(null);

  // With the keyboard the arrows up and down pick the row (the sortable list does it), and the
  // arrows left and right pick the level: each press is one indent, which the screen adds to the
  // sideways drag of a pointer.
  const shiftRef = useRef(0);
  const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
    if (event.code !== 'ArrowRight' && event.code !== 'ArrowLeft') {
      return sortableKeyboardCoordinates(event, args);
    }
    event.preventDefault();
    const step = event.code === 'ArrowRight' ? INDENT_PX : -INDENT_PX;
    const shift = Math.min(Math.max(shiftRef.current + step, -MAX_SHIFT_PX), MAX_SHIFT_PX);
    shiftRef.current = shift;
    setDrag((current) => (current ? { ...current, shift } : current));
    return args.currentCoordinates;
  };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );

  // A click anywhere but on the handle of the page taken drops it where it is, like the space bar,
  // and lets go of it. A pointer drag is not concerned: its press began before it started.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    function dropOnClickOutside(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest('[aria-pressed="true"]')) return;
      const handle = document.activeElement as HTMLElement | null;
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
      // The library gives the focus back to the handle once the page is dropped, a frame later.
      requestAnimationFrame(() => requestAnimationFrame(() => handle?.blur()));
    }
    document.addEventListener('pointerdown', dropOnClickOutside, true);
    return () => document.removeEventListener('pointerdown', dropOnClickOutside, true);
  }, [dragging]);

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

  // The rows under the dragged page follow it and are not shown while it moves.
  const hidden = useMemo(
    () => (drag ? descendantIds(shown, drag.activeId) : new Set<string>()),
    [drag, shown],
  );
  const rows = shown.filter((item) => !hidden.has(item.id));
  const projection = drag
    ? projectDrop(shown, drag.activeId, drag.overId, drag.offsetX + drag.shift, INDENT_PX)
    : null;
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

  function onDragStart({ active }: DragStartEvent) {
    shiftRef.current = 0;
    setDrag({ activeId: String(active.id), overId: String(active.id), offsetX: 0, shift: 0 });
  }
  function onDragMove({ delta }: DragMoveEvent) {
    setDrag((current) => (current ? { ...current, offsetX: delta.x } : current));
  }
  function onDragOver({ over }: DragOverEvent) {
    if (over) setDrag((current) => (current ? { ...current, overId: String(over.id) } : current));
  }
  function onDragEnd({ active, over, delta }: DragEndEvent) {
    setDrag(null);
    if (!over) return;
    const id = String(active.id);
    const target = projectDrop(shown, id, String(over.id), delta.x + shiftRef.current, INDENT_PX);
    if (!target) return;
    const now = currentPlacement(shown, id);
    if (target.parentId === now.parentId && target.afterId === now.afterId) return;
    const placement = { parentId: target.parentId, afterId: target.afterId };
    if (target.parentId === now.parentId) send(id, placement);
    else setPending({ id, placement });
  }

  const effects = pending ? moveEffects(shown, pending.id, pending.placement) : null;

  return (
    <div className="grid gap-6">
      {/* Tells a keyboard drag which level the page would take. */}
      <p className="sr-only" aria-live="polite">
        {drag && projection
          ? `Niveau ${projection.depth}${
              projection.parentId ? `, sous « ${titleOf(projection.parentId)} »` : ', à la racine'
            }.`
          : ''}
      </p>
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
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={onDragStart}
          onDragMove={onDragMove}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDrag(null)}
          accessibility={{
            screenReaderInstructions: {
              draggable:
                'Pour déplacer une page, appuyez sur la barre d’espace, puis sur les flèches haut et bas pour changer sa place et sur les flèches gauche et droite pour changer son niveau, et de nouveau sur la barre d’espace pour la déposer. Échap annule.',
            },
            announcements: {
              onDragStart: ({ active }) => `Page « ${titleOf(active.id)} » prise.`,
              onDragOver: ({ active, over }) =>
                over
                  ? `Page « ${titleOf(active.id)} » au-dessus de « ${titleOf(over.id)} ».`
                  : undefined,
              onDragEnd: ({ active }) => `Page « ${titleOf(active.id)} » déposée.`,
              onDragCancel: ({ active }) => `Déplacement de « ${titleOf(active.id)} » annulé.`,
            },
          }}
        >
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
              <SortableContext
                items={rows.map((item) => item.id)}
                strategy={verticalListSortingStrategy}
              >
                {rows.map((item) => (
                  <PageRow
                    key={item.id}
                    item={item}
                    names={names}
                    now={now}
                    depth={drag?.activeId === item.id && projection ? projection.depth : item.depth}
                    folded={drag?.activeId === item.id ? hidden.size : 0}
                  />
                ))}
              </SortableContext>
            </TableBody>
          </Table>
        </DndContext>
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
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled: item.path === '' });
  const state = publicationState(item, now);
  const StateIcon = STATE_ICON[state];
  const window = publicationWindow(item);

  return (
    <TableRow
      ref={setNodeRef}
      // The page follows the pointer up and down only: sideways, the level changes instead.
      style={{
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition,
      }}
      className={
        isDragging
          ? 'relative z-10 [&>td]:bg-muted [&>td]:shadow-[inset_0_-2px_0_0_var(--color-brand)]'
          : undefined
      }
    >
      <TableCell>
        <div
          className="flex items-center gap-2"
          style={{ paddingLeft: `${(depth - 1) * (INDENT_PX / 16)}rem` }}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            ref={setActivatorNodeRef}
            className="cursor-grab touch-none disabled:opacity-15"
            disabled={item.path === ''}
            aria-label={`Déplacer la page ${item.title} par glisser-déposer`}
            {...attributes}
            {...listeners}
            onClick={(event) => {
              // A click that is not a drag (and not the click a key press makes, which has no
              // `detail`) takes the page for a keyboard drag, or drops it if it is already taken.
              if (event.detail === 0) return;
              event.currentTarget.focus();
              event.currentTarget.dispatchEvent(
                new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }),
              );
            }}
          >
            <GripVertical aria-hidden="true" />
          </Button>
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
