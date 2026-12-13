import {
  createCategory,
  createTag,
  deleteCategory,
  deleteTag,
  updateCategory,
  updateTag,
} from '@hoopers-club/core/posts/mutations.server';
import { listCategories, listTags } from '@hoopers-club/core/posts/queries.server';
import { canManageTaxonomy } from '@hoopers-club/core/posts/rules';
import { data } from 'react-router';

import { taxonomyActionError } from '~/features/posts/post-errors';
import { TaxonomyScreen } from '~/features/posts/taxonomy-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.categories';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Catégories et étiquettes – Administration – HoopersClub' }];
}

/** A page number: a positive integer, else the first page. */
function pageOf(value: string | null): number {
  const requested = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(requested) && requested > 0 ? requested : 1;
}

// Only a global manager or admin manages the vocabulary. The mutations check it again.
export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'manager');
  if (!canManageTaxonomy(actor)) throw new Response('Forbidden', { status: 403 });

  const search = new URL(request.url).searchParams;
  const params = {
    categories: { query: search.get('cq')?.trim() ?? '', page: pageOf(search.get('cpage')) },
    tags: { query: search.get('tq')?.trim() ?? '', page: pageOf(search.get('tpage')) },
  };
  const [categories, tags] = await Promise.all([
    listCategories(database.db, params.categories),
    listTags(database.db, params.tags),
  ]);
  return { categories, tags, params };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'manager');
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '');
  const kind: 'tag' | 'category' = text('kind') === 'tag' ? 'tag' : 'category';
  const intent = text('intent');
  const id = text('id');
  const input = { slug: text('slug'), label: text('label') };
  const noun = kind === 'tag' ? 'L’étiquette' : 'La catégorie';

  try {
    switch (intent) {
      case 'create': {
        const created = await (kind === 'tag' ? createTag : createCategory)(
          database.db,
          actor,
          input,
        );
        return {
          ok: true,
          kind,
          intent: 'create' as const,
          message: `${noun} « ${created.label} » a été créée.`,
        };
      }
      case 'update': {
        const updated = await (kind === 'tag' ? updateTag : updateCategory)(
          database.db,
          actor,
          id,
          input,
        );
        return {
          ok: true,
          kind,
          intent: 'update' as const,
          id,
          message: `${noun} « ${updated.label} » a été enregistrée.`,
        };
      }
      case 'delete': {
        if (kind === 'tag') {
          const { removedFromPosts } = await deleteTag(database.db, actor, id);
          return {
            ok: true,
            kind,
            intent: 'delete' as const,
            message:
              removedFromPosts > 0
                ? `L’étiquette a été supprimée et retirée de ${removedFromPosts} ${removedFromPosts > 1 ? 'articles' : 'article'}.`
                : 'L’étiquette a été supprimée.',
          };
        }
        await deleteCategory(database.db, actor, id);
        return {
          ok: true,
          kind,
          intent: 'delete' as const,
          message: 'La catégorie a été supprimée.',
        };
      }
      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    const { status, message } = taxonomyActionError(error);
    // The kind, the intent and the id tell the screen which dialog the failure belongs to.
    return data(
      {
        ok: false,
        kind,
        intent:
          intent === 'create' || intent === 'update' || intent === 'delete' ? intent : undefined,
        id: intent === 'update' ? id : undefined,
        message,
      },
      { status },
    );
  }
}

export default function Taxonomy({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <TaxonomyScreen
      categories={loaderData.categories}
      tags={loaderData.tags}
      params={loaderData.params}
      result={actionData}
    />
  );
}
