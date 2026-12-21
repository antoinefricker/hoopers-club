import { ASSIGNABLE_ROLES, type Role, ROLES } from '@hoopers-club/core/access/types';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Fragment } from 'react';

import { RoleBadge } from '~/features/access/role-badge';

/** A global role is light blue, a scoped one light grey; the icon tells the roles apart. */
const meta = { title: 'UI/Role badges', component: RoleBadge } satisfies Meta<typeof RoleBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

/** What each role can do, as a short reminder. */
const MEANING: Record<Role, string> = {
  admin: 'Tout, y compris les comptes',
  manager: 'Gère les contenus et les accès',
  editor: 'Écrit et modifie les contenus',
  member: 'Participe à la vie du club',
  viewer: 'Compte connecté, lecture seule',
  public: 'Visiteur sans compte',
};

/** An admin is always global, so only the other assignable roles are shown on a scope. */
const SCOPED_ROLES = ASSIGNABLE_ROLES.filter((role) => role !== 'admin');
const SCOPES = ['Jeunes', 'Partenaires'];

const title = 'mb-2 text-sm font-semibold text-muted-foreground';
const cell = 'flex flex-wrap items-center gap-2';

/** Each role in full, in rank order, then icon only; global first, then on a scope. */
export const Roles: Story = {
  args: { level: 'admin' },
  render: () => (
    <div className="grid gap-6">
      <section>
        <h2 className={title}>Complet (global)</h2>
        <div className={cell}>
          {ROLES.map((role) => (
            <RoleBadge key={role} level={role} />
          ))}
        </div>
      </section>
      <section>
        <h2 className={title}>Réduit (global, icône seule)</h2>
        <div className={cell}>
          {ROLES.map((role) => (
            <RoleBadge key={role} level={role} compact />
          ))}
        </div>
      </section>
      <section>
        <h2 className={title}>Complet avec périmètre</h2>
        <div className={cell}>
          {SCOPED_ROLES.flatMap((role) =>
            SCOPES.map((scope) => (
              <RoleBadge key={`${role}-${scope}`} level={role} scope={scope} />
            )),
          )}
        </div>
      </section>
      <section>
        <h2 className={title}>Réduit avec périmètre (icône et périmètre)</h2>
        <div className={cell}>
          {SCOPED_ROLES.flatMap((role) =>
            SCOPES.map((scope) => (
              <RoleBadge key={`${role}-${scope}`} level={role} scope={scope} compact />
            )),
          )}
        </div>
      </section>
      <section>
        <h2 className={title}>Avec bouton supprimer</h2>
        <div className={cell}>
          <RoleBadge level="manager" onRemove={() => {}} />
          <RoleBadge level="editor" scope="Jeunes" onRemove={() => {}} />
          <RoleBadge level="member" compact onRemove={() => {}} />
          <RoleBadge level="editor" scope="Partenaires" compact onRemove={() => {}} />
        </div>
      </section>
    </div>
  ),
};

/** The same, with what each role stands for. */
export const Legend: Story = {
  args: { level: 'admin' },
  render: () => (
    <div className="grid grid-cols-[max-content_1fr] items-center gap-x-12 gap-y-4 text-sm">
      {ROLES.map((role) => (
        <Fragment key={role}>
          <RoleBadge level={role} />
          <span className="text-muted-foreground">{MEANING[role]}</span>
        </Fragment>
      ))}
    </div>
  ),
};
