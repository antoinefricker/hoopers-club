import type { Meta, StoryObj } from '@storybook/react-vite';
import { Spline } from 'lucide-react';
import { useState } from 'react';

import { Button } from './button';
import { Toggle } from './toggle';

const meta = {
  title: 'UI/Toggle',
  component: Toggle,
  args: { icon: Spline, pressed: false, onPressedChange: () => {} },
} satisfies Meta<typeof Toggle>;
export default meta;

type Story = StoryObj<typeof meta>;

const BACKGROUNDS = [
  { name: 'Fond blanc', color: '#ffffff' },
  { name: 'Fond orange (#d5c49a)', color: '#d5c49a' },
] as const;

/** A toggle that keeps its own state, so the story can be clicked. */
function StatefulToggle({
  initial,
  label,
}: {
  initial: boolean;
  /** Set for a button with a label and an icon; left out for an icon button. */
  label?: string;
}) {
  const [pressed, setPressed] = useState(initial);
  const name = pressed ? 'Masquer les poignées' : 'Afficher les poignées';

  return (
    <Toggle
      variant="outline"
      size={label === undefined ? 'icon' : 'default'}
      icon={Spline}
      aria-label={label === undefined ? name : undefined}
      pressed={pressed}
      onPressedChange={setPressed}
    >
      {label}
    </Toggle>
  );
}

const row = 'flex items-center gap-2';
const caption = 'w-20 shrink-0 text-xs text-muted-foreground';

function ButtonSet() {
  return (
    <div className="grid gap-6">
      <section className="grid gap-3">
        <h3 className="text-sm font-semibold">Libellé et icône</h3>
        <div className={row}>
          <span className={caption}>Par défaut</span>
          <Button variant="outline">
            <Spline aria-hidden="true" />
            Poignées
          </Button>
        </div>
        <div className={row}>
          <span className={caption}>Désactivé</span>
          <Button variant="outline" disabled>
            <Spline aria-hidden="true" />
            Poignées
          </Button>
        </div>
        <div className={row}>
          <span className={caption}>Bascule</span>
          <StatefulToggle initial={false} label="Poignées" />
          <StatefulToggle initial label="Poignées" />
        </div>
      </section>
      <section className="grid gap-3">
        <h3 className="text-sm font-semibold">Icône seule</h3>
        <div className={row}>
          <span className={caption}>Par défaut</span>
          <Button variant="outline" size="icon" aria-label="Poignées">
            <Spline aria-hidden="true" />
          </Button>
        </div>
        <div className={row}>
          <span className={caption}>Désactivé</span>
          <Button variant="outline" size="icon" aria-label="Poignées" disabled>
            <Spline aria-hidden="true" />
          </Button>
        </div>
        <div className={row}>
          <span className={caption}>Bascule</span>
          <StatefulToggle initial={false} />
          <StatefulToggle initial />
        </div>
      </section>
    </div>
  );
}

/**
 * The same set of buttons on a white and on an orange background: a button with a label and an
 * icon, then an icon button, each as a plain button, disabled, and as a toggle (off, then on).
 * The toggles can be clicked.
 */
export const OnWhiteAndOrange: Story = {
  render: () => (
    <div className="grid gap-4 md:grid-cols-2">
      {BACKGROUNDS.map(({ name, color }) => (
        <div
          key={name}
          className="grid gap-4 rounded-lg border p-6 text-foreground"
          style={{ backgroundColor: color }}
        >
          <h2 className="text-lg font-semibold">{name}</h2>
          <ButtonSet />
        </div>
      ))}
    </div>
  ),
};
