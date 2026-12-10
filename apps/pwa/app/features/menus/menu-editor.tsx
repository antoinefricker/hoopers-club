import {
  closestCenter,
  DndContext,
  type DragEndEvent,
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
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { type FormEvent, type ReactElement, useEffect, useReducer, useRef, useState } from 'react';
import { Form, useNavigation } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { NativeSelect } from '~/components/ui/native-select';

import {
  canAddItem,
  canIndent,
  canMove,
  canOutdent,
  type DraftItem,
  initialTreeState,
  type ItemProblems,
  problemsOf,
  toSaveInput,
  treeReducer,
  type TreeState,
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

type ItemRowProps = {
  item: DraftItem;
  /** `2` for the second root item, `2.1` for its first child. */
  path: string;
  state: TreeState;
  pages: PageChoice[];
  problems: ItemProblems | undefined;
  dispatch(action: Parameters<typeof treeReducer>[1]): void;
  children?: React.ReactNode;
};

/** One item: a handle, its label and target, its state and the buttons to move or remove it. */
function ItemRow({
  item,
  path,
  state,
  pages,
  problems,
  dispatch,
  children,
}: ItemRowProps): ReactElement {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  const { target } = item;
  const page = target.type === 'page' ? pages.find((choice) => choice.id === target.pageId) : null;
  const pageState: PageState | null =
    target.type === 'page' ? (page ? page.state : 'deleted') : null;
  const name = item.label.trim() || `élément ${path}`;

  return (
    <li
      ref={setNodeRef}
      aria-label={`Élément ${path} : ${name}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`grid gap-2 ${isDragging ? 'z-10 opacity-80' : ''}`}
    >
      <div className="grid gap-2 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            ref={setActivatorNodeRef}
            aria-label={`Déplacer l’élément ${path}`}
            {...attributes}
            {...listeners}
          >
            <GripVerticalIcon aria-hidden="true" />
          </Button>
          <Input
            aria-label={`Libellé de l’élément ${path}`}
            aria-invalid={problems?.label !== undefined}
            value={item.label}
            maxLength={120}
            className="w-56"
            onChange={(event) =>
              dispatch({ type: 'update', id: item.id, label: event.target.value })
            }
          />
          <NativeSelect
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

          {target.type === 'page' && (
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
          {target.type === 'url' && (
            <Input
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
          )}
          {target.type === 'route' && (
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

          {pageState && pageState !== 'ok' && (
            <Badge variant={pageState === 'deleted' ? 'destructive' : 'secondary'}>
              {STATE_LABELS[pageState]}
            </Badge>
          )}
        </div>

        {problems?.label && <p className="text-sm text-destructive">{problems.label}</p>}
        {problems?.target && <p className="text-sm text-destructive">{problems.target}</p>}
        {pageState && pageState !== 'ok' && !problems?.target && (
          <p className="text-sm text-muted-foreground">
            {pageState === 'deleted'
              ? 'Cette page n’existe plus : choisissez-en une autre ou supprimez l’élément.'
              : 'Cet élément n’est pas affiché sur le site tant que la page n’est pas publiée.'}
          </p>
        )}

        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Monter l’élément ${path}`}
            disabled={!canMove(state, item.id, -1)}
            onClick={() => dispatch({ type: 'move', id: item.id, by: -1 })}
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Descendre l’élément ${path}`}
            disabled={!canMove(state, item.id, 1)}
            onClick={() => dispatch({ type: 'move', id: item.id, by: 1 })}
          >
            <ArrowDownIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Mettre l’élément ${path} en sous-élément`}
            disabled={!canIndent(state, item.id)}
            onClick={() => dispatch({ type: 'indent', id: item.id })}
          >
            <ChevronRightIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={`Remonter l’élément ${path} d’un niveau`}
            disabled={!canOutdent(state, item.id)}
            onClick={() => dispatch({ type: 'outdent', id: item.id })}
          >
            <ChevronLeftIcon aria-hidden="true" />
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
      </div>
      {children}
    </li>
  );
}

/**
 * The editor of one menu: a form with the tree of its items, edited on a local copy that a save
 * sends whole. Items are reordered by dragging within their group or with the buttons, which also
 * change the level. A bad item is flagged and the form is not sent until it is fixed.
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

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const problems = problemsOf(state.items);
  const roots = state.items.filter((item) => item.parentId === null);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    dispatch({ type: 'moveOver', id: String(active.id), overId: String(over.id) });
  }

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
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext
            items={roots.map((item) => item.id)}
            strategy={verticalListSortingStrategy}
          >
            <ol aria-label="Éléments du menu" className="grid gap-3">
              {roots.map((root, rootIndex) => {
                const children = state.items.filter((item) => item.parentId === root.id);
                return (
                  <ItemRow
                    key={root.id}
                    item={root}
                    path={String(rootIndex + 1)}
                    state={state}
                    pages={menu.pages}
                    problems={problems.get(root.id)}
                    dispatch={dispatch}
                  >
                    {children.length > 0 && (
                      <SortableContext
                        items={children.map((item) => item.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <ol
                          aria-label={`Sous-éléments de l’élément ${rootIndex + 1}`}
                          className="ml-8 grid gap-3"
                        >
                          {children.map((child, childIndex) => (
                            <ItemRow
                              key={child.id}
                              item={child}
                              path={`${rootIndex + 1}.${childIndex + 1}`}
                              state={state}
                              pages={menu.pages}
                              problems={problems.get(child.id)}
                              dispatch={dispatch}
                            />
                          ))}
                        </ol>
                      </SortableContext>
                    )}
                  </ItemRow>
                );
              })}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={!canAddItem(state)}
          onClick={() =>
            dispatch({ type: 'add', id: crypto.randomUUID(), label: 'Nouvel élément' })
          }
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
