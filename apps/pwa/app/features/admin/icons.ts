import {
  Blocks,
  FileText,
  Globe,
  Images,
  LayoutDashboard,
  ListTree,
  Mail,
  Newspaper,
  PanelTop,
  Route,
  Shapes,
  Signpost,
  Tags,
  Users,
} from 'lucide-react';

import type { AdminNavItem } from './navigation';

/** The icon of each administration section, shared by the menu and the dashboard. */
export const adminIcons = {
  dashboard: LayoutDashboard,
  pages: FileText,
  posts: Newspaper,
  plays: Route,
  taxonomy: Tags,
  media: Images,
  users: Users,
  invitations: Mail,
  scopes: Shapes,
  blockTypes: Blocks,
  siteHeader: PanelTop,
  menus: ListTree,
  redirects: Signpost,
} satisfies Record<AdminNavItem['key'], unknown>;

/** The icon of the link to the public site. */
export const siteIcon = Globe;
