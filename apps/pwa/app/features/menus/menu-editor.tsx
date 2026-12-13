import { BUILT_IN_ROUTES, MAX_ITEMS_PER_MENU } from '@hoopers-club/core/menus/rules';
import {
  type MenuForEditing,
  type MenuTarget,
  type PageChoice,
  type PageState,
  type PostChoice,
  ROUTE_KEYS,
  type RouteKey,
} from '@hoopers-club/core/menus/types';
import {
  AppWindowIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FileXIcon,
  FolderIcon,
  type LucideIcon,
  NewspaperIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import {
  type FormEvent,
  type ReactElement,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Form, useNavigation } from 'react-router';
import { toast } from 'sonner';

import { SortableTree, type SortableTreeLabels } from '~/components/sortable-tree/sortable-tree';
import { TreeDragHandle, useTreeRow } from '~/components/sortable-tree/tree-row';
import { INDENT_PX, useTreeDrag } from '~/components/sortable-tree/use-tree-drag';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { NativeSelect } from '~/components/ui/native-select';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { TOAST_DURATION } from '~/components/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';

import type { PublicationState } from '../pages/publication';
import { PublicationBadge } from '../pages/publication-badge';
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
  /** Tells the host whether there are unsaved changes, so that it can guard against leaving. */
  onDirtyChange?(dirty: boolean): void;
};

const TARGET_TYPES = [
  { value: 'none', label: 'Titre sans lien' },
  { value: 'page', label: 'Page du site' },
  { value: 'post', label: 'Article' },
  { value: 'url', label: 'Adresse externe' },
  { value: 'route', label: 'Page intégrée' },
] as const;

/** The icon of each type of link, shown on the item so that the types can be told apart at a glance. */
const TARGET_ICONS: Record<MenuTarget['type'], LucideIcon> = {
  none: FolderIcon,
  page: FileTextIcon,
  post: NewspaperIcon,
  url: ExternalLinkIcon,
  route: AppWindowIcon,
};

/** The publication state of each page that is not public: what the badge tells. */
const PUBLICATION_OF_PAGE: Record<
  Exclude<PageState, 'ok' | 'deleted'>,
  Exclude<PublicationState, 'published'>
> = {
  draft: 'draft',
  withdrawn: 'withdrawn',
  scheduled: 'scheduled',
  expired: 'expired',
};

/**
 * The publication status of the page an item points to, as a compact badge. Nothing is shown for an
 * item that does not point to a page, nor for a public page: only what keeps an item off the site.
 */
function StatusBadge({
  state,
  deletedLabel,
}: {
  state: PageState | null;
  deletedLabel: string;
}): ReactElement | null {
  if (state === null || state === 'ok') return null;
  if (state === 'deleted') {
    return (
      <Badge variant="destructive" title={deletedLabel} className="size-6 px-0">
        <FileXIcon aria-hidden="true" />
        <span className="sr-only">{deletedLabel}</span>
      </Badge>
    );
  }
  return <PublicationBadge compact state={PUBLICATION_OF_PAGE[state]} />;
}

/** The default target when the type of an item changes. */
function emptyTarget(type: MenuTarget['type']): MenuTarget {
  switch (type) {
    case 'page':
      return { type: 'page', pageId: null };
    case 'post':
      return { type: 'post', postId: null };
    case 'url':
      return { type: 'url', url: '' };
    case 'route':
      return { type: 'route', route: ROUTE_KEYS[0] };
    default:
      return { type: 'none' };
  }
}

const postLabel = (post: PostChoice) => `${post.title} (/blog/${post.slug})`;

const pageLabel = (page: PageChoice) =>
  `${'— '.repeat(Math.max(0, page.depth - 1))}${page.title} (/${page.path})`;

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
  /** Whether the item is being edited: its cells show fields, and its title and link otherwise. */
  expanded: boolean;
  onToggle(): void;
  pages: PageChoice[];
  posts: PostChoice[];
  problems: ItemProblems | undefined;
  dispatch(action: Parameters<typeof treeReducer>[1]): void;
};

/** What a link points to, in words: the title of the page, the address, or the built-in page. */
function targetSummary(
  target: MenuTarget,
  page: PageChoice | null | undefined,
  post: PostChoice | null | undefined,
): string {
  switch (target.type) {
    case 'page':
      return page ? page.title : '';
    case 'post':
      return post ? post.title : '';
    case 'url':
      return target.url;
    case 'route':
      return BUILT_IN_ROUTES[target.route].label;
    default:
      return '';
  }
}

/**
 * One item, as a row of the table: its title with a handle, the type of its link, what it points
 * to and the buttons to edit and to remove it. The cells show text until the item is edited with
 * the pencil button, then the same cells show the fields, under the title of their column.
 */
function ItemRow({
  item,
  path,
  depth,
  folded,
  expanded,
  onToggle,
  pages,
  posts,
  problems,
  dispatch,
}: ItemRowProps): ReactElement {
  const row = useTreeRow(item.id);
  const { target } = item;
  const page = target.type === 'page' ? pages.find((choice) => choice.id === target.pageId) : null;
  const post = target.type === 'post' ? posts.find((choice) => choice.id === target.postId) : null;
  const pageState: PageState | null =
    target.type === 'page'
      ? page
        ? page.state
        : 'deleted'
      : target.type === 'post'
        ? post
          ? post.state
          : 'deleted'
        : null;
  const name = item.label.trim() || `élément ${path}`;
  const TargetIcon = TARGET_ICONS[target.type];
  const typeLabel = TARGET_TYPES.find((option) => option.value === target.type)?.label;

  return (
    <TableRow
      {...row.rowProps}
      aria-label={`Élément ${path} : ${name}`}
      className={
        row.isDragging
          ? 'relative z-10 [&>td]:bg-muted [&>td]:shadow-[inset_0_-2px_0_0_var(--color-brand)]'
          : undefined
      }
    >
      <TableCell className="align-top">
        <div className="grid gap-1">
          <div
            className="flex items-center gap-2"
            style={{ paddingLeft: `${(depth - 1) * (INDENT_PX / 16)}rem` }}
          >
            <TreeDragHandle row={row} label={`Déplacer l’élément ${path}`} />
            {expanded ? (
              <Input
                aria-label={`Libellé de l’élément ${path}`}
                aria-invalid={problems?.label !== undefined}
                value={item.label}
                maxLength={120}
                className="min-w-0"
                onChange={(event) =>
                  dispatch({ type: 'update', id: item.id, label: event.target.value })
                }
              />
            ) : (
              <span className="font-medium break-words">{name}</span>
            )}
            {/* The children folded away while the item is moved are counted. */}
            {folded > 0 && <span className="text-sm text-muted-foreground">(+ {folded})</span>}
          </div>
          {problems?.label && <p className="text-sm text-destructive">{problems.label}</p>}
        </div>
      </TableCell>

      <TableCell className="w-[30px] max-w-[30px] min-w-[30px] px-0 align-top">
        <div className="flex justify-center">
          <StatusBadge
            state={pageState}
            deletedLabel={target.type === 'post' ? 'Article supprimé' : 'Page supprimée'}
          />
        </div>
      </TableCell>

      <TableCell className="align-top">
        {expanded ? (
          <Select
            value={target.type}
            onValueChange={(value) =>
              dispatch({
                type: 'update',
                id: item.id,
                target: emptyTarget(value as MenuTarget['type']),
              })
            }
          >
            <SelectTrigger
              size="sm"
              className="w-full"
              aria-label={`Type de lien de l’élément ${path}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectGroup>
                {TARGET_TYPES.map((option) => {
                  const OptionIcon = TARGET_ICONS[option.value];
                  return (
                    <SelectItem key={option.value} value={option.value}>
                      <OptionIcon aria-hidden="true" className="text-muted-foreground" />
                      {option.label}
                    </SelectItem>
                  );
                })}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : (
          <span className="flex items-center gap-2">
            <TargetIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            {typeLabel}
          </span>
        )}
      </TableCell>

      <TableCell className="align-top">
        <div className="grid gap-1">
          {expanded && target.type === 'page' && (
            <NativeSelect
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
          )}
          {expanded && target.type === 'post' && (
            <NativeSelect
              size="sm"
              aria-label={`Article de l’élément ${path}`}
              aria-invalid={problems?.target !== undefined}
              value={target.postId && post ? target.postId : ''}
              onChange={(event) =>
                dispatch({
                  type: 'update',
                  id: item.id,
                  target: { type: 'post', postId: event.target.value || null },
                })
              }
            >
              <option value="">Choisir un article…</option>
              {posts.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {postLabel(choice)}
                </option>
              ))}
            </NativeSelect>
          )}
          {expanded && target.type === 'url' && (
            <Input
              type="url"
              aria-label={`Adresse de l’élément ${path}`}
              aria-invalid={problems?.target !== undefined}
              placeholder="https://exemple.fr"
              value={target.url}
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
          )}
          {expanded && target.type === 'route' && (
            <NativeSelect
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
          )}
          {!expanded && <span className="break-all">{targetSummary(target, page, post)}</span>}
          {problems?.target && <p className="text-sm text-destructive">{problems.target}</p>}
          {pageState === 'deleted' && !problems?.target && (
            <p className="text-sm text-muted-foreground">
              {target.type === 'post'
                ? 'Cet article n’existe plus : choisissez-en un autre ou supprimez l’élément.'
                : 'Cette page n’existe plus : choisissez-en une autre ou supprimez l’élément.'}
            </p>
          )}
        </div>
      </TableCell>

      <TableCell className="w-px align-top">
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Modifier l’élément ${path}`}
            aria-expanded={expanded}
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
      </TableCell>
    </TableRow>
  );
}

/**
 * The editor of one menu: a form with the tree of its items, edited on a local copy that a save
 * sends whole. Items are moved by dragging their handle, like the pages: up and down to place them,
 * sideways (or with the arrows left and right) to change their level. A bad item is flagged and the
 * form is not sent until it is fixed.
 */
export function MenuEditor({ menu, onDirtyChange }: MenuEditorProps): ReactElement {
  const [state, dispatch] = useReducer(treeReducer, menu, initialTreeState);
  const navigation = useNavigation();
  const saving = navigation.state === 'submitting';

  const reported = useRef(false);
  useEffect(() => {
    if (state.dirty === reported.current) return;
    reported.current = state.dirty;
    onDirtyChange?.(state.dirty);
  }, [state.dirty, onDirtyChange]);

  const problems = problemsOf(state.items);
  // The item whose form is open, if any: opening a form closes the other one. All are closed at
  // first, and a new item opens to be filled in.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const toggle = (id: string) => setExpandedId((current) => (current === id ? null : id));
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
      toast.error('Corrigez les éléments signalés avant d’enregistrer le menu.', {
        duration: TOAST_DURATION.error,
      });
    }
  }

  return (
    <Form method="post" className="grid gap-4" onSubmit={submit} noValidate>
      <input type="hidden" name="menu" value={menu.key} />
      <input type="hidden" name="tree" value={JSON.stringify(toSaveInput(state))} />

      {state.items.length === 0 ? (
        <p className="text-muted-foreground">Ce menu est vide.</p>
      ) : (
        <SortableTree tree={tree} titleOf={titleOf} labels={DRAG_LABELS}>
          <Table aria-label="Éléments du menu">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[260px] max-w-[260px] min-w-[260px]">Libellé</TableHead>
                <TableHead className="w-[30px] max-w-[30px] min-w-[30px] px-0">
                  <span className="sr-only">Statut</span>
                </TableHead>
                <TableHead className="w-[220px] max-w-[220px] min-w-[220px]">
                  Type de lien
                </TableHead>
                <TableHead>Lien</TableHead>
                <TableHead className="w-px text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tree.rows.map((row) => (
                <ItemRow
                  key={row.id}
                  item={row}
                  path={paths.get(row.id)!}
                  depth={tree.depthOf(row)}
                  folded={tree.foldedUnder(row.id)}
                  // The form of an item is closed while the item is moved.
                  expanded={expandedId === row.id && tree.drag?.activeId !== row.id}
                  onToggle={() => toggle(row.id)}
                  pages={menu.pages}
                  posts={menu.posts}
                  problems={problems.get(row.id)}
                  dispatch={dispatch}
                />
              ))}
            </TableBody>
          </Table>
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
            setExpandedId(id);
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
