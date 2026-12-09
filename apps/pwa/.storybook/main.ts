import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  // No usage data is sent from this project.
  core: { disableTelemetry: true },
  stories: ['../app/**/*.stories.@(ts|tsx)'],
  framework: {
    name: '@storybook/react-vite',
    options: { builder: { viteConfigPath: '.storybook/vite.config.ts' } },
  },
};

export default config;
