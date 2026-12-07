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
  ssr: {
    // sharp loads a native binary that sits next to the package, so it cannot be bundled: the
    // server build imports it at runtime (and the app lists it as a dependency to resolve it).
    external: ['sharp'],
  },
});
