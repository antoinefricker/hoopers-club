import type { Meta, StoryObj } from '@storybook/react-vite';
import { toast } from 'sonner';

import { Button } from './button';
import { TOAST_DURATION, Toaster } from './sonner';

const meta = { title: 'UI/Toast', component: Toaster } satisfies Meta<typeof Toaster>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The statuses a toast can take. The app uses `success` and `error` for the result of an action. */
export const Statuses: Story = {
  render: () => (
    <section className="flex flex-wrap gap-2">
      <Toaster />
      <Button
        variant="outline"
        onClick={() =>
          toast.success('La page a été enregistrée.', { duration: TOAST_DURATION.success })
        }
      >
        Succès
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error('La page n’a pas pu être enregistrée.', { duration: TOAST_DURATION.error })
        }
      >
        Erreur
      </Button>
      <Button variant="outline" onClick={() => toast.info('Un email vous a été envoyé.')}>
        Information
      </Button>
      <Button variant="outline" onClick={() => toast.warning('Des changements sont en attente.')}>
        Alerte
      </Button>
    </section>
  ),
};
