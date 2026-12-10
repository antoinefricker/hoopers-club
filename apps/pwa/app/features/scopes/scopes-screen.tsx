import type { ScopeSummary } from '@hoopers-club/core/access/queries.server';
import { slugifyScopeName } from '@hoopers-club/core/access/slug';
import { Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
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
    | 'label'
    | 'assignmentCount'
    | 'invitationCount'
    | 'imageCount'
    | 'blockTypeRuleCount'
    | 'pageCount'
  >[];
  result: ScopesActionData;
};

export function ScopesScreen({ scopes, result }: ScopesScreenProps) {
  // The fields start again from nothing each time a scope is created, and keep what was typed
  // after a failure, even one that follows a success. Each answer is a new object, so the count
  // goes up once per creation that worked (and not again when the screen renders twice).
  const [handled, setHandled] = useState<ScopesActionData>(undefined);
  const [createdCount, setCreatedCount] = useState(0);
  if (result?.ok && result.intent === 'create' && result !== handled) {
    setHandled(result);
    setCreatedCount(createdCount + 1);
  }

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

      <Form method="post" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="intent" value="create" />
        <ScopeFields
          key={createdCount}
          labelText="Libellé du nouveau périmètre"
          nameText="Identifiant du nouveau périmètre"
          className="w-72"
        />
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
              <TableHead>Libellé</TableHead>
              <TableHead>Identifiant</TableHead>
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
      <TableCell className="font-medium">{scope.label}</TableCell>
      <TableCell className="font-mono text-sm text-muted-foreground">{scope.name}</TableCell>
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

function RenameDialog({ scope }: { scope: { id: string; name: string; label: string } }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          title="Renommer"
          aria-label={`Renommer le périmètre ${scope.label}`}
        >
          <Pencil aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <Form method="post" onSubmit={() => setOpen(false)} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Renommer le périmètre</DialogTitle>
            <DialogDescription>
              Le nouveau libellé s’applique partout où il est affiché.
            </DialogDescription>
          </DialogHeader>
          <input type="hidden" name="intent" value="rename" />
          <input type="hidden" name="id" value={scope.id} />
          <ScopeFields
            labelText="Libellé"
            nameText="Identifiant"
            defaultLabel={scope.label}
            defaultName={scope.name}
          />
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

function DeleteDialog({ scope, inUse }: { scope: { id: string; label: string }; inUse: boolean }) {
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
          aria-label={`Supprimer le périmètre ${scope.label}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={scope.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le périmètre « {scope.label} » ?</AlertDialogTitle>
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

/**
 * The label and the identifier of a scope. The identifier follows the label until the person
 * writes in it; what will be stored (the slug of the identifier, or of the label when the
 * identifier is empty) is shown under the field, as the server will compute it.
 */
function ScopeFields({
  labelText,
  nameText,
  defaultLabel = '',
  defaultName = '',
  className,
}: {
  labelText: string;
  nameText: string;
  defaultLabel?: string;
  defaultName?: string;
  className?: string;
}) {
  const id = useId();
  const [label, setLabel] = useState(defaultLabel);
  const [name, setName] = useState(defaultName);
  // A scope whose identifier is not the slug of its label was set by hand (or predates the slugs):
  // it is left alone when the label changes.
  const [followsLabel, setFollowsLabel] = useState(defaultName === slugifyScopeName(defaultLabel));

  const stored = slugifyScopeName(name.trim() === '' ? label : name);

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-label`}>{labelText}</Label>
        <Input
          id={`${id}-label`}
          name="label"
          value={label}
          onChange={(event) => {
            setLabel(event.target.value);
            if (followsLabel) setName(slugifyScopeName(event.target.value));
          }}
          required
          maxLength={60}
          className={className}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>{nameText}</Label>
        <Input
          id={`${id}-name`}
          name="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setFollowsLabel(false);
          }}
          maxLength={60}
          aria-describedby={`${id}-stored`}
          className={className}
        />
        <p id={`${id}-stored`} aria-live="polite" className="text-sm text-muted-foreground">
          {stored === ''
            ? 'Aucun identifiant enregistrable : saisissez au moins une lettre ou un chiffre.'
            : `Enregistré sous : ${stored}`}
        </p>
      </div>
    </>
  );
}
