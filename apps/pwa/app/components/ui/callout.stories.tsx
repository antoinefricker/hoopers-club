import type { Meta, StoryObj } from '@storybook/react-vite';
import { Info } from 'lucide-react';

import { Callout } from './callout';

const meta = { title: 'UI/Callout', component: Callout } satisfies Meta<typeof Callout>;
export default meta;

type Story = StoryObj<typeof meta>;

const VARIANTS = ['default', 'error', 'warning', 'success', 'info'] as const;

/** Without a title, the box is a plain container. */
export const Plain: Story = {
  render: () => (
    <div className="grid max-w-xl gap-3">
      {VARIANTS.map((variant) => (
        <Callout key={variant} variant={variant}>
          Contenu de la boîte ({variant}).
        </Callout>
      ))}
    </div>
  ),
};

/** With a title, the box collapses. */
export const Collapsible: Story = {
  render: () => (
    <div className="grid max-w-xl gap-3">
      {VARIANTS.map((variant) => (
        <Callout key={variant} variant={variant} title={`Titre (${variant})`}>
          Contenu de la boîte repliable.
        </Callout>
      ))}
    </div>
  ),
};

/** The icon is optional: nothing is shown before the title unless `icon` is given. */
export const WithIcon: Story = {
  args: { variant: 'info', title: 'Avec icône', icon: <Info />, children: 'Contenu.' },
};

export const ClosedByDefault: Story = {
  args: { variant: 'info', title: 'Plus de détails', defaultOpen: false, children: 'Contenu.' },
};
