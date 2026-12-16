import { Send, X } from 'lucide-react';
import { Form } from 'react-router';

import { Pagination } from '~/components/pagination';
import {
  AlertDialog,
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
import { useActionToast } from '~/hooks/use-action-toast';
import { formatDate } from '~/lib/format-date';

import type { AssignmentChoice } from '../access/assignment-choices';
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

type InvitationsScreenProps = {
  invitations: InvitationRow[];
  /** The roles and scopes the signed-in user may invite with. */
  options: AssignmentChoice[];
  /** How many invitations the user may manage, over all the pages. */
  total: number;
  /** The current page, from 1. */
  page: number;
  pageSize: number;
  result: InvitationsActionData;
};

/** The address of a page of the list: the first page has no parameter. */
export function invitationsPageUrl(page: number): string {
  return page > 1 ? `/admin/invitations?page=${page}` : '/admin/invitations';
}

export function InvitationsScreen({
  invitations,
  options,
  total,
  page,
  pageSize,
  result,
}: InvitationsScreenProps) {
  useActionToast(result);
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Invitations</h1>
        <InviteDialog options={options} />
      </div>

      {invitations.length === 0 ? (
        <p>Aucune invitation en attente.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Adresse email</TableHead>
              <TableHead>Rôle</TableHead>
              <TableHead>Invitée par</TableHead>
              <TableHead>Expire le</TableHead>
              <TableHead>État</TableHead>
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
                <TableCell>{formatDate(invitation.expiresAt)}</TableCell>
                <TableCell>
                  <Badge variant={invitation.status === 'expired' ? 'destructive' : 'secondary'}>
                    {invitation.status === 'expired' ? 'Expirée' : 'En attente'}
                  </Badge>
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
        hrefFor={invitationsPageUrl}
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
