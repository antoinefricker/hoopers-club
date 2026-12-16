import type { UsersPage } from '@hoopers-club/core/access/queries.server';
import { ASSIGNABLE_ROLES } from '@hoopers-club/core/access/types';
import { Form, Link } from 'react-router';

import { Pagination } from '~/components/pagination';
import { SearchInput } from '~/components/search-input';
import { Badge } from '~/components/ui/badge';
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
import { useFlashToast } from '~/hooks/use-flash-toast';
import { formatDate } from '~/lib/format-date';

import type { AssignmentChoice } from '../access/assignment-choices';
import { assignmentLabel, ROLE_LABELS } from '../access/roles';
import { InviteDialog } from '../invitations/invite-dialog';

/** The search and the filters of the list, as they are in the address. */
export type UserFilters = {
  query: string;
  /** An assignable role, or '' for every role. */
  role: string;
  /** A scope id, `global`, or '' for every scope. */
  scope: string;
};

type UsersListProps = {
  page: UsersPage;
  filters: UserFilters;
  /** The scopes offered by the scope filter. */
  scopes: { id: string; label: string }[];
  /** Whether an account was just deleted. */
  deleted: boolean;
  /** The roles the signed-in user may invite with. */
  inviteOptions: AssignmentChoice[];
};

/** The link to another page of the same search. The search, the filters and the page live in the URL. */
export function usersPageUrl(filters: UserFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.role) params.set('role', filters.role);
  if (filters.scope) params.set('perimetre', filters.scope);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/utilisateurs?${search}` : '/admin/utilisateurs';
}

export function UsersList({ page, filters, scopes, deleted, inviteOptions }: UsersListProps) {
  useFlashToast(deleted ? 'Le compte a été supprimé.' : null, 'deleted');
  const filtered = filters.role !== '' || filters.scope !== '';

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Utilisateurs</h1>
        <InviteDialog options={inviteOptions} />
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="users-search">Recherche</Label>
          <SearchInput
            id="users-search"
            name="q"
            defaultValue={filters.query}
            placeholder="Rechercher par nom ou par adresse email"
            aria-label="Rechercher par nom ou par adresse email"
            className="w-80"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="users-role">Rôle</Label>
          <NativeSelect
            id="users-role"
            name="role"
            defaultValue={filters.role}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">Tous les rôles</option>
            {ASSIGNABLE_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="users-scope">Périmètre</Label>
          <NativeSelect
            id="users-scope"
            name="perimetre"
            defaultValue={filters.scope}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">Tous les périmètres</option>
            <option value="global">Global</option>
            {scopes.map((scope) => (
              <option key={scope.id} value={scope.id}>
                {scope.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        {filtered && (
          <Link
            to={usersPageUrl({ ...filters, role: '', scope: '' }, 1)}
            className="pb-2 text-sm underline underline-offset-4"
          >
            Réinitialiser
          </Link>
        )}
      </Form>

      {page.users.length === 0 ? (
        <p>
          {filtered
            ? 'Aucun utilisateur ne correspond à ces filtres.'
            : filters.query
              ? 'Aucun utilisateur ne correspond à cette recherche.'
              : 'Aucun utilisateur.'}
        </p>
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
        hrefFor={(target) => usersPageUrl(filters, target)}
      />
    </div>
  );
}
