import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// The dev server runs from apps/pwa; load the repository-level .env so that server code
// can read process.env. Without a file, the process environment is used as is.
try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env file.
}

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  resolve: {
    tsconfigPaths: true,
  },
});
