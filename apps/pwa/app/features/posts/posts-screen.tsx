import type { PublicationStatus } from '@hoopers-club/core/pages/types';
import type { PostsPage, TaxonomyItem } from '@hoopers-club/core/posts/types';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { Form, Link } from 'react-router';

import { Pagination } from '~/components/pagination';
import { SearchInput } from '~/components/search-input';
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
import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';
import { useActionToast } from '~/hooks/use-action-toast';
import { useFlashToast } from '~/hooks/use-flash-toast';

import { RoleBadge } from '../access/role-badge';
import { audienceLabel, publicationState, publicationWindow } from '../pages/publication';
import { PublicationBadge } from '../pages/publication-badge';

/** What an action answers: a message to show, as a success or as an error. */
export type PostsActionData = { ok: boolean; message: string } | undefined;

/** The search and the filters of the list, as they are in the address. */
export type PostFilters = {
  query: string;
  status: PublicationStatus | '';
  categoryId: string;
};

type PostsScreenProps = {
  page: PostsPage;
  filters: PostFilters;
  categories: TaxonomyItem[];
  /** The time the list was built at: the "Programmé" and "Expiré" states depend on it. */
  now: Date;
  /** Whether the person may create a post at all. */
  canCreate: boolean;
  /** Whether an article was just deleted (`?deleted=1`). */
  deleted: boolean;
  result: PostsActionData;
};

const STATUS_FILTERS: { value: PublicationStatus; label: string }[] = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'published', label: 'Publié' },
  { value: 'withdrawn', label: 'Retiré' },
];

/** The address of a page of the list. The search and the filters stay, the first page has no `page`. */
export function postsPageUrl(filters: PostFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.status) params.set('statut', filters.status);
  if (filters.categoryId) params.set('categorie', filters.categoryId);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/articles?${search}` : '/admin/articles';
}

/** The list of the posts of the administration: search, filters, pages and the actions on each. */
export function PostsScreen({
  page,
  filters,
  categories,
  now,
  canCreate,
  deleted,
  result,
}: PostsScreenProps) {
  useActionToast(result);
  useFlashToast(deleted ? 'L’article a été supprimé.' : null, 'deleted');
  const filtered = filters.query !== '' || filters.status !== '' || filters.categoryId !== '';

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Articles</h1>
        {canCreate && (
          <Button asChild variant="accent">
            <Link to="/admin/articles/nouveau">Nouvel article</Link>
          </Button>
        )}
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="posts-search">Recherche</Label>
          <SearchInput
            id="posts-search"
            name="q"
            defaultValue={filters.query}
            placeholder="Titre ou adresse"
            aria-label="Rechercher par titre ou par adresse"
            className="w-72"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="posts-status">État</Label>
          <NativeSelect
            id="posts-status"
            name="statut"
            defaultValue={filters.status}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">Tous</option>
            {STATUS_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="posts-category">Catégorie</Label>
          <NativeSelect
            id="posts-category"
            name="categorie"
            defaultValue={filters.categoryId}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">Toutes</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </Form>

      {page.posts.length === 0 ? (
        <p>
          {filtered
            ? 'Aucun article ne correspond à cette recherche.'
            : 'Aucun article pour le moment.'}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Titre</TableHead>
              <TableHead>État</TableHead>
              <TableHead>Catégories</TableHead>
              <TableHead className="w-[180px] min-w-[180px] max-w-[180px]">Visible par</TableHead>
              <TableHead className="w-[180px] min-w-[180px] max-w-[180px]">Périmètre</TableHead>
              <TableHead className="w-px">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.posts.map((post) => {
              const state = publicationState(post, now);
              return (
                <TableRow key={post.id}>
                  <TableCell>
                    <Link
                      to={`/admin/articles/${post.id}`}
                      className="font-medium underline underline-offset-4"
                    >
                      {post.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">/blog/{post.slug}</p>
                  </TableCell>
                  <TableCell>
                    {/* A published post is the normal case: its badge is the compact one. */}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <PublicationBadge
                            masculine
                            compact={state === 'published'}
                            state={state}
                          />
                        </TooltipTrigger>
                        {publicationWindow(post) && (
                          <TooltipContent>{publicationWindow(post)}</TooltipContent>
                        )}
                      </Tooltip>
                    </TooltipProvider>
                  </TableCell>
                  <TableCell>
                    {post.categories.length === 0
                      ? '—'
                      : post.categories.map((category) => category.label).join(', ')}
                  </TableCell>
                  <TableCell className="w-[180px] min-w-[180px] max-w-[180px]">
                    {post.minRole !== 'public' && (
                      <RoleBadge level={post.minRole} label={audienceLabel(post.minRole)} />
                    )}
                  </TableCell>
                  <TableCell className="w-[180px] min-w-[180px] max-w-[180px]">
                    {post.scopeLabel}
                  </TableCell>
                  <TableCell className="w-px">
                    <div className="flex justify-end gap-2 whitespace-nowrap">
                      <Button asChild size="icon-sm" variant="outline">
                        <Link
                          to={`/admin/articles/${post.id}`}
                          title="Modifier"
                          aria-label={`Modifier l’article ${post.title}`}
                        >
                          <Pencil aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button asChild size="icon-sm" variant="outline">
                        <Link
                          to={`/blog/${post.slug}`}
                          title="Voir"
                          aria-label={`Voir l’article ${post.title}`}
                        >
                          <Eye aria-hidden="true" />
                        </Link>
                      </Button>
                      {post.canDelete && <DeletePost id={post.id} title={post.title} />}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Pagination
        page={page.page}
        pageSize={page.pageSize}
        total={page.total}
        itemsLabel="Articles"
        hrefFor={(target) => postsPageUrl(filters, target)}
      />
    </div>
  );
}

function DeletePost({ id, title }: { id: string; title: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Supprimer"
          aria-label={`Supprimer l’article ${title}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer l’article « {title} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive : l’article et sa mise en page sont supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
            <AlertDialogAction type="submit" variant="destructive">
              Supprimer l’article
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
