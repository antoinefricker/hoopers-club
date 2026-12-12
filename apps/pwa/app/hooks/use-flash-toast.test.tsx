import { render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFlashToast } from './use-flash-toast';

function Probe({ message }: { message: string | null }) {
  useFlashToast(message, 'deleted');
  return <p data-testid="search">{useLocation().search}</p>;
}

const renderAt = (url: string, message: string | null) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Probe message={message} />
    </MemoryRouter>,
  );

describe('useFlashToast', () => {
  beforeEach(() => {
    vi.spyOn(toast, 'success').mockReturnValue(1);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the message once in a success toast and removes its parameter from the address', () => {
    const { getByTestId } = renderAt('/utilisateurs?deleted=1&q=ada', 'Le compte a été supprimé.');
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Le compte a été supprimé.', expect.anything());
    expect(getByTestId('search')).toHaveTextContent('?q=ada');
  });

  it('shows nothing without a message', () => {
    renderAt('/utilisateurs', null);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
