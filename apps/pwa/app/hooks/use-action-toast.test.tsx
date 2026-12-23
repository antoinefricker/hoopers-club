import { render } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ActionResult, useActionToast } from './use-action-toast';

function Probe({ result }: { result: ActionResult | null | undefined }) {
  useActionToast(result);
  return null;
}

describe('useActionToast', () => {
  beforeEach(() => {
    vi.spyOn(toast, 'success').mockReturnValue(1);
    vi.spyOn(toast, 'error').mockReturnValue(2);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows a success toast for a result that worked', () => {
    render(<Probe result={{ ok: true, message: 'Enregistré.' }} />);
    expect(toast.success).toHaveBeenCalledWith('Enregistré.', expect.anything());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows an error toast for a result that failed', () => {
    render(<Probe result={{ ok: false, message: 'Échec.' }} />);
    expect(toast.error).toHaveBeenCalledWith('Échec.', expect.anything());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('shows nothing before any submit', () => {
    render(<Probe result={undefined} />);
    render(<Probe result={null} />);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('does not repeat for the same result when the screen renders again', () => {
    const result = { ok: true, message: 'Enregistré.' };
    const { rerender } = render(<Probe result={result} />);
    rerender(<Probe result={result} />);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('shows a second toast for a new result with the same message (a second save)', () => {
    const { rerender } = render(<Probe result={{ ok: true, message: 'Enregistré.' }} />);
    rerender(<Probe result={{ ok: true, message: 'Enregistré.' }} />);
    expect(toast.success).toHaveBeenCalledTimes(2);
  });

  it('does not repeat when the screen is mounted again with the same result', () => {
    // A route that keys its form on the saved version remounts it once the loader has revalidated,
    // while `actionData` is still the same object.
    const result = { ok: true, message: 'Enregistré.' };
    const first = render(<Probe key="1" result={result} />);
    first.unmount();
    render(<Probe key="2" result={result} />);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });
});
