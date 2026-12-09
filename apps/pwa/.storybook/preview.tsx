import '../app/app.css';

import type { Preview } from '@storybook/react-vite';
import { useState } from 'react';
import { createRoutesStub } from 'react-router';

import { storyLibrary } from '../app/features/layouts/story-fixtures';

/**
 * Components of the app use hooks of the router (a fetcher, a form). Each story runs inside a
 * router stub whose `/admin/medias` answers with a small library, like the loader of the app.
 */
const preview: Preview = {
  decorators: [
    (Story) => {
      const [Stub] = useState(() =>
        createRoutesStub([
          { path: '/', Component: () => <Story /> },
          {
            path: '/admin/medias',
            loader: () => ({
              images: storyLibrary,
              total: storyLibrary.length,
              page: 1,
              pageSize: 24,
            }),
          },
        ]),
      );
      return (
        <div className="mx-auto max-w-3xl p-6">
          <Stub initialEntries={['/']} />
        </div>
      );
    },
  ],
  parameters: { layout: 'fullscreen' },
};

export default preview;
