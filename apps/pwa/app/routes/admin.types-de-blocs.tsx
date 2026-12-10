import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Role } from '@hoopers-club/core/access/types';
import { LayoutError } from '@hoopers-club/core/layouts/errors';
import {
  createBlockTypeRule,
  deleteBlockTypeRule,
} from '@hoopers-club/core/layouts/mutations.server';
import { listBlockTypeRules } from '@hoopers-club/core/layouts/queries.server';
import { blockRegistry } from '@hoopers-club/core/layouts/registry';
import { CONTENT_TYPES, type ContentType } from '@hoopers-club/core/layouts/types';
import { data } from 'react-router';

import { BlockTypesScreen } from '~/features/layouts/block-types-screen';
import { layoutErrorMessage, layoutErrorStatus } from '~/features/layouts/layout-errors';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.types-de-blocs';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Types de blocs – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'admin');
  const [rules, scopes] = await Promise.all([
    listBlockTypeRules(database.db, actor),
    listScopes(database.db),
  ]);

  return {
    rules,
    blockTypes: blockRegistry.types().map((type) => ({
      type,
      label: blockRegistry.get(type)?.label ?? type,
    })),
    scopes: scopes.map((scope) => ({ id: scope.id, label: scope.label })),
  };
}

/** The text of a field, or an empty string. */
const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'admin');
  const form = await request.formData();

  try {
    switch (form.get('intent')) {
      case 'create': {
        const contentType = text(form, 'contentType');
        if (!(CONTENT_TYPES as readonly string[]).includes(contentType)) {
          throw new LayoutError('invalid_rule');
        }
        await createBlockTypeRule(database.db, actor, {
          contentType: contentType as ContentType,
          blockType: text(form, 'blockType'),
          scopeId: text(form, 'scopeId') || null,
          minRoleToAdd: (text(form, 'minRoleToAdd') || null) as Role | null,
        });
        return { ok: true, message: 'La règle a été ajoutée.' };
      }
      case 'delete': {
        await deleteBlockTypeRule(database.db, actor, text(form, 'id'));
        return { ok: true, message: 'La règle a été supprimée.' };
      }
      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    if (!(error instanceof LayoutError)) throw error;
    return data(
      { ok: false, message: layoutErrorMessage(error.code, error.reason) },
      { status: layoutErrorStatus(error.code) },
    );
  }
}

export default function BlockTypes({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <BlockTypesScreen
      rules={loaderData.rules}
      blockTypes={loaderData.blockTypes}
      scopes={loaderData.scopes}
      result={actionData}
    />
  );
}
