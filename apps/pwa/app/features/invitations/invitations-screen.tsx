import {
  ASSIGNABLE_ROLES,
  defaultSortDirection,
  type InvitationSort,
  type SortDirection,
} from '@hoopers-club/core/access/types';
import { ArrowDown, ArrowUp, ArrowUpDown, Send, Trash2, X } from 'lucide-react';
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
import { Badge } from '~/components/ui/badge';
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
import { formatDate } from '~/lib/format-date';

import type { AssignmentChoice } from '../access/assignment-choices';
import { ROLE_LABELS } from '../access/roles';
import { EditInvitationDialog } from './edit-invitation-dialog';
import { InviteDialog } from './invite-dialog';

/** What an action answers: a message to show, as a success or as an error. */
export type InvitationsActionData = { ok: boolean; message: string } | undefined;

export type InvitationRow = {
  id: string;
  email: string;
  /** What it gives, highest role first: the label a person reads and the `role:scope` value. Empty for a plain account. */
  assignments: { value: string; label: string }[];
  inviterName: string | null;
  expiresAt: Date | string;
  status: 'pending' | 'expired';
};

/** The search and the filters of the list, as they are in the address. */
export type InvitationFilters = {
  query: string;
  /** An assignable role, or '' for every role. */
  role: string;
  /** A scope id, `global`, or '' for every scope. */
  scope: string;
};

/** The column the list is sorted by, and the direction. */
export type InvitationSorting = { sort: InvitationSort; direction: SortDirection };

const DEFAULT_SORTING: InvitationSorting = { sort: 'expiration', direction: 'desc' };

type InvitationsScreenProps = {
  invitations: InvitationRow[];
  filters: InvitationFilters;
  sorting?: InvitationSorting;
  /** The scopes offered by the scope filter. */
  scopes: { id: string; label: string }[];
  /** The roles and scopes the signed-in user may invite with. */
  options: AssignmentChoice[];
  /** How many invitations the user may manage, over all the pages. */
  total: number;
  /** How many expired invitations the user may delete at once, whatever the filters. */
  expiredCount: number;
  /** The current page, from 1. */
  page: number;
  pageSize: number;
  result: InvitationsActionData;
};

/** The address of a page of the list. The search, the filters and the page live in the URL. */
export function invitationsPageUrl(
  filters: InvitationFilters,
  page: number,
  sorting: InvitationSorting = DEFAULT_SORTING,
): string {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.role) params.set('role', filters.role);
  if (filters.scope) params.set('perimetre', filters.scope);
  if (sorting.sort !== DEFAULT_SORTING.sort) params.set('tri', sorting.sort);
  if (sorting.direction !== defaultSortDirection(sorting.sort)) {
    params.set('ordre', sorting.direction);
  }
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/invitations?${search}` : '/admin/invitations';
}

export function InvitationsScreen({
  invitations,
  filters,
  sorting = DEFAULT_SORTING,
  scopes,
  options,
  total,
  expiredCount,
  page,
  pageSize,
  result,
}: InvitationsScreenProps) {
  useActionToast(result);
  const filtered = filters.query !== '' || filters.role !== '' || filters.scope !== '';
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Invitations</h1>
        <div className="flex flex-wrap items-center gap-2">
          {expiredCount > 0 && <PurgeExpiredDialog count={expiredCount} />}
          <InviteDialog options={options} />
        </div>
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        {sorting.sort !== DEFAULT_SORTING.sort && (
          <input type="hidden" name="tri" value={sorting.sort} />
        )}
        {sorting.direction !== defaultSortDirection(sorting.sort) && (
          <input type="hidden" name="ordre" value={sorting.direction} />
        )}
        <div className="grid gap-2">
          <Label htmlFor="invitations-search">Recherche</Label>
          <SearchInput
            id="invitations-search"
            name="q"
            defaultValue={filters.query}
            placeholder="Rechercher par adresse email"
            aria-label="Rechercher par adresse email"
            className="w-80"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="invitations-role">Rôle</Label>
          <NativeSelect
            id="invitations-role"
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
          <Label htmlFor="invitations-scope">Périmètre</Label>
          <NativeSelect
            id="invitations-scope"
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
      </Form>

      {invitations.length === 0 ? (
        <p>
          {filtered
            ? 'Aucune invitation ne correspond à cette recherche.'
            : 'Aucune invitation en attente.'}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <SortHeader
                column="email"
                label="Adresse email"
                filters={filters}
                sorting={sorting}
              />
              <TableHead>Rôle</TableHead>
              <SortHeader
                column="inviter"
                label="Invitée par"
                filters={filters}
                sorting={sorting}
              />
              <SortHeader
                column="expiration"
                label="Expire le"
                filters={filters}
                sorting={sorting}
              />
              <TableHead className="w-px text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.map((invitation) => (
              <TableRow key={invitation.id}>
                <TableCell className="font-medium">{invitation.email}</TableCell>
                <TableCell>
                  {invitation.assignments.length === 0 ? (
                    'Lecteur'
                  ) : (
                    <ul className="flex flex-wrap gap-1">
                      {invitation.assignments.map((assignment) => (
                        <li key={assignment.value}>
                          <Badge variant="secondary">{assignment.label}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </TableCell>
                <TableCell>{invitation.inviterName ?? '—'}</TableCell>
                <TableCell>
                  {invitation.status === 'expired' ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="font-bold text-destructive">
                            {formatDate(invitation.expiresAt)}
                            <span className="sr-only"> (expirée)</span>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Expirée</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    formatDate(invitation.expiresAt)
                  )}
                </TableCell>
                <TableCell className="w-px">
                  <div className="flex justify-end gap-2">
                    {invitation.status === 'pending' && (
                      <EditInvitationDialog
                        invitation={{
                          id: invitation.id,
                          email: invitation.email,
                          assignments: invitation.assignments.map(({ value }) => value),
                        }}
                        choices={options}
                      />
                    )}
                    <Form method="post">
                      <input type="hidden" name="intent" value="resend" />
                      <input type="hidden" name="id" value={invitation.id} />
                      <Button
                        type="submit"
                        variant="outline"
                        size="icon-sm"
                        title="Renvoyer l’invitation"
                        aria-label={`Renvoyer l’invitation à ${invitation.email}`}
                      >
                        <Send aria-hidden="true" />
                      </Button>
                    </Form>
                    <RevokeDialog invitation={invitation} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        itemsLabel="Invitations"
        hrefFor={(target) => invitationsPageUrl(filters, target, sorting)}
      />
    </div>
  );
}

function RevokeDialog({ invitation }: { invitation: InvitationRow }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Annuler l’invitation"
          aria-label={`Annuler l’invitation à ${invitation.email}`}
        >
          <X aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="revoke" />
          <input type="hidden" name="id" value={invitation.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Annuler l’invitation à {invitation.email} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le lien envoyé cesse de fonctionner. Vous pourrez inviter cette adresse de nouveau.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Conserver l’invitation</AlertDialogCancel>
            <Button type="submit" variant="destructive">
              Annuler l’invitation
            </Button>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PurgeExpiredDialog({ count }: { count: number }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive">
          <Trash2 aria-hidden="true" />
          Supprimer les invitations expirées ({count})
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="revoke-expired" />
          <AlertDialogHeader>
            <AlertDialogTitle>
              {count === 1
                ? 'Supprimer l’invitation expirée ?'
                : `Supprimer les ${count} invitations expirées ?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Les invitations dont le lien a expiré sont supprimées, quels que soient la recherche
              et les filtres. Vous pourrez inviter ces adresses de nouveau.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Conserver</AlertDialogCancel>
            <AlertDialogAction type="submit" variant="destructive">
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * A column header that sorts the list. Choosing the column sorted on flips the direction; choosing
 * another one starts with its natural direction. The search and the filters are kept, the page is
 * not (the order has changed).
 */
function SortHeader({
  column,
  label,
  filters,
  sorting,
}: {
  column: InvitationSort;
  label: string;
  filters: InvitationFilters;
  sorting: InvitationSorting;
}) {
  const active = sorting.sort === column;
  const next: SortDirection = active
    ? sorting.direction === 'asc'
      ? 'desc'
      : 'asc'
    : defaultSortDirection(column);
  const Icon = !active ? ArrowUpDown : sorting.direction === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TableHead
      aria-sort={active ? (sorting.direction === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <Button asChild variant="ghost" size="sm" className="-ml-2.5">
        <Link
          to={invitationsPageUrl(filters, 1, { sort: column, direction: next })}
          replace
          title={`Trier par ${label.toLowerCase()}`}
        >
          {label}
          <Icon aria-hidden="true" />
        </Link>
      </Button>
    </TableHead>
  );
}
