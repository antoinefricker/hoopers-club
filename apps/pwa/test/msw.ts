import { setupServer } from 'msw/node';

/** Mock server for outgoing HTTP calls (for example the FFBB API). Add handlers per test. */
export const server = setupServer();
