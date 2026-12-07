import { defineConfig } from 'vitest/config';

// A separate config from vite.config.ts: the React Router plugin must not run in tests.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['app/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    // Valid values so that modules reading the environment can be imported in tests.
    env: {
      DATABASE_URL: 'postgres://hoopers:hoopers@localhost:5434/hoopers_club',
      APP_URL: 'http://localhost:5173',
      SESSION_SECRET: 'test-secret-test-secret-test-secret',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1026',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY_ID: 'test-access-key',
      S3_SECRET_ACCESS_KEY: 'test-secret-key',
      S3_PUBLIC_BUCKET: 'test-public',
      S3_PRIVATE_BUCKET: 'test-private',
      S3_PUBLIC_BASE_URL: 'http://localhost:9004/test-public',
    },
  },
});
