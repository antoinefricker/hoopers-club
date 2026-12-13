import type { TaxonomyKind, TaxonomyPage } from '@hoopers-club/core/posts/types';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Form } from 'react-router';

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

import { suggestSlug } from '../pages/publication';

/** What an action answers. The kind, the intent and the id say which dialog a failure belongs to. */
export type TaxonomyActionData =
  | {
      ok: boolean;
      message: string;
      kind?: TaxonomyKind;
      intent?: 'create' | 'update' | 'delete';
      id?: string;
    }
  | undefined;

/** The search and the page of each vocabulary, as they are in the address. */
export type TaxonomyParams = {
  categories: { query: string; page: number };
  tags: { query: string; page: number };
};

type TaxonomyScreenProps = {
  categories: TaxonomyPage;
  tags: TaxonomyPage;
  params: TaxonomyParams;
  result: TaxonomyActionData;
};

type Entry = TaxonomyPage['items'][number];

const WORDS = {
  category: {
    title: 'Catégories',
    one: 'catégorie',
    article: 'la',
    newLabel: 'Nouvelle catégorie',
    search: 'Rechercher une catégorie',
    empty: 'Aucune catégorie pour le moment.',
    noMatch: 'Aucune catégorie ne correspond à cette recherche.',
    itemsLabel: 'Catégories',
  },
  tag: {
    title: 'Étiquettes',
    one: 'étiquette',
    article: 'l’',
    newLabel: 'Nouvelle étiquette',
    search: 'Rechercher une étiquette',
    empty: 'Aucune étiquette pour le moment.',
    noMatch: 'Aucune étiquette ne correspond à cette recherche.',
    itemsLabel: 'Étiquettes',
  },
} as const;

/** The address of a page of one vocabulary: the other one keeps its search and its page. */
export function taxonomyUrl(params: TaxonomyParams, kind: TaxonomyKind, page: number): string {
  const next: TaxonomyParams = {
    categories: { ...params.categories },
    tags: { ...params.tags },
  };
  next[kind === 'category' ? 'categories' : 'tags'].page = page;
  const search = new URLSearchParams();
  if (next.categories.query) search.set('cq', next.categories.query);
  if (next.categories.page > 1) search.set('cpage', String(next.categories.page));
  if (next.tags.query) search.set('tq', next.tags.query);
  if (next.tags.page > 1) search.set('tpage', String(next.tags.page));
  const text = search.toString();
  return text ? `/admin/categories?${text}` : '/admin/categories';
}

/** The categories and the tags of the posts, two tables with a dialog to add or change one. */
export function TaxonomyScreen({ categories, tags, params, result }: TaxonomyScreenProps) {
  // A failure of a creation or of an edit is told inside its dialog: the page behind cannot be read.
  const insideDialog =
    result?.ok === false && (result.intent === 'create' || result.intent === 'update');
  useActionToast(insideDialog ? null : result);

  return (
    <div className="grid gap-10">
      <h1 className="text-3xl font-bold">Catégories et étiquettes</h1>
      <Section kind="category" page={categories} params={params} result={result} />
      <Section kind="tag" page={tags} params={params} result={result} />
    </div>
  );
}

function Section({
  kind,
  page,
  params,
  result,
}: {
  kind: TaxonomyKind;
  page: TaxonomyPage;
  params: TaxonomyParams;
  result: TaxonomyActionData;
}) {
  const words = WORDS[kind];
  const mine = kind === 'category' ? params.categories : params.tags;
  const other = kind === 'category' ? params.tags : params.categories;
  const prefix = kind === 'category' ? 'c' : 't';
  const otherPrefix = kind === 'category' ? 't' : 'c';

  return (
    <section className="grid gap-4" aria-labelledby={`taxonomy-${kind}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h2 id={`taxonomy-${kind}`} className="text-2xl font-semibold">
          {words.title}
        </h2>
        <EntryDialog kind={kind} result={result} />
      </div>

      <Form method="get" role="search" replace className="flex flex-wrap items-end gap-3">
        {/* The other table keeps its own search and page. */}
        {other.query && <input type="hidden" name={`${otherPrefix}q`} value={other.query} />}
        {other.page > 1 && <input type="hidden" name={`${otherPrefix}page`} value={other.page} />}
        <SearchInput
          name={`${prefix}q`}
          defaultValue={mine.query}
          placeholder={words.search}
          aria-label={words.search}
          className="w-80"
        />
      </Form>

      {page.items.length === 0 ? (
        <p>{mine.query ? words.noMatch : words.empty}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nom</TableHead>
              <TableHead>Adresse</TableHead>
              <TableHead className="w-[90px] min-w-[90px] max-w-[90px]">Articles</TableHead>
              <TableHead className="w-px">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.items.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="font-medium">{entry.label}</TableCell>
                <TableCell className="font-mono text-sm">{entry.slug}</TableCell>
                <TableCell className="w-[90px] min-w-[90px] max-w-[90px]">
                  {entry.postCount}
                </TableCell>
                <TableCell className="w-px">
                  <div className="flex justify-end gap-2 whitespace-nowrap">
                    <EntryDialog kind={kind} entry={entry} result={result} />
                    <DeleteDialog kind={kind} entry={entry} />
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
        itemsLabel={words.itemsLabel}
        hrefFor={(target) => taxonomyUrl(params, kind, target)}
      />
    </section>
  );
}

/**
 * The form to create a category or a tag (a button above the table) or to edit one (a button in
 * its row). It closes once the save worked, and stays open with what was typed after a failure,
 * which it tells itself. The address follows the name until it is edited by hand.
 */
function EntryDialog({
  kind,
  entry,
  result,
}: {
  kind: TaxonomyKind;
  entry?: Entry;
  result: TaxonomyActionData;
}) {
  const id = useId();
  const words = WORDS[kind];
  const intent = entry ? 'update' : 'create';
  const [open, setOpen] = useState(false);
  const [handled, setHandled] = useState<TaxonomyActionData>(undefined);
  const [label, setLabel] = useState(entry?.label ?? '');
  const [slug, setSlug] = useState(entry?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(entry !== undefined);

  const mine = (answer: TaxonomyActionData) =>
    answer?.kind === kind && answer.intent === intent && (!entry || answer.id === entry.id);
  // Each answer is a new object, so this runs once per save that worked.
  if (result?.ok && mine(result) && result !== handled) {
    setHandled(result);
    setOpen(false);
    if (!entry) {
      setLabel('');
      setSlug('');
      setSlugTouched(false);
    }
  }
  const failed = result?.ok === false && mine(result);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {entry ? (
          <Button
            variant="outline"
            size="icon-sm"
            title="Modifier"
            aria-label={`Modifier ${words.article === 'la' ? 'la' : 'l’'}${words.article === 'la' ? ' ' : ''}${words.one} ${entry.label}`}
          >
            <Pencil aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="accent">
            <Plus aria-hidden="true" />
            {words.newLabel}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <Form method="post" className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {entry
                ? `Modifier ${words.article === 'la' ? 'la ' : 'l’'}${words.one}`
                : words.newLabel}
            </DialogTitle>
            <DialogDescription>
              Le nom est affiché sur le site. L’adresse sert aux filtres du blog, par exemple «
              /blog?{kind === 'category' ? 'categorie' : 'etiquette'}={slug || 'adresse'} ».
            </DialogDescription>
          </DialogHeader>
          {failed && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{result.message}</AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="intent" value={intent} />
          {entry && <input type="hidden" name="id" value={entry.id} />}
          <div className="grid gap-2">
            <Label htmlFor={`${id}-label`}>Nom</Label>
            <Input
              id={`${id}-label`}
              name="label"
              value={label}
              required
              maxLength={60}
              autoComplete="off"
              onChange={(event) => {
                setLabel(event.target.value);
                if (!slugTouched) setSlug(suggestSlug(event.target.value));
              }}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-slug`}>Adresse</Label>
            <Input
              id={`${id}-slug`}
              name="slug"
              value={slug}
              required
              maxLength={60}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(event.target.value);
              }}
            />
            <p className="text-xs text-muted-foreground">Lettres minuscules, chiffres et tirets.</p>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Annuler
              </Button>
            </DialogClose>
            <Button type="submit" variant="accent">
              {entry ? 'Enregistrer' : 'Créer'}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ kind, entry }: { kind: TaxonomyKind; entry: Entry }) {
  const words = WORDS[kind];
  const posts = `${entry.postCount} ${entry.postCount > 1 ? 'articles' : 'article'}`;
  const name = `${words.article === 'la' ? 'la ' : 'l’'}${words.one}`;
  // A category in use is refused: the dialog says so before the person tries. A tag in use is
  // removed from the posts that carry it.
  const blocked = kind === 'category' && entry.postCount > 0;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Supprimer"
          aria-label={`Supprimer ${name} ${entry.label}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={entry.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer {name} « {entry.label} » ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {blocked
                ? `Cette catégorie est utilisée par ${posts} : elle ne peut pas être supprimée tant qu’elle y figure.`
                : entry.postCount > 0
                  ? `Cette action est définitive. L’étiquette sera retirée de ${posts}.`
                  : 'Cette action est définitive.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
            {!blocked && (
              <AlertDialogAction asChild>
                <Button type="submit" variant="destructive">
                  Supprimer
                </Button>
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
