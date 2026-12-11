import { Send, X } from 'lucide-react';
import { Form } from 'react-router';

import { Pagination } from '~/components/pagination';
import { Alert, AlertDescription } from '~/components/ui/alert';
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
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import { formatDate } from '~/lib/format-date';

/** What an action answers: a message to show, as a success or as an error. */
export type InvitationsActionData = { ok: boolean; message: string } | undefined;

export type InvitationRow = {
  id: string;
  email: string;
  /** The role it gives as a person reads it, or null for a plain account. */
  roleLabel: string | null;
  inviterName: string | null;
  expiresAt: Date | string;
  status: 'pending' | 'expired';
};

type InvitationsScreenProps = {
  invitations: InvitationRow[];
  /** The roles the signed-in user may invite with. */
  options: { value: string; label: string }[];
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
  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-bold">Invitations</h1>

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}

      <Form method="post" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="intent" value="create" />
        <div className="grid gap-2">
          <Label htmlFor="invite-email">Adresse email à inviter</Label>
          <Input id="invite-email" name="email" type="email" required className="w-72" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="invite-role">Rôle</Label>
          <NativeSelect id="invite-role" name="assignment" defaultValue="">
            <NativeSelectOption value="">Lecteur (aucun rôle supplémentaire)</NativeSelectOption>
            {options.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="accent">
          Envoyer l’invitation
        </Button>
      </Form>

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
                <TableCell>{invitation.roleLabel ?? 'Lecteur'}</TableCell>
                <TableCell>{invitation.inviterName ?? '—'}</TableCell>
                <TableCell>{formatDate(invitation.expiresAt)}</TableCell>
                <TableCell>
                  <Badge variant={invitation.status === 'expired' ? 'destructive' : 'secondary'}>
                    {invitation.status === 'expired' ? 'Expirée' : 'En attente'}
                  </Badge>
                </TableCell>
                <TableCell className="w-px">
                  <div className="flex justify-end gap-2">
                    <Form method="post">
                      <input type="hidden" name="intent" value="resend" />
                      <input type="hidden" name="id" value={invitation.id} />
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        aria-label={`Renvoyer l’invitation à ${invitation.email}`}
                      >
                        <Send aria-hidden="true" />
                        Renvoyer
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
          size="sm"
          aria-label={`Annuler l’invitation à ${invitation.email}`}
        >
          <X aria-hidden="true" />
          Annuler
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
