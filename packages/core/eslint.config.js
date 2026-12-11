import base from '@hoopers-club/config/eslint';
import { defineConfig } from 'eslint/config';

const frameworks = [
  'react',
  'react/*',
  'react-dom',
  'react-dom/*',
  'react-router',
  'react-router/*',
  '@react-router/*',
  'next',
  'next/*',
  'express',
  'hono',
  'hono/*',
];

export default defineConfig([
  base,
  {
    // Domain modules are shared by the web app and the worker, so they must stay
    // independent from both and from any web framework.
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@hoopers-club/pwa',
                '@hoopers-club/pwa/*',
                '@hoopers-club/worker',
                '@hoopers-club/worker/*',
                '**/apps/**',
              ],
              message: 'packages/core must not import from apps/*.',
            },
            {
              group: ['@hoopers-club/seed', '@hoopers-club/seed/*'],
              message: 'packages/seed is built on top of packages/core, not the other way round.',
            },
            {
              group: frameworks,
              message: 'packages/core is framework-agnostic: do not import a web framework.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'Request',
          message: 'packages/core modules never touch Request: take plain arguments instead.',
        },
        {
          name: 'Response',
          message: 'packages/core modules never touch Response: return plain data instead.',
        },
      ],
      // `no-restricted-globals` ignores type annotations, so cover them separately.
      'no-restricted-syntax': [
        'error',
        {
          selector: "TSTypeReference > Identifier[name='Request']",
          message: 'packages/core modules never touch Request: take plain arguments instead.',
        },
        {
          selector: "TSTypeReference > Identifier[name='Response']",
          message: 'packages/core modules never touch Response: return plain data instead.',
        },
      ],
    },
  },
]);
