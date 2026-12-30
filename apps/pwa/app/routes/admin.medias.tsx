import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Role } from '@hoopers-club/core/access/types';
import { MAX_UPLOAD_BYTES } from '@hoopers-club/core/media/constants';
import { MediaError } from '@hoopers-club/core/media/errors';
import { deleteImage, updateImage, uploadImage } from '@hoopers-club/core/media/mutations.server';
import { listImages } from '@hoopers-club/core/media/queries.server';
import {
  canChangeImageVisibility,
  canDeleteImage,
  canEditImage,
  filterableRoles,
  manageableScopes,
  uploadableScopes,
} from '@hoopers-club/core/media/rules';
import type { ImagePatch } from '@hoopers-club/core/media/types';
import { imageUrl } from '@hoopers-club/core/media/urls';
import { imageUsage } from '@hoopers-club/core/media/usage.server';
import { data, redirect } from 'react-router';

import { mediaActionError, mediaErrorMessage } from '~/features/media/media-errors';
import { MediaScreen } from '~/features/media/media-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';
import { storage } from '~/lib/storage.server';

import type { Route } from './+types/admin.medias';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Médias – Administration – HoopersClub' }];
}

/** The page number of the URL, or the first page when it is missing or not a positive integer. */
function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() ?? '';
  // Only a level the user can filter by counts: anything else shows every level.
  const roleFilters = filterableRoles(actor);
  const asked = url.searchParams.get('minRole');
  const minRole: Role | '' = roleFilters.find((role) => role === asked) ?? '';

  const askedViewer = url.searchParams.get('visibleBy');
  const visibleBy: Role | '' = roleFilters.find((role) => role === askedViewer) ?? '';

  const scopes = await listScopes(database.db);
  // `global` is "no scope"; an id that is not a scope shows every scope.
  const askedScope = url.searchParams.get('scope');
  const scopeFilter =
    askedScope === 'global' || scopes.some((scope) => scope.id === askedScope)
      ? (askedScope ?? '')
      : '';
  const library = await listImages(database.db, actor, {
    ...(query ? { query } : {}),
    ...(minRole ? { minRole } : {}),
    ...(visibleBy ? { visibleBy } : {}),
    ...(scopeFilter ? { scopeId: scopeFilter === 'global' ? null : scopeFilter } : {}),
    page: readPage(url.searchParams.get('page')),
  });
  // A page past the end (the last image of a page was deleted) goes to the last page.
  const lastPage = Math.max(1, Math.ceil(library.total / library.pageSize));
  if (library.total > 0 && library.page > lastPage) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (minRole) params.set('minRole', minRole);
    if (scopeFilter) params.set('scope', scopeFilter);
    if (visibleBy) params.set('visibleBy', visibleBy);
    if (lastPage > 1) params.set('page', String(lastPage));
    const search = params.toString();
    throw redirect(search ? `/admin/medias?${search}` : '/admin/medias');
  }
  const usage = await imageUsage(
    database.db,
    library.images.map((image) => image.id),
  );
  const scopeLabel = new Map(scopes.map((scope) => [scope.id, scope.label]));
  const choices = (offered: { global: boolean; scopeIds: string[] }) => ({
    global: offered.global,
    scopes: scopes
      .filter((scope) => offered.scopeIds.includes(scope.id))
      .map((scope) => ({ id: scope.id, label: scope.label })),
  });

  return {
    images: library.images.map((image) => ({
      ...image,
      src: imageUrl(storage, image, '320'),
      scopeLabels: image.scopeIds.map((id) => scopeLabel.get(id) ?? 'Périmètre supprimé'),
      canEdit: canEditImage(actor, image).allowed,
      canChangeVisibility: canChangeImageVisibility(actor, image, {
        minRole: image.minRole,
        scopeIds: image.scopeIds,
      }).allowed,
      canDelete: canDeleteImage(actor, image).allowed,
      usage: {
        blocks: usage.get(image.id)?.blocks ?? 0,
        publicBlocks: usage.get(image.id)?.publicBlocks ?? 0,
      },
    })),
    query,
    minRole,
    roleFilters,
    scopeFilter,
    visibleBy,
    scopeFilters: scopes.map((scope) => ({ id: scope.id, label: scope.label })),
    total: library.total,
    page: library.page,
    pageSize: library.pageSize,
    uploadOptions: choices(uploadableScopes(actor, scopes)),
    visibilityOptions: choices(manageableScopes(actor, scopes)),
  };
}

/** The scopes ticked in a form: one `scopeIds` field each. None means "no scope". */
function readScopes(form: FormData): string[] {
  return [
    ...new Set(
      form.getAll('scopeIds').filter((id): id is string => typeof id === 'string' && id !== ''),
    ),
  ];
}

/**
 * The form fields and the file travel in one body, so the limit of the body is the one of the
 * file plus some room for the fields. Core checks the exact size of the file.
 */
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 512 * 1024;

/** The body of the request, or null as soon as it is longer than `limit` bytes. */
async function readWithin(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      // Not cancelled: the server drops what is left once the answer is sent.
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');

  const tooLarge = () =>
    data({ ok: false, message: mediaErrorMessage(new MediaError('too_large')) }, { status: 413 });

  const announced = Number(request.headers.get('content-length'));
  if (Number.isFinite(announced) && announced > MAX_BODY_BYTES) return tooLarge();

  // The length may be missing (chunked requests): read the body as a stream and stop at the limit,
  // so a huge body never sits in memory.
  const body = await readWithin(request, MAX_BODY_BYTES);
  if (body === null) return tooLarge();
  const form = await new Response(body, {
    headers: { 'content-type': request.headers.get('content-type') ?? '' },
  }).formData();
  try {
    switch (form.get('intent')) {
      case 'upload': {
        const file = form.get('file');
        // A browser sends an empty unnamed file when none was chosen.
        if (!(file instanceof File) || (file.name === '' && file.size === 0)) {
          return data(
            { ok: false, message: 'Choisissez une image à téléverser.' },
            { status: 400 },
          );
        }
        const image = await uploadImage(database.db, storage, actor, {
          file: { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) },
          altText: String(form.get('altText') ?? ''),
          minRole: String(form.get('minRole') ?? '') as Role,
          scopeIds: readScopes(form),
        });
        return {
          ok: true,
          intent: 'upload' as const,
          message: `L’image « ${image.filename} » a été ajoutée.`,
        };
      }

      case 'update': {
        const patch: ImagePatch = {};
        if (form.has('altText')) patch.altText = String(form.get('altText'));
        if (form.has('minRole')) patch.minRole = String(form.get('minRole')) as Role;
        // An empty list is a valid answer, so the form says whether the scopes were part of it.
        if (form.has('visibility')) patch.scopeIds = readScopes(form);
        await updateImage(database.db, storage, actor, String(form.get('id') ?? ''), patch);
        return {
          ok: true,
          intent: 'update' as const,
          message: 'Les modifications ont été enregistrées.',
        };
      }

      case 'delete':
        await deleteImage(database.db, storage, actor, String(form.get('id') ?? ''));
        return { ok: true, intent: 'delete' as const, message: 'L’image a été supprimée.' };

      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    const { status, message } = mediaActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function Medias({ loaderData, actionData }: Route.ComponentProps) {
  return <MediaScreen {...loaderData} result={actionData} />;
}
