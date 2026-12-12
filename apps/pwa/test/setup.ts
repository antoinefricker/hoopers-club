import '@testing-library/jest-dom/vitest';

import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { toast } from 'sonner';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

import { Toaster } from '../app/components/ui/sonner';
import { server } from './msw';

// jsdom has no `matchMedia`, which the responsive sidebar uses. Report a wide screen.
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// jsdom has no `ResizeObserver`, which Radix popper (tooltips, popovers) uses. Observe nothing.
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom has no pointer capture and no `scrollIntoView`, which the Radix select uses to open and to
// show the chosen option.
if (typeof window !== 'undefined') {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
}

// Any request that is not mocked fails the test instead of reaching the network.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));

// The feedback of an action is a toast. Every test has the toaster the root layout mounts, so that a
// screen test reads what the person reads.
beforeEach(() => {
  if (typeof window !== 'undefined') render(createElement(Toaster));
});

afterEach(() => {
  toast.dismiss();
  cleanup();
  server.resetHandlers();
});

afterAll(() => server.close());
