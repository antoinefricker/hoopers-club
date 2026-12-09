import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Storybook has its own Vite config: the React Router plugin of `vite.config.ts` expects the
// routes of the app and would fail on a bare component. The `~/` alias comes from `tsconfig.json`.
export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    tsconfigPaths: true,
  },
});
