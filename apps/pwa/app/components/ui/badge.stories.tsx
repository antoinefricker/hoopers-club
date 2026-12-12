import type { Meta, StoryObj } from '@storybook/react-vite';
import { Check } from 'lucide-react';

import { PUBLICATION_STATE_LABELS, type PublicationState } from '~/features/pages/publication';
import { PublicationBadge } from '~/features/pages/publication-badge';

import { Badge } from './badge';

const meta = { title: 'UI/Badge', component: Badge } satisfies Meta<typeof Badge>;
export default meta;

type Story = StoryObj<typeof meta>;

const NEUTRAL = ['default', 'secondary', 'outline', 'ghost', 'link'] as const;
const STATUS = [
  { name: 'Erreur / suppression', bordered: 'destructive-bordered', light: 'destructive' },
  { name: 'Succès', bordered: 'success-bordered', light: 'success' },
  { name: 'Information', bordered: 'info-bordered', light: 'info' },
  { name: 'Alerte', bordered: 'warning-bordered', light: 'warning' },
] as const;

const title = 'mb-2 text-sm font-semibold text-muted-foreground';
const cell = 'flex flex-wrap items-center gap-2';

/** Every variant of the neutral palette. */
export const Neutral: Story = {
  render: () => (
    <section>
      <h2 className={title}>Variantes</h2>
      <div className={cell}>
        {NEUTRAL.map((variant) => (
          <Badge key={variant} variant={variant}>
            {variant}
          </Badge>
        ))}
      </div>
    </section>
  ),
};

/** The colors of the palette, in the light version and, then with a border of the full color. */
export const StatusColors: Story = {
  render: () => (
    <div className="grid gap-6">
      {STATUS.map(({ name, bordered, light }) => (
        <section key={name}>
          <h2 className={title}>{name}</h2>
          <div className={cell}>
            <Badge variant={light}>{light} (clair)</Badge>
            <Badge variant={light}>
              <Check aria-hidden="true" />
              Avec icône
            </Badge>
            {bordered && <Badge variant={bordered}>{bordered}</Badge>}
          </div>
        </section>
      ))}
    </div>
  ),
};

/** The badge of each publication state, in full and compact (icon only), as the pages list shows it. */
export const PublicationStates: Story = {
  render: () => {
    const states = Object.keys(PUBLICATION_STATE_LABELS) as PublicationState[];
    return (
      <div className="grid gap-6">
        <section>
          <h2 className={title}>Complet</h2>
          <div className={cell}>
            {states.map((state) => (
              <PublicationBadge key={state} state={state} />
            ))}
          </div>
        </section>
        <section>
          <h2 className={title}>Réduit (icône seule)</h2>
          <div className={cell}>
            {states.map((state) => (
              <PublicationBadge key={state} state={state} compact />
            ))}
          </div>
        </section>
      </div>
    );
  },
};
