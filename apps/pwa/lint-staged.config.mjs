// Runs from apps/pwa so that ESLint picks up the React configuration of this package
// instead of the base configuration at the repository root.
export default {
  '*.{js,jsx,ts,tsx,mjs,cjs}': ['eslint --fix', 'prettier --write'],
  '*.{json,md,yml,yaml,css,html,webmanifest}': 'prettier --write',
};
