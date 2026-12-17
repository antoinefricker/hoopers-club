import { countDashboardFigures } from '@hoopers-club/core/dashboard/queries.server';
import type { LucideIcon } from 'lucide-react';
import { UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Badge } from '~/components/ui/badge';
import { Card, CardDescription, CardTitle } from '~/components/ui/card';
import { figureText, isFigure } from '~/features/admin/figures';
import { adminIcons, siteIcon } from '~/features/admin/icons';
import { adminNavigation, type AdminNavItem, adminPermissions } from '~/features/admin/navigation';
import { accountPageData } from '~/lib/account.server';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin._index';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Tableau de bord – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const access = await requireRole(request, 'editor');
  const { actor } = access;
  const permissions = adminPermissions(actor);
  const figures = await countDashboardFigures(database.db, actor, permissions);
  const { user, roles } = await accountPageData(access, request);
  return { permissions, figures, account: { name: user.name, roles } };
}

// Every editor sees this card first, on half of its row (the account card takes the other half),
// whatever the sections they manage. It is not in the navigation.
const siteCard = {
  key: 'site',
  label: 'Accéder au site',
  to: '/',
  icon: siteIcon,
  description: 'Voir le site tel que le voient les visiteurs.',
};

// Sections left out of the dashboard: they stay in the menu.
const HIDDEN_KEYS = new Set<AdminNavItem['key']>([
  'dashboard',
  'blockTypes',
  'scopes',
  'redirects',
]);

type DashboardCard = Pick<AdminNavItem, 'label' | 'to' | 'description'> & {
  key: string;
  icon: LucideIcon;
  /** How many there are, as a short phrase, for the sections that count. */
  figure?: string;
  /** Extra content under the description, for the cards that are not a section. */
  extra?: ReactNode;
};

function DashboardLink({ item }: { item: DashboardCard }) {
  return (
    <Link
      to={item.to}
      className="block h-full rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
    >
      <Card className="h-full flex-row items-center gap-0 py-0 transition-colors hover:bg-muted">
        <div className="flex w-24 shrink-0 items-center justify-center text-brand">
          <item.icon aria-hidden="true" className="size-12" />
        </div>
        <div className="grid min-w-0 flex-1 gap-1 py-4 pr-4">
          <CardTitle role="heading" aria-level={3}>
            {item.label}
          </CardTitle>
          <CardDescription>{item.description}</CardDescription>
          {item.figure ? <p className="text-sm font-medium">{item.figure}</p> : null}
          {item.extra}
        </div>
      </Card>
    </Link>
  );
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const sections = adminNavigation(loaderData.permissions)
    .filter((item) => !HIDDEN_KEYS.has(item.key))
    .map((item) => {
      const total = isFigure(item.key) ? loaderData.figures[item.key] : undefined;
      return {
        ...item,
        icon: adminIcons[item.key],
        figure:
          total === undefined || !isFigure(item.key) ? undefined : figureText(item.key, total),
      };
    });
  // Same hierarchy as the menu: items grouped under the title of their section.
  const groups = [...new Set(sections.map((item) => item.section))].map((section) => ({
    section,
    items: sections.filter((item) => item.section === section),
  }));

  const accountCard: DashboardCard = {
    key: 'account',
    label: 'Votre compte',
    to: '/admin/compte',
    icon: UserRound,
    description: loaderData.account.name,
    extra: (
      <div className="flex flex-wrap items-center gap-1">
        {loaderData.account.roles.map((role) => (
          <Badge key={role} variant="secondary">
            {role}
          </Badge>
        ))}
      </div>
    ),
  };

  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-bold">Tableau de bord</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <DashboardLink item={siteCard} />
        <DashboardLink item={accountCard} />
      </div>
      {groups.map((group) => (
        <section key={group.section ?? 'other'} className="grid gap-4">
          {group.section ? <h2 className="text-lg font-semibold">{group.section}</h2> : null}
          <ul className="grid gap-4 sm:grid-cols-2">
            {group.items.map((item) => (
              <li key={item.key}>
                <DashboardLink item={item} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
