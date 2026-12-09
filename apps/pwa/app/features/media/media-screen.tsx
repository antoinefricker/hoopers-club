import type { Role } from '@hoopers-club/core/access/types';
import type { Image } from '@hoopers-club/core/media/types';
import { Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Form, Link, useFetcher } from 'react-router';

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';
import { formatDate } from '~/lib/format-date';

import { formatDimensions, formatFileSize } from './format';
import { pageItems } from './pagination';
import {
  DEFAULT_MIN_ROLE,
  VISIBILITY_FILTER_OPTIONS,
  VISIBILITY_OPTIONS,
  visibilityLabel,
} from './visibility';

export type MediaItem = Image & {
  /** The address of the 320 px variant. */
  src: string;
  scopeName: string | null;
  canEdit: boolean;
  canChangeVisibility: boolean;
  canDelete: boolean;
  /** How many blocks of the layouts use the image, and how many of those are public. */
  usage: { blocks: number; publicBlocks: number };
};

/** The scopes a form offers, and whether "no scope" is among them. */
export type ScopeChoices = { global: boolean; scopes: { id: string; name: string }[] };

/** What an action answers: a message to show, as a success or as an error. */
export type MediaActionData =
  { ok: boolean; intent?: 'upload' | 'update' | 'delete'; message: string } | undefined;

type MediaScreenProps = {
  images: MediaItem[];
  query: string;
  /** The access level the list is filtered by, or an empty string for every level. */
  minRole: Role | '';
  /** The levels the user may filter by, widest audience first. */
  roleFilters: Role[];
  /** The scope the list is filtered by: `global` for no scope, or an empty string for every scope. */
  scopeFilter: string;
  /** The level whose view is shown: only the images it can view. Empty: every image. */
  visibleBy: Role | '';
  /** The scopes the list may be filtered by. */
  scopeFilters: { id: string; name: string }[];
  total: number;
  page: number;
  pageSize: number;
  uploadOptions: ScopeChoices;
  visibilityOptions: ScopeChoices;
  result: MediaActionData;
};

export function MediaScreen({
  images,
  query,
  minRole,
  roleFilters,
  scopeFilter,
  visibleBy,
  scopeFilters,
  total,
  page,
  pageSize,
  uploadOptions,
  visibilityOptions,
  result,
}: MediaScreenProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstShown = (page - 1) * pageSize + 1;
  const lastShown = Math.min(page * pageSize, total);
  const canUpload = uploadOptions.global || uploadOptions.scopes.length > 0;
  const pageHref = (target: number) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (minRole) params.set('minRole', minRole);
    if (scopeFilter) params.set('scope', scopeFilter);
    if (visibleBy) params.set('visibleBy', visibleBy);
    if (target > 1) params.set('page', String(target));
    const search = params.toString();
    return search ? `?${search}` : '?';
  };

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">Médias</h1>
        {canUpload && <UploadDialog options={uploadOptions} />}
      </div>

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}

      <Form method="get" role="search" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="media-search">Rechercher une image</Label>
          <Input
            id="media-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Nom du fichier ou texte alternatif"
            className="w-80"
          />
        </div>
        <Button type="submit" variant="outline">
          Rechercher
        </Button>
        <div className="grid gap-2">
          <Label htmlFor="media-scope">Périmètre</Label>
          <NativeSelect
            id="media-scope"
            name="scope"
            defaultValue={scopeFilter}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <NativeSelectOption value="">Tous les périmètres</NativeSelectOption>
            <NativeSelectOption value="global">Aucun périmètre</NativeSelectOption>
            {scopeFilters.map((scope) => (
              <NativeSelectOption key={scope.id} value={scope.id}>
                {scope.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="media-viewer">Visibilité</Label>
          <NativeSelect
            id="media-viewer"
            name="visibleBy"
            defaultValue={visibleBy}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {VISIBILITY_FILTER_OPTIONS.filter((option) => roleFilters.includes(option.value)).map(
              (option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ),
            )}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="media-role">Niveau de droit</Label>
          <NativeSelect
            id="media-role"
            name="minRole"
            defaultValue={minRole}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <NativeSelectOption value="">Tous les niveaux</NativeSelectOption>
            {VISIBILITY_FILTER_OPTIONS.filter((option) => roleFilters.includes(option.value)).map(
              (option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ),
            )}
          </NativeSelect>
        </div>
      </Form>

      {images.length === 0 ? (
        <p>
          {query || minRole
            ? 'Aucune image ne correspond à cette recherche.'
            : 'Aucune image pour le moment.'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {images.map((image) => (
            <li key={image.id} className="grid content-start gap-2 rounded-lg border p-3">
              <img
                src={image.src}
                alt={image.altText}
                width={image.width}
                height={image.height}
                loading="lazy"
                className="aspect-4/3 w-full rounded-md bg-muted object-cover"
              />
              <div className="grid gap-1">
                <p className="truncate font-medium" title={image.filename}>
                  {image.filename}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatDimensions(image.width, image.height)} · {formatFileSize(image.sizeBytes)}
                </p>
                <p className="text-sm text-muted-foreground">
                  Ajoutée le {formatDate(image.createdAt)}
                </p>
                <div className="flex flex-wrap gap-1">
                  <Badge variant={image.minRole === 'public' ? 'default' : 'secondary'}>
                    {visibilityLabel(image.minRole)}
                  </Badge>
                  <Badge variant="outline">{image.scopeName ?? 'Aucun périmètre'}</Badge>
                  {image.usage.blocks > 0 && (
                    <Badge variant="outline">
                      Utilisée dans {image.usage.blocks} {image.usage.blocks > 1 ? 'blocs' : 'bloc'}
                    </Badge>
                  )}
                </div>
                {image.minRole === 'public' &&
                  image.usage.blocks > 0 &&
                  image.usage.publicBlocks === 0 && (
                    <p className="text-sm text-amber-700">
                      Image publique utilisée uniquement dans des blocs restreints : elle reste
                      accessible par son adresse.
                    </p>
                  )}
              </div>
              {(image.canEdit || image.canDelete) && (
                <div className="flex gap-2">
                  {image.canEdit && (
                    <EditDialog image={image} visibilityOptions={visibilityOptions} />
                  )}
                  {image.canDelete && <DeleteDialog image={image} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {total > 0 && `Images ${firstShown} à ${lastShown} sur ${total}`}
        </p>
        <nav aria-label="Pagination" className="flex flex-wrap items-center justify-end gap-3">
          <ul className="flex flex-wrap items-center gap-1">
            {pageItems(page, pageCount).map((item, index) => (
              <li key={item === 'gap' ? `gap-${index}` : item}>
                {item === 'gap' ? (
                  <span aria-hidden="true" className="px-2 text-muted-foreground">
                    …
                  </span>
                ) : (
                  <Button asChild variant={item === page ? 'default' : 'ghost'} size="sm">
                    <Link
                      to={pageHref(item)}
                      aria-label={`Page ${item}`}
                      aria-current={item === page ? 'page' : undefined}
                    >
                      {item}
                    </Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}

/** The scope chooser shared by the upload and the edit forms. */
function ScopeSelect({
  id,
  choices,
  defaultValue,
}: {
  id: string;
  choices: ScopeChoices;
  defaultValue: string;
}) {
  return (
    <NativeSelect id={id} name="scopeId" defaultValue={defaultValue}>
      {choices.global && <NativeSelectOption value="global">Aucun périmètre</NativeSelectOption>}
      {choices.scopes.map((scope) => (
        <NativeSelectOption key={scope.id} value={scope.id}>
          {scope.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function VisibilitySelect({ id, defaultValue }: { id: string; defaultValue: Role }) {
  return (
    <NativeSelect id={id} name="minRole" defaultValue={defaultValue}>
      {VISIBILITY_OPTIONS.map((option) => (
        <NativeSelectOption key={option.value} value={option.value}>
          {option.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

type UploadOutcome = { name: string; ok: boolean; message: string };

/**
 * Uploads the chosen images one after the other, one file per request: a failure on one file
 * does not lose the others, and each request stays under the size limit of a single image.
 */
function UploadDialog({ options }: { options: ScopeChoices }) {
  const fetcher = useFetcher<{ ok: boolean; message: string }>();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [outcomes, setOutcomes] = useState<UploadOutcome[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  // The upload in progress: the file being sent and the shared fields of the form.
  const [run, setRun] = useState<{ index: number; fields: FormData } | null>(null);
  // The last answer taken into account. Each request is answered with a new object, so an
  // answer is read once and the one left over from the previous file is never read again.
  const lastAnswer = useRef<unknown>(null);

  function send(index: number, fields: FormData) {
    const file = files[index];
    if (!file) return;
    const body = new FormData();
    body.set('intent', 'upload');
    body.set('file', file);
    for (const field of ['altText', 'minRole', 'scopeId']) {
      const value = fields.get(field);
      if (value !== null) body.set(field, value);
    }
    lastAnswer.current = fetcher.data;
    setRun({ index, fields });
    fetcher.submit(body, { method: 'post', encType: 'multipart/form-data' });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (files.length === 0) {
      setOutcomes([{ name: '', ok: false, message: 'Choisissez une image à téléverser.' }]);
      return;
    }
    setOutcomes([]);
    send(0, new FormData(event.currentTarget));
  }

  useEffect(() => {
    if (!run) return;
    const answer = fetcher.data;
    if (fetcher.state !== 'idle' || !answer || answer === lastAnswer.current) return;
    lastAnswer.current = answer;
    const name = files[run.index]?.name ?? '';
    setOutcomes((all) => [...all, { name, ok: answer.ok, message: answer.message }]);
    if (run.index + 1 < files.length) {
      // Sending the next file follows the end of the previous request, which only the fetcher knows.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      send(run.index + 1, run.fields);
    } else {
      setRun(null);
      setFiles([]);
      formRef.current?.reset();
    }
    // `send` only reads `files`, which does not change while an upload runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const busy = run !== null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) setOutcomes([]);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="accent">Téléverser des images</Button>
      </DialogTrigger>
      <DialogContent>
        <form ref={formRef} onSubmit={onSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Téléverser des images</DialogTitle>
            <DialogDescription>
              JPG, PNG ou WebP, 10 Mo au maximum par image. Le texte alternatif, la visibilité et le
              périmètre choisis s’appliquent à toutes les images de cet envoi.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="upload-files">Images</Label>
            <Input
              id="upload-files"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="upload-alt">Texte alternatif</Label>
            <Input id="upload-alt" name="altText" required maxLength={300} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="upload-role">Visible par</Label>
            <VisibilitySelect id="upload-role" defaultValue={DEFAULT_MIN_ROLE} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="upload-scope">Périmètre</Label>
            <ScopeSelect
              id="upload-scope"
              choices={options}
              defaultValue={options.global ? 'global' : (options.scopes[0]?.id ?? '')}
            />
          </div>

          {outcomes.length > 0 && (
            <ul className="grid gap-1 text-sm" aria-live="polite">
              {outcomes.map((outcome, index) => (
                <li key={index} className={outcome.ok ? 'text-foreground' : 'text-destructive'}>
                  {outcome.name ? `${outcome.name} : ` : ''}
                  {outcome.message}
                </li>
              ))}
            </ul>
          )}

          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? 'Envoi en cours…' : 'Téléverser'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  image,
  visibilityOptions,
}: {
  image: MediaItem;
  visibilityOptions: ScopeChoices;
}) {
  const [open, setOpen] = useState(false);
  const scopeValue = image.scopeId ?? 'global';
  // The current scope is always offered, even to a manager who could not pick it again.
  const choices: ScopeChoices = {
    global: visibilityOptions.global || image.scopeId === null,
    scopes:
      image.scopeId && !visibilityOptions.scopes.some((scope) => scope.id === image.scopeId)
        ? [{ id: image.scopeId, name: image.scopeName ?? 'Périmètre' }, ...visibilityOptions.scopes]
        : visibilityOptions.scopes,
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          title="Modifier"
          aria-label={`Modifier l’image ${image.filename}`}
        >
          <Pencil aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <Form method="post" onSubmit={() => setOpen(false)} className="grid gap-4">
          <input type="hidden" name="intent" value="update" />
          <input type="hidden" name="id" value={image.id} />
          <DialogHeader>
            <DialogTitle>Modifier l’image</DialogTitle>
            <DialogDescription>{image.filename}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`alt-${image.id}`}>Texte alternatif</Label>
            <Input
              id={`alt-${image.id}`}
              name="altText"
              defaultValue={image.altText}
              required
              maxLength={300}
            />
          </div>
          {image.canChangeVisibility && (
            <>
              <div className="grid gap-2">
                <Label htmlFor={`role-${image.id}`}>Visible par</Label>
                <VisibilitySelect id={`role-${image.id}`} defaultValue={image.minRole} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`scope-${image.id}`}>Périmètre</Label>
                <ScopeSelect id={`scope-${image.id}`} choices={choices} defaultValue={scopeValue} />
              </div>
            </>
          )}
          <DialogFooter>
            <Button type="submit">Enregistrer</Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ image }: { image: MediaItem }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="destructive"
          size="icon-sm"
          title="Supprimer"
          aria-label={`Supprimer l’image ${image.filename}`}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <input type="hidden" name="id" value={image.id} />
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer l’image {image.filename} ?</AlertDialogTitle>
            <AlertDialogDescription>
              L’image et toutes ses tailles sont supprimées définitivement. Les pages qui
              l’utilisent n’afficheront plus rien à sa place.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Conserver l’image</AlertDialogCancel>
            <Button type="submit" variant="destructive">
              Supprimer l’image
            </Button>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
