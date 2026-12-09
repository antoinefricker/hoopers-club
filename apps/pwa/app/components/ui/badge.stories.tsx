import type { Meta, StoryObj } from '@storybook/react-vite';
import { Check } from 'lucide-react';

import { BADGE_VARIANT, STATE_ICON } from '~/features/pages/pages-screen';
import { PUBLICATION_STATE_LABELS, type PublicationState } from '~/features/pages/publication';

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

/** The badge of each publication state, as the list of the pages shows it. */
function PublicationBadge({ state }: { state: PublicationState }) {
  const Icon = STATE_ICON[state];
  return (
    <Badge variant={BADGE_VARIANT[state]}>
      <Icon aria-hidden="true" />
      {PUBLICATION_STATE_LABELS[state]}
    </Badge>
  );
}

export const PublicationStates: Story = {
  render: () => (
    <section>
      <h2 className={title}>États de publication</h2>
      <div className={cell}>
        {(Object.keys(PUBLICATION_STATE_LABELS) as PublicationState[]).map((state) => (
          <PublicationBadge key={state} state={state} />
        ))}
      </div>
    </section>
  ),
};
