import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from './msw';

describe('mock server', () => {
  it('answers mocked requests', async () => {
    server.use(http.get('https://api.example.test/ping', () => HttpResponse.json({ pong: true })));

    const response = await fetch('https://api.example.test/ping');

    expect(await response.json()).toEqual({ pong: true });
  });

  it('rejects requests that are not mocked', async () => {
    // Asserting on MSW's own error: a fake host would also fail on its own, through DNS.
    await expect(fetch('https://api.example.test/unmocked')).rejects.toMatchObject({
      cause: { message: expect.stringContaining('[MSW] Cannot bypass a request') },
    });
  });
});
