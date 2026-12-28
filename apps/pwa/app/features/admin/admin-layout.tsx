import { ChevronLeft, ChevronRight, LogOut, User } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Form, Link, NavLink } from 'react-router';

import { Button } from '~/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '~/components/ui/sidebar';
import { TooltipProvider } from '~/components/ui/tooltip';

import { adminIcons, siteIcon } from './icons';
import type { AdminNavItem } from './navigation';

/**
 * A section title: bold, followed by a horizontal line that never gets narrower than 25px.
 * In the collapsed rail only the line is left, so that the groups stay apart.
 */
const SECTION_TITLE_CLASS =
  "h-9 text-base font-semibold after:ml-3 after:h-px after:min-w-[25px] after:flex-1 after:bg-sidebar-border after:content-[''] group-data-[collapsible=icon]:mt-0 group-data-[collapsible=icon]:h-6 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:opacity-100 group-data-[collapsible=icon]:after:ml-0";

/** The text of a title, clipped (not removed) in the rail: screen readers still read it. */
function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <SidebarGroupLabel className={SECTION_TITLE_CLASS}>
      <span className="min-w-0 truncate group-data-[collapsible=icon]:sr-only">{children}</span>
    </SidebarGroupLabel>
  );
}

/** Folds the menu to its icon rail, or expands it. Desktop only: small screens use a drawer. */
function MenuToggle() {
  const { state, toggleSidebar } = useSidebar();
  const expanded = state === 'expanded';
  const label = expanded ? 'Réduire le menu' : 'Déployer le menu';
  const Icon = expanded ? ChevronLeft : ChevronRight;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      aria-expanded={expanded}
      title={label}
      onClick={toggleSidebar}
      className="hidden shrink-0 md:inline-flex"
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

type NavGroup = { section: string | undefined; items: AdminNavItem[] };

/** Consecutive items of the same section go under one title; an item without section stands alone. */
function groupItems(items: AdminNavItem[]): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (item.section !== undefined && last?.section === item.section) {
      last.items.push(item);
    } else {
      groups.push({ section: item.section, items: [item] });
    }
  }
  return groups;
}

function NavItem({ item }: { item: AdminNavItem }) {
  const Icon = adminIcons[item.key];
  return (
    <SidebarMenuItem>
      <NavLink to={item.to} end={item.to === '/admin'}>
        {({ isActive }) => (
          <SidebarMenuButton asChild isActive={isActive}>
            <span>
              <Icon aria-hidden="true" className={isActive ? 'text-brand' : undefined} />
              {item.label}
            </span>
          </SidebarMenuButton>
        )}
      </NavLink>
    </SidebarMenuItem>
  );
}

/** The public site, listed right under the dashboard and opened in a new tab. */
function SiteItem() {
  const Icon = siteIcon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link to="/" target="_blank" rel="noopener noreferrer">
          <Icon aria-hidden="true" />
          Accéder au site
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

type AdminLayoutProps = {
  user: { name: string };
  items: AdminNavItem[];
  /** Whether the menu starts expanded (read from the cookie by the route loader). */
  defaultOpen?: boolean;
  children: ReactNode;
};

/** The frame of the administration: navigation on the side (a drawer on small screens). */
export function AdminLayout({ user, items, defaultOpen = true, children }: AdminLayoutProps) {
  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={defaultOpen}>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:flex-col">
              <Link
                to="/admin"
                className="px-2 py-1 text-lg font-semibold group-data-[collapsible=icon]:px-0"
              >
                {/* The full name stays for screen readers; the rail shows a short mark. */}
                <span className="group-data-[collapsible=icon]:sr-only">HoopersClub</span>
                <span aria-hidden="true" className="hidden group-data-[collapsible=icon]:inline">
                  H
                </span>
              </Link>
              <MenuToggle />
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu aria-label="Administration">
                  {groupItems(items).map((group) =>
                    group.section === undefined ? (
                      group.items.map((item) => (
                        <Fragment key={item.key}>
                          <NavItem item={item} />
                          {item.key === 'dashboard' ? <SiteItem /> : null}
                        </Fragment>
                      ))
                    ) : (
                      <SidebarMenuItem key={group.section} className="mt-4">
                        <SectionTitle>{group.section}</SectionTitle>
                        <SidebarMenu aria-label={group.section}>
                          {group.items.map((item) => (
                            <NavItem key={item.key} item={item} />
                          ))}
                        </SidebarMenu>
                      </SidebarMenuItem>
                    ),
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <SectionTitle>{user.name}</SectionTitle>
            <SidebarMenu aria-label="Compte">
              <SidebarMenuItem>
                <NavLink to="/admin/compte">
                  {({ isActive }) => (
                    <SidebarMenuButton asChild isActive={isActive}>
                      <span>
                        <User aria-hidden="true" className={isActive ? 'text-brand' : undefined} />
                        Mon compte
                      </span>
                    </SidebarMenuButton>
                  )}
                </NavLink>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <Form method="post" action="/auth/deconnexion">
                  <SidebarMenuButton type="submit">
                    <LogOut aria-hidden="true" />
                    Se déconnecter
                  </SidebarMenuButton>
                </Form>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger aria-label="Ouvrir ou fermer le menu" />
            <span className="font-semibold">Administration</span>
          </header>
          <main className="p-4 md:p-8">
            <div className="max-w-[1200px]">{children}</div>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
