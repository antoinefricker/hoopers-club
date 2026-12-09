import type { Meta, StoryObj } from '@storybook/react-vite';
import { Plus, Trash2 } from 'lucide-react';

import { Button } from './button';

const meta = { title: 'UI/Button', component: Button } satisfies Meta<typeof Button>;
export default meta;

type Story = StoryObj<typeof meta>;

const NEUTRAL = ['default', 'secondary', 'outline', 'ghost', 'link'] as const;
const STATUS = [
  { variant: 'destructive', name: 'Erreur / suppression' },
  { variant: 'success', name: 'Succès' },
  { variant: 'info', name: 'Information' },
  { variant: 'warning', name: 'Alerte' },
  { variant: 'accent', name: 'Accent (boutons d’ajout)' },
] as const;
const SIZES = ['xs', 'sm', 'default', 'lg'] as const;

const cell = 'flex flex-wrap items-center gap-2';
const title = 'mb-2 text-sm font-semibold text-muted-foreground';

/** Every variant of the neutral palette. */
export const Neutral: Story = {
  render: () => (
    <div className="grid gap-6">
      <section>
        <h2 className={title}>Variantes</h2>
        <div className={cell}>
          {NEUTRAL.map((variant) => (
            <Button key={variant} variant={variant}>
              {variant}
            </Button>
          ))}
        </div>
      </section>
      <section>
        <h2 className={title}>Désactivées</h2>
        <div className={cell}>
          {NEUTRAL.map((variant) => (
            <Button key={variant} variant={variant} disabled>
              {variant}
            </Button>
          ))}
        </div>
      </section>
    </div>
  ),
};

/** The colors of the palette: one row per color, with the states and sizes of the buttons. */
export const StatusColors: Story = {
  render: () => (
    <div className="grid gap-8">
      {STATUS.map(({ variant, name }) => (
        <section key={variant} className="grid gap-4">
          <h2 className="text-lg font-semibold">
            {name} <span className="text-sm font-normal text-muted-foreground">({variant})</span>
          </h2>
          <div>
            <h3 className={title}>États</h3>
            <div className={cell}>
              <Button variant={variant}>Normal</Button>
              <Button variant={variant} disabled>
                Désactivé
              </Button>
              <Button variant={variant}>
                <Plus aria-hidden="true" />
                Avec icône
              </Button>
              <Button variant={variant} size="icon-sm" aria-label="Bouton icône">
                <Trash2 aria-hidden="true" />
              </Button>
              <Button variant={variant} size="icon-sm" disabled aria-label="Bouton icône désactivé">
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div>
            <h3 className={title}>Tailles</h3>
            <div className={cell}>
              {SIZES.map((size) => (
                <Button key={size} variant={variant} size={size}>
                  {size}
                </Button>
              ))}
            </div>
          </div>
        </section>
      ))}
    </div>
  ),
};
