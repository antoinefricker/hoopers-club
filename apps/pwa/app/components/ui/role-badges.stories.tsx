import type { Role } from '@hoopers-club/core/access/types';
import { ROLES } from '@hoopers-club/core/access/types';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { cn } from 'cn';
import { Eye, Globe, type LucideIcon, PencilLine, ShieldCheck, UserCog, Users } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Badge } from '~/components/ui/badge';
import { ROLE_LABELS } from '~/features/access/roles';

/**
 * PROPOSAL, not used by the app yet. A badge for each role, with an icon, to compare the options
 * before one is built as a component. Every role is blue, without a border: the icon tells the
 * roles apart.
 */
const meta = { title: 'UI/Role badges' } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

type Proposal = {
  icon: LucideIcon;
  variant: ComponentProps<typeof Badge>['variant'];
  /** What the role can do, as a short reminder. */
  meaning: string;
};

const PROPOSAL: Record<Role, Proposal> = {
  admin: { icon: ShieldCheck, variant: 'info', meaning: 'Tout, y compris les comptes' },
  manager: { icon: UserCog, variant: 'info', meaning: 'Gère les contenus et les accès' },
  editor: { icon: PencilLine, variant: 'info', meaning: 'Écrit et modifie les contenus' },
  member: { icon: Users, variant: 'info', meaning: 'Participe à la vie du club' },
  viewer: { icon: Eye, variant: 'info', meaning: 'Compte connecté, lecture seule' },
  public: { icon: Globe, variant: 'info', meaning: 'Visiteur sans compte' },
};

function RoleBadge({
  level,
  compact = false,
  scope,
}: {
  level: Role;
  compact?: boolean;
  /** The scope it is limited to, or nothing for a global role. */
  scope?: string;
}) {
  const { icon: Icon, variant } = PROPOSAL[level];
  const label = scope ? `${ROLE_LABELS[level]} · ${scope}` : ROLE_LABELS[level];
  return (
    <Badge
      variant={variant}
      title={compact ? label : undefined}
      className={cn(compact && 'size-6 px-0')}
    >
      <Icon aria-hidden="true" />
      {compact ? <span className="sr-only">{label}</span> : label}
    </Badge>
  );
}

const title = 'mb-2 text-sm font-semibold text-muted-foreground';
const cell = 'flex flex-wrap items-center gap-2';

/** Each role in full, in rank order, then icon only. */
export const Roles: Story = {
  render: () => (
    <div className="grid gap-6">
      <section>
        <h2 className={title}>Complet</h2>
        <div className={cell}>
          {ROLES.map((role) => (
            <RoleBadge key={role} level={role} />
          ))}
        </div>
      </section>
      <section>
        <h2 className={title}>Réduit (icône seule)</h2>
        <div className={cell}>
          {ROLES.map((role) => (
            <RoleBadge key={role} level={role} compact />
          ))}
        </div>
      </section>
    </div>
  ),
};

/** The same, with what each role stands for. */
export const Legend: Story = {
  render: () => (
    <table className="text-sm">
      <tbody>
        {ROLES.map((role) => (
          <tr key={role}>
            <td className="py-1 pr-6">
              <RoleBadge level={role} />
            </td>
            <td className="py-1 text-muted-foreground">{PROPOSAL[role].meaning}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
};

/** Roles given on a scope, as the users list shows them ("Éditeur · Partenaires"). */
export const WithScope: Story = {
  render: () => (
    <div className={cell}>
      <RoleBadge level="admin" scope="global" />
      <RoleBadge level="manager" scope="Partenaires" />
      <RoleBadge level="editor" scope="Jeunes" />
      <RoleBadge level="member" scope="Jeunes" />
    </div>
  ),
};
