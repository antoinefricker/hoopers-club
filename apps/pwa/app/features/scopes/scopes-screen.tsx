import type { ScopeSummary } from '@hoopers-club/core/access/queries.server';
import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Form } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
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

/** What an action answers: a message to show, as a success or as an error. */
export type ScopesActionData =
  { ok: boolean; message: string; intent?: 'create' | 'rename' | 'delete' } | undefined;

type ScopesScreenProps = {
  scopes: Pick<
    ScopeSummary,
    | 'id'
    | 'name'
    | 'assignmentCount'
    | 'invitationCount'
    | 'imageCount'
    | 'blockTypeRuleCount'
    | 'pageCount'
  >[];
  result: ScopesActionData;
};

export function ScopesScreen({ scopes, result }: ScopesScreenProps) {
  const createForm = useRef<HTMLFormElement>(null);
  // Once a scope is created, the field is emptied for the next one.
  useEffect(() => {
    if (result?.ok && result.intent === 'create') createForm.current?.reset();
  }, [result]);

  return (
    <div className="grid max-w-4xl gap-6">
      <div>
        <h1 className="text-3xl font-bold">Périmètres</h1>
        <p className="mt-2 text-muted-foreground">
          Un périmètre regroupe des contenus. Un gestionnaire ou un éditeur peut être limité à un ou
          plusieurs périmètres.
        </p>
      </div>

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}

      <Form method="post" ref={createForm} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="intent" value="create" />
        <div className="grid gap-2">
          <Label htmlFor="new-scope-name">Nom du nouveau périmètre</Label>
          <Input id="new-scope-name" name="name" required maxLength={60} className="w-72" />
        </div>
        <Button type="submit" variant="accent">
          Créer le périmètre
        </Button>
      </Form>

      {scopes.length === 0 ? (
        <p>Aucun périmètre pour le moment.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nom</TableHead>
              <TableHead>Rôles attribués</TableHead>
              <TableHead>Invitations en attente</TableHead>
              <TableHead>Images</TableHead>
              <TableHead>Règles de blocs</TableHead>
              <TableHead>Pages</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scopes.map((scope) => (
              <ScopeRow key={scope.id} scope={scope} />
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function ScopeRow({ scope }: { scope: ScopesScreenProps['scopes'][number] }) {
  const inUse =
    scope.assignmentCount +
      scope.invitationCount +
      scope.imageCount +
      scope.blockTypeRuleCount +
      scope.pageCount >
    0;

  return (
    <TableRow>
      <TableCell className="font-medium">{scope.name}</TableCell>
      <TableCell>{scope.assignmentCount}</TableCell>
      <TableCell>{scope.invitationCount}</TableCell>
      <TableCell>{scope.imageCount}</TableCell>
      <TableCell>{scope.blockTypeRuleCount}</TableCell>
      <TableCell>{scope.pageCount}</TableCell>
      <TableCell className="flex justify-end gap-2">
        <RenameDialog scope={scope} />
        <DeleteDialog scope={scope} inUse={inUse} />
      </TableCell>
    </TableRow>
  );
}

function RenameDialog({ scope }: { scope: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          title="Renommer"
          aria-label={`Renommer le périmètre ${scope.name}`}
        >
          <Pencil aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <Form method="post" onSubmit={() => setOpen(false)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Renommer le périmètre</DialogTitle>
            <DialogDescription>
              Le nouveau nom s’applique partout où il est utilisé.
            </DialogDescription>
          </DialogHeader>
          <input type="hidden" name="intent" value="rename" />
          <input type="hidden" name="id" value={scope.id} />
          <div className="grid gap-2">
            <Label htmlFor={`rename-${scope.id}`}>Nom</Label>
            <Input
              id={`rename-${scope.id}`}
              name="name"
              defaultValue={scope.name}
              required
              maxLength={60}
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Annuler
              </Button>
            </DialogClose>
            <Button type="submit">Enregistrer</Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ scope, inUse }: { scope: { id: string; name: string }; inUse: boolean }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          disabled={inUse}
          title={
            inUse ? 'Ce périmètre est utilisé : retirez d’abord ce qui l’utilise.' : 'Supprimer'
          }
          aria-label={`Supprimer le périmètre ${scope.name}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={scope.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le périmètre « {scope.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive. Personne n’utilise ce périmètre.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button type="submit" variant="destructive">
                Supprimer
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
