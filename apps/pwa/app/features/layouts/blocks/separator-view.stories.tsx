import type { Meta, StoryObj } from '@storybook/react-vite';

import { SeparatorView } from './separator-view';

const meta = { title: 'Layouts/Blocks/Separator/View', component: SeparatorView } satisfies Meta<
  typeof SeparatorView
>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
