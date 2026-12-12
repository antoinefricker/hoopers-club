import type { UsersPage } from '@hoopers-club/core/access/queries.server';
import { Form, Link } from 'react-router';

import { Pagination } from '~/components/pagination';
import { SearchInput } from '~/components/search-input';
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
import { useFlashToast } from '~/hooks/use-flash-toast';
import { formatDate } from '~/lib/format-date';

import { assignmentLabel } from '../access/roles';
import type { InvitationOption } from '../invitations/invitation-options';
import { InviteDialog } from '../invitations/invite-dialog';

type UsersListProps = {
  page: UsersPage;
  /** The search, as typed. */
  query: string;
  /** Whether an account was just deleted. */
  deleted: boolean;
  /** The roles the signed-in user may invite with. */
  inviteOptions: InvitationOption[];
};

/** The link to another page of the same search. The search and the page live in the URL. */
export function usersPageUrl(query: string, page: number): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/utilisateurs?${search}` : '/admin/utilisateurs';
}

export function UsersList({ page, query, deleted, inviteOptions }: UsersListProps) {
  useFlashToast(deleted ? 'Le compte a été supprimé.' : null, 'deleted');

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Utilisateurs</h1>
        <InviteDialog options={inviteOptions} />
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        <SearchInput
          name="q"
          defaultValue={query}
          placeholder="Rechercher par nom ou par adresse email"
          aria-label="Rechercher par nom ou par adresse email"
          className="w-80"
        />
        {query && (
          <Button asChild variant="outline">
            <Link to="/admin/utilisateurs">Effacer la recherche</Link>
          </Button>
        )}
      </Form>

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
                          {assignmentLabel(assignment, assignment.scopeLabel)}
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

      <Pagination
        page={page.page}
        pageSize={page.pageSize}
        total={page.total}
        itemsLabel="Utilisateurs"
        hrefFor={(target) => usersPageUrl(query, target)}
      />
    </div>
  );
}
