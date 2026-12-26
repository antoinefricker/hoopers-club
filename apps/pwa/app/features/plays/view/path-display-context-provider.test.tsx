import { act, render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PathDisplayContextProvider } from './path-display-context-provider';
import { forgetUnsavedPathDisplay, PATH_DISPLAY_STORAGE_KEY } from './path-display-storage';
import { usePathDisplay } from './use-path-display-context';

const wrapper = ({ children }: { children: ReactNode }) => (
  <PathDisplayContextProvider>{children}</PathDisplayContextProvider>
);

afterEach(() => {
  window.localStorage.clear();
  forgetUnsavedPathDisplay();
  vi.restoreAllMocks();
});

describe('the path display', () => {
  it('opens on the current step with no handles, with or without a provider', () => {
    const bare = renderHook(() => usePathDisplay());
    expect(bare.result.current).toMatchObject({ mode: 'step', handles: false });

    const provided = renderHook(() => usePathDisplay(), { wrapper });
    expect(provided.result.current).toMatchObject({ mode: 'step', handles: false });
  });

  it('changes the mode and the handles, and remembers both', () => {
    const { result } = renderHook(() => usePathDisplay(), { wrapper });

    act(() => result.current.setMode('none'));
    act(() => result.current.setHandles(true));

    expect(result.current).toMatchObject({ mode: 'none', handles: true });
    expect(JSON.parse(window.localStorage.getItem(PATH_DISPLAY_STORAGE_KEY) ?? 'null')).toEqual({
      mode: 'none',
      handles: true,
    });
  });

  it('applies the remembered display', () => {
    window.localStorage.setItem(
      PATH_DISPLAY_STORAGE_KEY,
      JSON.stringify({ mode: 'all', handles: true }),
    );

    const { result } = renderHook(() => usePathDisplay(), { wrapper });

    expect(result.current).toMatchObject({ mode: 'all', handles: true });
  });

  it.each([
    ['not JSON', '{oops'],
    ['not an object', '3'],
    ['an unknown mode', JSON.stringify({ mode: 'some', handles: true })],
  ])('falls back to the default for a stored value that is %s', (_label, raw) => {
    window.localStorage.setItem(PATH_DISPLAY_STORAGE_KEY, raw);

    const { result } = renderHook(() => usePathDisplay(), { wrapper });

    expect(result.current.mode).toBe('step');
    expect(typeof result.current.handles).toBe('boolean');
  });

  it('keeps working when the storage refuses', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => usePathDisplay(), { wrapper });

    act(() => result.current.setMode('all'));

    expect(result.current.mode).toBe('all');
    render(<PathDisplayContextProvider>{null}</PathDisplayContextProvider>);
  });
});
