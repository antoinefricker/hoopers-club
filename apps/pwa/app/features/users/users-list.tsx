import type { UsersPage } from '@hoopers-club/core/access/queries.server';
import { Form, Link } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { formatDate } from '~/lib/format-date';

import { assignmentLabel } from '../access/roles';

type UsersListProps = {
  page: UsersPage;
  /** The search, as typed. */
  query: string;
  /** Whether an account was just deleted. */
  deleted: boolean;
};

/** The link to another page of the same search. The search and the page live in the URL. */
export function usersPageUrl(query: string, page: number): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/utilisateurs?${search}` : '/admin/utilisateurs';
}

export function UsersList({ page, query, deleted }: UsersListProps) {
  const pageCount = Math.max(1, Math.ceil(page.total / page.pageSize));
  const users = (count: number) => `${count} utilisateur${count > 1 ? 's' : ''}`;

  return (
    <div className="grid max-w-5xl gap-6">
      <div>
        <h1 className="text-3xl font-bold">Utilisateurs</h1>
        <p className="mt-2 text-muted-foreground">
          Chaque compte est au moins « Utilisateur ». Les rôles ci-dessous s’y ajoutent.
        </p>
      </div>

      {deleted && (
        <Alert role="status">
          <AlertDescription>Le compte a été supprimé.</AlertDescription>
        </Alert>
      )}

      <Form method="get" role="search" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="users-search">Rechercher par nom ou par adresse email</Label>
          <Input id="users-search" name="q" type="search" defaultValue={query} className="w-80" />
        </div>
        <Button type="submit">Rechercher</Button>
        {query && (
          <Button asChild variant="outline">
            <Link to="/admin/utilisateurs">Effacer la recherche</Link>
          </Button>
        )}
      </Form>

      <p aria-live="polite">
        {query ? `${users(page.total)} pour « ${query} »` : `${users(page.total)} au total`}
      </p>

      {page.users.length === 0 ? (
        <p>{query ? 'Aucun utilisateur ne correspond à cette recherche.' : 'Aucun utilisateur.'}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nom</TableHead>
              <TableHead>Adresse email</TableHead>
              <TableHead>Rôles</TableHead>
              <TableHead>Créé le</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium">
                  <Link
                    to={`/admin/utilisateurs/${user.id}`}
                    className="underline underline-offset-4"
                  >
                    {user.name}
                  </Link>
                </TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {user.assignments.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      user.assignments.map((assignment) => (
                        <Badge key={assignment.id} variant="secondary">
                          {assignmentLabel(assignment, assignment.scopeName)}
                        </Badge>
                      ))
                    )}
                  </div>
                </TableCell>
                <TableCell>{formatDate(user.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {pageCount > 1 && (
        <nav aria-label="Pagination" className="flex items-center gap-4">
          {page.page > 1 ? (
            <Link
              to={usersPageUrl(query, page.page - 1)}
              rel="prev"
              className="underline underline-offset-4"
            >
              Page précédente
            </Link>
          ) : (
            <span className="text-muted-foreground">Page précédente</span>
          )}
          <span>
            Page {page.page} sur {pageCount}
          </span>
          {page.page < pageCount ? (
            <Link
              to={usersPageUrl(query, page.page + 1)}
              rel="next"
              className="underline underline-offset-4"
            >
              Page suivante
            </Link>
          ) : (
            <span className="text-muted-foreground">Page suivante</span>
          )}
        </nav>
      )}
    </div>
  );
}
