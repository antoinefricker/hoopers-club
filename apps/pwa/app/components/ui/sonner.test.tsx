import { act, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { describe, expect, it } from 'vitest';

import { Toaster } from './sonner';

describe('Toaster', () => {
  it('shows the message of a toast', async () => {
    render(<Toaster />);
    act(() => {
      toast.success('La page a été enregistrée.');
    });
    expect(await screen.findByText('La page a été enregistrée.')).toBeInTheDocument();
  });

  it('gives the close button a French label', async () => {
    render(<Toaster />);
    act(() => {
      toast.error('Échec de l’enregistrement.');
    });
    expect(
      await screen.findByRole('button', { name: 'Fermer la notification' }),
    ).toBeInTheDocument();
  });
});
