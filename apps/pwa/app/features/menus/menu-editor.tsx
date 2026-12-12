import { BUILT_IN_ROUTES, MAX_ITEMS_PER_MENU } from '@hoopers-club/core/menus/rules';
import {
  type MenuForEditing,
  type MenuTarget,
  type PageChoice,
  type PageState,
  ROUTE_KEYS,
  type RouteKey,
} from '@hoopers-club/core/menus/types';
import {
  AppWindowIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderIcon,
  type LucideIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import {
  type FormEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Form, useNavigation } from 'react-router';

import { SortableTree, type SortableTreeLabels } from '~/components/sortable-tree/sortable-tree';
import { TreeDragHandle, useTreeRow } from '~/components/sortable-tree/tree-row';
import { INDENT_PX, useTreeDrag } from '~/components/sortable-tree/use-tree-drag';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';

import {
  canAddItem,
  type DraftItem,
  initialTreeState,
  type ItemProblems,
  MENU_TREE,
  problemsOf,
  toSaveInput,
  treeReducer,
  withDepth,
} from './tree-state';

/** What an action answers: a message to show, as a success or as an error. */
export type MenuActionData = { ok: boolean; message: string } | undefined;

type MenuEditorProps = {
  menu: MenuForEditing;
  /** What the action answers to the last save. */
  result: MenuActionData;
  /** Tells the host whether there are unsaved changes, so that it can guard against leaving. */
  onDirtyChange?(dirty: boolean): void;
};

const TARGET_TYPES = [
  { value: 'none', label: 'Titre sans lien' },
  { value: 'page', label: 'Page du site' },
  { value: 'url', label: 'Adresse externe' },
  { value: 'route', label: 'Page intégrée' },
] as const;

/** The icon of each type of link, shown on the item so that the types can be told apart at a glance. */
const TARGET_ICONS: Record<MenuTarget['type'], LucideIcon> = {
  none: FolderIcon,
  page: FileTextIcon,
  url: ExternalLinkIcon,
  route: AppWindowIcon,
};

/** The badge of a page that is not public: why the item is not shown on the site. */
const STATE_LABELS: Record<Exclude<PageState, 'ok'>, string> = {
  draft: 'Brouillon',
  withdrawn: 'Retirée',
  scheduled: 'Programmée',
  expired: 'Expirée',
  deleted: 'Page supprimée',
};

/** The default target when the type of an item changes. */
function emptyTarget(type: MenuTarget['type']): MenuTarget {
  switch (type) {
    case 'page':
      return { type: 'page', pageId: null };
    case 'url':
      return { type: 'url', url: '' };
    case 'route':
      return { type: 'route', route: ROUTE_KEYS[0] };
    default:
      return { type: 'none' };
  }
}

const pageLabel = (page: PageChoice) =>
  `${'— '.repeat(Math.max(0, page.depth - 1))}${page.title} (/${page.path})`;

/** A form field with its visible label, for the form of an item. */
function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

/** What is said to a screen reader while an item is dragged. */
const DRAG_LABELS: SortableTreeLabels = {
  instructions:
    'Pour déplacer un élément, appuyez sur la barre d’espace, puis sur les flèches haut et bas pour changer sa place et sur les flèches gauche et droite pour changer son niveau, et de nouveau sur la barre d’espace pour le déposer. Échap annule.',
  picked: (title) => `Élément « ${title} » pris.`,
  over: (title, overTitle) => `Élément « ${title} » au-dessus de « ${overTitle} ».`,
  dropped: (title) => `Élément « ${title} » déposé.`,
  cancelled: (title) => `Déplacement de « ${title} » annulé.`,
};

type ItemRowProps = {
  item: DraftItem;
  /** `2` for the second root item, `2.1` for its first child. */
  path: string;
  /** The level shown: the projected one while the item is dragged. */
  depth: number;
  /** How many children are folded under the item while it is moved. */
  folded: number;
  /** Whether the form of the item is open: it shows its title only otherwise. */
  expanded: boolean;
  onToggle(): void;
  pages: PageChoice[];
  problems: ItemProblems | undefined;
  dispatch(action: Parameters<typeof treeReducer>[1]): void;
};

/**
 * One item: a handle, its title, its state and the buttons to remove it and to edit it. The form
 * (label and target) is only shown once the item is opened with the edit button.
 */
function ItemRow({
  item,
  path,
  depth,
  folded,
  expanded,
  onToggle,
  pages,
  problems,
  dispatch,
}: ItemRowProps): ReactElement {
  const row = useTreeRow(item.id);
  const { target } = item;
  const page = target.type === 'page' ? pages.find((choice) => choice.id === target.pageId) : null;
  const pageState: PageState | null =
    target.type === 'page' ? (page ? page.state : 'deleted') : null;
  const name = item.label.trim() || `élément ${path}`;
  const TargetIcon = TARGET_ICONS[target.type];

  return (
    <li
      {...row.rowProps}
      aria-label={`Élément ${path} : ${name}`}
      // The level is a padding, not a margin: a margin would move the box of the item while it is
      // dragged, and the drag and drop library would make up for it by moving the item back.
      style={{ ...row.rowProps.style, paddingLeft: `${(depth - 1) * (INDENT_PX / 16)}rem` }}
      className={
        row.isDragging
          ? 'relative z-10 [&>div]:bg-muted [&>div]:shadow-[inset_0_-2px_0_0_var(--color-brand)]'
          : undefined
      }
    >
      <div className="grid gap-2 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <TreeDragHandle row={row} label={`Déplacer l’élément ${path}`} />
          <TargetIcon
            className="size-4 shrink-0 text-muted-foreground"
            role="img"
            aria-label={TARGET_TYPES.find((option) => option.value === target.type)?.label}
          />
          <span className="font-medium">{name}</span>
          {pageState && pageState !== 'ok' && (
            <Badge variant={pageState === 'deleted' ? 'destructive' : 'secondary'}>
              {STATE_LABELS[pageState]}
            </Badge>
          )}
          {/* The children folded away while the item is moved are counted. */}
          {folded > 0 && <span className="text-sm text-muted-foreground">(+ {folded})</span>}
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            className="ml-auto"
            aria-label={`Modifier l’élément ${path}`}
            aria-expanded={expanded}
            aria-controls={`item-form-${item.id}`}
            onClick={onToggle}
          >
            <PencilIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Supprimer l’élément ${path}`}
            onClick={() => dispatch({ type: 'remove', id: item.id })}
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        </div>

        {expanded && (
          <div id={`item-form-${item.id}`} className="flex flex-wrap items-start gap-3">
            <Field label="Libellé" htmlFor={`item-label-${item.id}`}>
              <Input
                id={`item-label-${item.id}`}
                aria-label={`Libellé de l’élément ${path}`}
                aria-invalid={problems?.label !== undefined}
                value={item.label}
                maxLength={120}
                className="w-56"
                onChange={(event) =>
                  dispatch({ type: 'update', id: item.id, label: event.target.value })
                }
              />
            </Field>
            <Field label="Type de lien" htmlFor={`item-type-${item.id}`}>
              <NativeSelect
                id={`item-type-${item.id}`}
                size="sm"
                aria-label={`Type de lien de l’élément ${path}`}
                value={target.type}
                onChange={(event) =>
                  dispatch({
                    type: 'update',
                    id: item.id,
                    target: emptyTarget(event.target.value as MenuTarget['type']),
                  })
                }
              >
                {TARGET_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>

            {target.type === 'page' && (
              <Field label="Page" htmlFor={`item-target-${item.id}`}>
                <NativeSelect
                  id={`item-target-${item.id}`}
                  size="sm"
                  aria-label={`Page de l’élément ${path}`}
                  aria-invalid={problems?.target !== undefined}
                  value={target.pageId && page ? target.pageId : ''}
                  onChange={(event) =>
                    dispatch({
                      type: 'update',
                      id: item.id,
                      target: { type: 'page', pageId: event.target.value || null },
                    })
                  }
                >
                  <option value="">Choisir une page…</option>
                  {pages.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {pageLabel(choice)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            {target.type === 'url' && (
              <Field label="Adresse" htmlFor={`item-target-${item.id}`}>
                <Input
                  id={`item-target-${item.id}`}
                  type="url"
                  aria-label={`Adresse de l’élément ${path}`}
                  aria-invalid={problems?.target !== undefined}
                  placeholder="https://exemple.fr"
                  value={target.url}
                  className="w-72"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) =>
                    dispatch({
                      type: 'update',
                      id: item.id,
                      target: { type: 'url', url: event.target.value },
                    })
                  }
                />
              </Field>
            )}
            {target.type === 'route' && (
              <Field label="Page intégrée" htmlFor={`item-target-${item.id}`}>
                <NativeSelect
                  id={`item-target-${item.id}`}
                  size="sm"
                  aria-label={`Page intégrée de l’élément ${path}`}
                  value={target.route}
                  onChange={(event) =>
                    dispatch({
                      type: 'update',
                      id: item.id,
                      target: { type: 'route', route: event.target.value as RouteKey },
                    })
                  }
                >
                  {ROUTE_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {BUILT_IN_ROUTES[key].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </div>
        )}

        {problems?.label && <p className="text-sm text-destructive">{problems.label}</p>}
        {problems?.target && <p className="text-sm text-destructive">{problems.target}</p>}
        {pageState && pageState !== 'ok' && !problems?.target && (
          <p className="text-sm text-muted-foreground">
            {pageState === 'deleted'
              ? 'Cette page n’existe plus : choisissez-en une autre ou supprimez l’élément.'
              : 'Cet élément n’est pas affiché sur le site tant que la page n’est pas publiée.'}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * The editor of one menu: a form with the tree of its items, edited on a local copy that a save
 * sends whole. Items are moved by dragging their handle, like the pages: up and down to place them,
 * sideways (or with the arrows left and right) to change their level. A bad item is flagged and the
 * form is not sent until it is fixed.
 */
export function MenuEditor({ menu, result, onDirtyChange }: MenuEditorProps): ReactElement {
  const [state, dispatch] = useReducer(treeReducer, menu, initialTreeState);
  const [attempted, setAttempted] = useState(false);
  const navigation = useNavigation();
  const saving = navigation.state === 'submitting';

  const reported = useRef(false);
  useEffect(() => {
    if (state.dirty === reported.current) return;
    reported.current = state.dirty;
    onDirtyChange?.(state.dirty);
  }, [state.dirty, onDirtyChange]);

  const problems = problemsOf(state.items);
  // The items whose form is open: all are closed at first, and a new item opens to be filled in.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const rows = useMemo(() => withDepth(state.items), [state.items]);
  const tree = useTreeDrag({
    items: rows,
    tree: MENU_TREE,
    onDrop: (id, placement) => dispatch({ type: 'reposition', id, ...placement }),
  });
  // `2` for the second root item, `2.1` for its first child: from the items, not from the drag.
  const paths = useMemo(() => {
    const found = new Map<string, string>();
    let root = 0;
    let child = 0;
    for (const row of rows) {
      if (row.depth === 1) {
        root += 1;
        child = 0;
        found.set(row.id, String(root));
      } else {
        child += 1;
        found.set(row.id, `${root}.${child}`);
      }
    }
    return found;
  }, [rows]);
  const titleOf = (id: string | number) =>
    rows.find((row) => row.id === id)?.label.trim() || `élément ${paths.get(String(id)) ?? ''}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    if (problems.size > 0) {
      event.preventDefault();
      setAttempted(true);
    }
  }

  return (
    <Form method="post" className="grid gap-4" onSubmit={submit} noValidate>
      <input type="hidden" name="menu" value={menu.key} />
      <input type="hidden" name="tree" value={JSON.stringify(toSaveInput(state))} />

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
      {attempted && problems.size > 0 && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            Corrigez les éléments signalés avant d’enregistrer le menu.
          </AlertDescription>
        </Alert>
      )}

      {state.items.length === 0 ? (
        <p className="text-muted-foreground">Ce menu est vide.</p>
      ) : (
        <SortableTree tree={tree} titleOf={titleOf} labels={DRAG_LABELS}>
          <ol aria-label="Éléments du menu" className="grid gap-3">
            {tree.rows.map((row) => (
              <ItemRow
                key={row.id}
                item={row}
                path={paths.get(row.id)!}
                depth={tree.depthOf(row)}
                folded={tree.foldedUnder(row.id)}
                expanded={expanded.has(row.id)}
                onToggle={() => toggle(row.id)}
                pages={menu.pages}
                problems={problems.get(row.id)}
                dispatch={dispatch}
              />
            ))}
          </ol>
        </SortableTree>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={!canAddItem(state)}
          onClick={() => {
            const id = crypto.randomUUID();
            dispatch({ type: 'add', id, label: 'Nouvel élément' });
            setExpanded((current) => new Set(current).add(id));
          }}
        >
          <PlusIcon aria-hidden="true" />
          Ajouter un élément
        </Button>
        <span className="text-sm text-muted-foreground">
          {state.items.length} sur {MAX_ITEMS_PER_MENU} éléments au plus
        </span>
        <Button type="submit" variant="accent" className="ml-auto" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </Form>
  );
}
