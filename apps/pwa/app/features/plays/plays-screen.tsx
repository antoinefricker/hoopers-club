import type { PublicationStatus } from '@hoopers-club/core/pages/types';
import type { PlaysPage, ScopeOption } from '@hoopers-club/core/plays/types';
import { Copy, Pencil, Trash2 } from 'lucide-react';
import { Form, Link } from 'react-router';

import { HelpDialog } from '~/components/help-dialog';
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
import { useActionToast } from '~/hooks/use-action-toast';
import { useFlashToast } from '~/hooks/use-flash-toast';

import { ROLE_LABELS } from '../access/roles';
import { formatDateTime } from '../pages/publication';
import { PublicationBadge } from '../pages/publication-badge';

/** What an action answers: a message to show, as a success or as an error. */
export type PlaysActionData = { ok: boolean; message: string } | undefined;

/** The search and the filters of the list, as they are in the address. */
export type PlayFilters = {
  query: string;
  status: PublicationStatus | '';
  /** A scope id, `global` for the plays with no scope, or empty for all. */
  scope: string;
};

type PlaysScreenProps = {
  page: PlaysPage;
  filters: PlayFilters;
  /** The scopes the list can be narrowed to. */
  scopes: ScopeOption[];
  /** Whether a play was just deleted (`?deleted=1`). */
  deleted: boolean;
  result: PlaysActionData;
};

const STATUS_FILTERS: { value: PublicationStatus; label: string }[] = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'published', label: 'Publié' },
  { value: 'withdrawn', label: 'Retiré' },
];

const COURT_LABELS = { fiba: 'FIBA', nba: 'NBA' } as const;
const EXTENT_LABELS = { full: 'Terrain entier', half: 'Demi-terrain' } as const;

/** The address of a page of the list. The search and the filters stay, the first page has no `page`. */
export function playsPageUrl(filters: PlayFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.status) params.set('statut', filters.status);
  if (filters.scope) params.set('perimetre', filters.scope);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/systemes?${search}` : '/admin/systemes';
}

/** The library of the plays: search, filters, pages and the actions on each. */
export function PlaysScreen({ page, filters, scopes, deleted, result }: PlaysScreenProps) {
  useActionToast(result);
  useFlashToast(deleted ? 'Le système a été supprimé.' : null, 'deleted');
  const filtered = filters.query !== '' || filters.status !== '' || filters.scope !== '';

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Systèmes de jeu</h1>
        <div className="flex items-center gap-2">
          <HelpDialog label="Aide sur les systèmes de jeu" title="Les systèmes de jeu">
            Un système de jeu est un schéma animé : les joueurs et le ballon se déplacent sur un
            terrain, étape après étape. Un système publié peut être montré sur le site à ceux qui
            ont le rôle choisi dans « Visible par ».
          </HelpDialog>
          <Button asChild variant="accent">
            <Link to="/admin/systemes/nouveau">Nouveau système</Link>
          </Button>
        </div>
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="plays-search">Recherche</Label>
          <SearchInput
            id="plays-search"
            name="q"
            defaultValue={filters.query}
            placeholder="Titre"
            aria-label="Rechercher par titre"
            className="w-72"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="plays-status">État</Label>
          <NativeSelect
            id="plays-status"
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
          <Label htmlFor="plays-scope">Périmètre</Label>
          <NativeSelect
            id="plays-scope"
            name="perimetre"
            defaultValue={filters.scope}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">Tous</option>
            <option value="global">Aucun périmètre</option>
            {scopes.map((scope) => (
              <option key={scope.id} value={scope.id}>
                {scope.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </Form>

      {page.plays.length === 0 ? (
        <p>
          {filtered
            ? 'Aucun système ne correspond à cette recherche.'
            : 'Aucun système pour le moment.'}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Titre</TableHead>
              <TableHead>État</TableHead>
              <TableHead>Modifié le</TableHead>
              <TableHead className="w-[180px] min-w-[180px] max-w-[180px]">Visible par</TableHead>
              <TableHead className="w-[180px] min-w-[180px] max-w-[180px]">Périmètre</TableHead>
              <TableHead className="w-px">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.plays.map((play) => (
              <TableRow key={play.id}>
                <TableCell>
                  <Link
                    to={`/admin/systemes/${play.id}`}
                    className="font-medium underline underline-offset-4"
                  >
                    {play.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {COURT_LABELS[play.court]} · {EXTENT_LABELS[play.extent]}
                  </p>
                </TableCell>
                <TableCell>
                  {/* A published play is the normal case: its badge is the compact one, as in the
                      lists of pages and posts. */}
                  <PublicationBadge
                    masculine
                    compact={play.publicationStatus === 'published'}
                    state={play.publicationStatus}
                  />
                </TableCell>
                <TableCell>{formatDateTime(play.updatedAt)}</TableCell>
                <TableCell className="w-[180px] min-w-[180px] max-w-[180px]">
                  {play.minRole !== 'public' && ROLE_LABELS[play.minRole]}
                </TableCell>
                <TableCell className="w-[180px] min-w-[180px] max-w-[180px]">
                  <span
                    className="block truncate"
                    title={play.scopes.map((scope) => scope.label).join(', ') || undefined}
                  >
                    {play.scopes.map((scope) => scope.label).join(', ')}
                  </span>
                </TableCell>
                <TableCell className="w-px">
                  <div className="flex justify-end gap-2 whitespace-nowrap">
                    <Button asChild size="icon-sm" variant="outline">
                      <Link
                        to={`/admin/systemes/${play.id}`}
                        title="Modifier"
                        aria-label={`Modifier le système ${play.title}`}
                      >
                        <Pencil aria-hidden="true" />
                      </Link>
                    </Button>
                    <Form method="post">
                      <input type="hidden" name="intent" value="duplicate" />
                      <input type="hidden" name="id" value={play.id} />
                      <Button
                        type="submit"
                        size="icon-sm"
                        variant="outline"
                        title="Dupliquer"
                        aria-label={`Dupliquer le système ${play.title}`}
                      >
                        <Copy aria-hidden="true" />
                      </Button>
                    </Form>
                    {play.canDelete && <DeletePlay id={play.id} title={play.title} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Pagination
        page={page.page}
        pageSize={page.pageSize}
        total={page.total}
        itemsLabel="Systèmes"
        hrefFor={(target) => playsPageUrl(filters, target)}
      />
    </div>
  );
}

function DeletePlay({ id, title }: { id: string; title: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Supprimer"
          aria-label={`Supprimer le système ${title}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le système « {title} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive : le système et son animation sont supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
            <AlertDialogAction type="submit" variant="destructive">
              Supprimer le système
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
