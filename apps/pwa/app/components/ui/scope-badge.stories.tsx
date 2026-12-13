import type { Meta, StoryObj } from '@storybook/react-vite';

import { ScopeBadge } from '~/features/scopes/scope-badge';

const meta = { title: 'UI/Scope badge', component: ScopeBadge } satisfies Meta<typeof ScopeBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A scope label, or null for content without a scope. */
const SCOPES = ['Partenaires', 'Jeunes', 'Seniors', null];

const title = 'mb-2 text-sm font-semibold text-muted-foreground';
const cell = 'flex flex-wrap items-center gap-2';

/** The badge of a scope: grey, with a bookmark (crossed out without a scope), full and compact. */
export const Scopes: Story = {
  args: { label: 'Partenaires' },
  render: () => (
    <div className="grid gap-6">
      <section>
        <h2 className={title}>Complet</h2>
        <div className={cell}>
          {SCOPES.map((label) => (
            <ScopeBadge key={label ?? 'none'} label={label} />
          ))}
        </div>
      </section>
      <section>
        <h2 className={title}>Réduit (icône seule)</h2>
        <div className={cell}>
          {SCOPES.map((label) => (
            <ScopeBadge key={label ?? 'none'} label={label} compact />
          ))}
        </div>
      </section>
    </div>
  ),
};
