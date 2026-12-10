import { MenuError } from '@hoopers-club/core/menus/errors';
import { saveMenu } from '@hoopers-club/core/menus/mutations.server';
import { getMenuForEditing } from '@hoopers-club/core/menus/queries.server';
import { canManageMenus } from '@hoopers-club/core/menus/rules';
import { data } from 'react-router';

import { menuActionError } from '~/features/menus/menu-errors';
import { MENU_TABS, MenusScreen } from '~/features/menus/menus-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.menus';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Menus – Administration – HoopersClub' }];
}

/** Only a global manager or admin changes the menus. A scoped manager is refused like any other rank. */
async function requireMenuManager(request: Request) {
  const access = await requireRole(request, 'manager');
  if (!canManageMenus(access.actor)) {
    throw new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
  }
  return access;
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireMenuManager(request);
  // `?menu=pied-de-page` picks the footer; anything else is the main menu.
  const param = new URL(request.url).searchParams.get('menu');
  const key = MENU_TABS.find((tab) => tab.param === param)?.key ?? 'main';
  return { menu: await getMenuForEditing(database.db, actor, key) };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireMenuManager(request);
  const form = await request.formData();
  const key = form.get('menu');
  const tree = form.get('tree');

  let input: unknown;
  try {
    input = JSON.parse(typeof tree === 'string' ? tree : '');
  } catch {
    return data(
      { ok: false, message: 'Les informations saisies ne sont pas valides.' },
      { status: 422 },
    );
  }

  try {
    await saveMenu(database.db, actor.userId, typeof key === 'string' ? key : '', input);
    return { ok: true, message: 'Le menu a été enregistré.' };
  } catch (error) {
    if (!(error instanceof MenuError)) throw error;
    const { status, message } = menuActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function MenusRoute({ loaderData, actionData }: Route.ComponentProps) {
  return <MenusScreen menu={loaderData.menu} result={actionData} />;
}
