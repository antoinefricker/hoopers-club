import type { Role } from '@hoopers-club/core/access/types';
import { imageFitsBlock } from '@hoopers-club/core/layouts/rules';
import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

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

/** An image of the library, as a gallery editor keeps it. */
export type PickedImage = { id: string; altText: string; src: string };

type LibraryImage = PickedImage & { filename: string; minRole: Role };
type LibraryPage = { images: LibraryImage[]; total: number; page: number; pageSize: number };

type ImagePickerProps = {
  /** The images that are visible to those who see the block: nothing above this role. */
  blockMinRole: Role;
  /** Images the gallery already holds: they cannot be added twice. */
  takenIds: readonly string[];
  /** How many more images the gallery can take. */
  room: number;
  onPick(images: PickedImage[]): void;
  disabled?: boolean;
  /**
   * For an image that everyone sees, like the share image of a page: only public images can be
   * chosen, whatever `blockMinRole` says.
   */
  publicOnly?: boolean;
  /** The text of the button that opens the dialog. */
  label?: string;
};

/**
 * A dialog over the media library (`/admin/medias`, the same loader as the library screen, so
 * the same access rules): search, pages, and a choice of several images at once. An image the
 * block could not show to everyone who sees the block is listed but cannot be chosen.
 */
export function ImagePicker({
  blockMinRole,
  takenIds,
  room,
  onPick,
  disabled,
  publicOnly = false,
  label = 'Ajouter des images',
}: ImagePickerProps): ReactElement {
  const fetcher = useFetcher<LibraryPage>();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<Map<string, PickedImage>>(new Map());

  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (page > 1) params.set('page', String(page));
    void fetcher.load(`/admin/medias?${params.toString()}`);
    // `fetcher` changes with every answer: loading again on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, page]);

  const library = fetcher.data;
  const requiredRole: Role = publicOnly ? 'public' : blockMinRole;
  const lastPage = library ? Math.max(1, Math.ceil(library.total / library.pageSize)) : 1;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(String(new FormData(event.currentTarget).get('q') ?? '').trim());
    setPage(1);
  }

  function toggle(image: LibraryImage) {
    setChosen((current) => {
      const next = new Map(current);
      if (next.has(image.id)) next.delete(image.id);
      else if (next.size < room) {
        next.set(image.id, { id: image.id, altText: image.altText, src: image.src });
      }
      return next;
    });
  }

  function confirm() {
    onPick([...chosen.values()]);
    setChosen(new Map());
    setOpen(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setChosen(new Map());
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled || room <= 0}>
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Choisir des images</DialogTitle>
          <DialogDescription>
            {publicOnly
              ? 'Seules les images visibles par tout le monde peuvent être choisies.'
              : `Vous pouvez encore ajouter ${room} image${room > 1 ? 's' : ''} à cette galerie.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={search} className="flex gap-2" role="search">
          <Input name="q" type="search" defaultValue={query} aria-label="Rechercher une image" />
          <Button type="submit" variant="outline">
            Rechercher
          </Button>
        </form>

        {!library ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : library.images.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune image trouvée.</p>
        ) : (
          <ul className="grid max-h-96 grid-cols-2 gap-3 overflow-y-auto md:grid-cols-3">
            {library.images.map((image) => {
              const taken = takenIds.includes(image.id);
              const tooRestricted = !imageFitsBlock(image, requiredRole);
              const selected = chosen.has(image.id);
              const full = !selected && chosen.size >= room;
              return (
                <li key={image.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    disabled={taken || tooRestricted || full}
                    onClick={() => toggle(image)}
                    className="grid w-full gap-1 rounded-lg border p-2 text-left text-sm disabled:opacity-50 aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary"
                  >
                    <img
                      src={image.src}
                      alt=""
                      width={160}
                      height={120}
                      loading="lazy"
                      className="aspect-4/3 w-full rounded-md bg-muted object-cover"
                    />
                    <span className="truncate">{image.altText}</span>
                  </button>
                  {taken && <p className="text-xs text-muted-foreground">Déjà dans la galerie.</p>}
                  {!taken && tooRestricted && (
                    <p className="text-xs text-muted-foreground">
                      {publicOnly
                        ? 'Cette image n’est pas visible par tout le monde.'
                        : 'Visible par un rôle supérieur à celui du bloc.'}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {library && lastPage > 1 && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Précédent
            </Button>
            <span>
              Page {page} sur {lastPage}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= lastPage}
              onClick={() => setPage(page + 1)}
            >
              Suivant
            </Button>
          </div>
        )}

        <DialogFooter>
          <Button type="button" disabled={chosen.size === 0} onClick={confirm}>
            Ajouter la sélection ({chosen.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
