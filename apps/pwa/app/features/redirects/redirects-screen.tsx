import type {
  RedirectsPage,
  RedirectSummary,
  RedirectTarget,
} from '@hoopers-club/core/redirects/types';
import { CircleHelp, Link as LinkIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Form, Link, useFetcher } from 'react-router';

import { Pagination } from '~/components/pagination';
import { SearchInput } from '~/components/search-input';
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
import { useActionToast } from '~/hooks/use-action-toast';
import { formatDate } from '~/lib/format-date';

/** What an action answers: a message to show, as a success or as an error. */
export type RedirectsActionData =
  | { ok: boolean; message: string; intent?: 'create' | 'update' | 'delete'; id?: string }
  | undefined;

type RedirectsScreenProps = {
  page: RedirectsPage;
  /** The search, as typed. */
  query?: string;
  result: RedirectsActionData;
};

const TARGETS_URL = '/admin/redirections/cibles';

/** The link to another page of the same search. The search and the page live in the URL. */
export function redirectsPageUrl(query: string, page: number): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/admin/redirections?${search}` : '/admin/redirections';
}

export function RedirectsScreen({ page, query = '', result }: RedirectsScreenProps) {
  // A failure of the creation or of an edit is told inside its dialog: the page behind it cannot
  // be read.
  const insideDialog =
    result?.ok === false && (result.intent === 'create' || result.intent === 'update');
  useActionToast(insideDialog ? null : result);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold">Redirections</h1>
        <div className="flex flex-wrap items-center gap-2">
          <HelpDialog />
          <RedirectDialog result={result} />
        </div>
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        <SearchInput
          name="q"
          defaultValue={query}
          placeholder="Rechercher par adresse ou par page"
          aria-label="Rechercher par adresse ou par page"
          className="w-80"
        />
      </Form>

      {page.redirects.length === 0 ? (
        <p>
          {query
            ? 'Aucune redirection ne correspond à cette recherche.'
            : 'Aucune redirection pour le moment.'}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ancienne adresse</TableHead>
              <TableHead>Page cible</TableHead>
              <TableHead>Nouvelle adresse</TableHead>
              <TableHead className="w-[120px] min-w-[120px] max-w-[120px]">Créée le</TableHead>
              <TableHead className="w-px text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.redirects.map((redirect) => (
              <RedirectRow key={redirect.id} redirect={redirect} result={result} />
            ))}
          </TableBody>
        </Table>
      )}

      <Pagination
        page={page.page}
        pageSize={page.pageSize}
        total={page.total}
        itemsLabel="Redirections"
        hrefFor={(target) => redirectsPageUrl(query, target)}
      />
    </div>
  );
}

/** What a redirect is, in a dialog opened by the help button. */
function HelpDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" title="Aide" aria-label="Aide sur les redirections">
          <CircleHelp aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Les redirections</DialogTitle>
          <DialogDescription>
            Une redirection renvoie une ancienne adresse vers une page. Elles sont créées quand une
            page publiée change d’adresse, et vous pouvez en ajouter, les modifier ou les supprimer
            ici.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Fermer
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RedirectRow({
  redirect,
  result,
}: {
  redirect: RedirectSummary;
  result: RedirectsActionData;
}) {
  return (
    <TableRow>
      <TableCell className="font-mono text-sm">/{redirect.fromPath}</TableCell>
      <TableCell>
        <Link
          to={`/admin/pages/${redirect.page.id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {redirect.page.title}
        </Link>
        {redirect.page.isDraft && (
          <div className="text-sm text-warning-text">
            Cette page est un brouillon : la redirection ne mène nulle part tant qu’elle n’est pas
            publiée.
          </div>
        )}
      </TableCell>
      <TableCell className="font-mono text-sm">/{redirect.page.path}</TableCell>
      <TableCell>{formatDate(redirect.createdAt)}</TableCell>
      <TableCell className="w-px">
        <div className="flex justify-end gap-2">
          {/* A plain link, in a new tab: the old address must be requested from the server. */}
          <Button variant="outline" size="icon-sm" asChild>
            <a
              href={`/${redirect.fromPath}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Tester"
              aria-label={`Tester la redirection depuis /${redirect.fromPath}`}
            >
              <LinkIcon aria-hidden="true" />
            </a>
          </Button>
          <RedirectDialog redirect={redirect} result={result} />
          <DeleteDialog redirect={redirect} />
        </div>
      </TableCell>
    </TableRow>
  );
}

/**
 * The form to create a redirect (a button above the table) or to edit one (a button in its row).
 * It closes once the save worked, and stays open with what was typed after a failure, which it
 * tells itself.
 */
function RedirectDialog({
  redirect,
  result,
}: {
  redirect?: RedirectSummary;
  result: RedirectsActionData;
}) {
  const id = useId();
  const intent = redirect ? 'update' : 'create';
  const [open, setOpen] = useState(false);
  const [handled, setHandled] = useState<RedirectsActionData>(undefined);
  const mine = (answer: RedirectsActionData) =>
    answer?.intent === intent && (!redirect || answer.id === redirect.id);
  // Each answer is a new object, so this runs once per save that worked.
  if (result?.ok && mine(result) && result !== handled) {
    setHandled(result);
    setOpen(false);
  }
  const failed = result?.ok === false && mine(result);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {redirect ? (
          <Button
            variant="outline"
            size="icon-sm"
            title="Modifier"
            aria-label={`Modifier la redirection depuis /${redirect.fromPath}`}
          >
            <Pencil aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="accent">
            <Plus aria-hidden="true" />
            Nouvelle redirection
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <Form method="post" className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {redirect ? 'Modifier la redirection' : 'Nouvelle redirection'}
            </DialogTitle>
            <DialogDescription>
              Les visiteurs qui ouvrent l’ancienne adresse arrivent sur la page cible. L’adresse ne
              doit pas être celle d’une page existante.
            </DialogDescription>
          </DialogHeader>
          {failed && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{result.message}</AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="intent" value={intent} />
          {redirect && <input type="hidden" name="id" value={redirect.id} />}
          <div className="grid gap-2">
            <Label htmlFor={`${id}-from`}>Ancienne adresse</Label>
            <Input
              id={`${id}-from`}
              name="fromPath"
              defaultValue={redirect ? `/${redirect.fromPath}` : ''}
              placeholder="/ancienne-adresse"
              required
              maxLength={300}
              autoComplete="off"
              className="font-mono"
            />
          </div>
          <TargetPicker
            initial={
              redirect && !redirect.page.isDraft
                ? { id: redirect.page.id, title: redirect.page.title, path: redirect.page.path }
                : null
            }
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Annuler
              </Button>
            </DialogClose>
            <Button type="submit" variant="accent">
              {redirect ? 'Enregistrer' : 'Créer la redirection'}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Picks the page a redirect leads to: a search over the pages that are not drafts, answered by
 * the resource route, and a list of radios. The chosen page travels as the `pageId` field. The
 * search field has no `name` and Enter does not submit the form from it.
 */
function TargetPicker({ initial }: { initial: RedirectTarget | null }) {
  const id = useId();
  const fetcher = useFetcher<{ targets: RedirectTarget[] }>();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<RedirectTarget | null>(initial);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    void fetcher.load(`${TARGETS_URL}?${params.toString()}`);
    // `fetcher` changes with every answer: loading again on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const targets = fetcher.data?.targets ?? [];

  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">Page cible</legend>
      <input type="hidden" name="pageId" value={selected?.id ?? ''} />
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {selected ? (
          <>
            Page choisie : <strong>{selected.title}</strong> (/{selected.path})
          </>
        ) : (
          'Aucune page choisie.'
        )}
      </p>
      <Label htmlFor={`${id}-search`} className="sr-only">
        Rechercher la page cible
      </Label>
      <Input
        id={`${id}-search`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
        placeholder="Rechercher une page par titre ou par adresse"
        autoComplete="off"
      />
      <div className="max-h-48 overflow-y-auto rounded-lg border">
        {targets.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">
            {fetcher.state === 'loading' ? 'Recherche en cours…' : 'Aucune page trouvée.'}
          </p>
        ) : (
          <ul>
            {targets.map((target) => (
              <li key={target.id}>
                <label className="flex cursor-pointer items-start gap-2 p-2 hover:bg-muted">
                  <input
                    type="radio"
                    name={`${id}-target`}
                    // Tied to no form: only the hidden `pageId` is sent.
                    form={`${id}-none`}
                    checked={selected?.id === target.id}
                    onChange={() => setSelected(target)}
                    className="mt-1"
                  />
                  <span>
                    {target.title}
                    <span className="block font-mono text-sm text-muted-foreground">
                      /{target.path}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </fieldset>
  );
}

function DeleteDialog({ redirect }: { redirect: RedirectSummary }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Supprimer"
          aria-label={`Supprimer la redirection depuis /${redirect.fromPath}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={redirect.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer la redirection depuis « /{redirect.fromPath} » ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive. Les anciens liens vers cette adresse afficheront une page
              introuvable.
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
