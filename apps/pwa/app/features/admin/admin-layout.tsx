import {
  Blocks,
  FileText,
  Images,
  LayoutDashboard,
  LogOut,
  Mail,
  Shapes,
  User,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Form, Link, NavLink } from 'react-router';

import { Button } from '~/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '~/components/ui/sidebar';
import { TooltipProvider } from '~/components/ui/tooltip';

import type { AdminNavItem } from './navigation';

const icons = {
  dashboard: LayoutDashboard,
  pages: FileText,
  media: Images,
  users: Users,
  invitations: Mail,
  scopes: Shapes,
  blockTypes: Blocks,
} satisfies Record<AdminNavItem['key'], unknown>;

type AdminLayoutProps = {
  user: { name: string; email: string };
  items: AdminNavItem[];
  children: ReactNode;
};

/** The frame of the administration: navigation on the side (a drawer on small screens). */
export function AdminLayout({ user, items, children }: AdminLayoutProps) {
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar>
          <SidebarHeader>
            <Link to="/admin" className="px-2 py-1 text-lg font-semibold">
              HoopersClub
            </Link>
            <p className="px-2 text-xs text-muted-foreground">Administration</p>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu aria-label="Administration">
                  {items.map((item) => {
                    const Icon = icons[item.key];
                    return (
                      <SidebarMenuItem key={item.key}>
                        <NavLink to={item.to} end={item.to === '/admin'}>
                          {({ isActive }) => (
                            <SidebarMenuButton asChild isActive={isActive}>
                              <span>
                                <Icon aria-hidden="true" />
                                {item.label}
                              </span>
                            </SidebarMenuButton>
                          )}
                        </NavLink>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <div className="px-2 text-sm">
              <p className="truncate font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
            <Button asChild variant="ghost" className="w-full justify-start">
              <NavLink to="/admin/compte">
                <User aria-hidden="true" />
                Mon compte
              </NavLink>
            </Button>
            <Form method="post" action="/auth/deconnexion">
              <Button type="submit" variant="outline" className="w-full">
                <LogOut aria-hidden="true" />
                Se déconnecter
              </Button>
            </Form>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger aria-label="Ouvrir ou fermer le menu" />
            <span className="font-semibold">Administration</span>
          </header>
          <main className="p-4 md:p-8">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
