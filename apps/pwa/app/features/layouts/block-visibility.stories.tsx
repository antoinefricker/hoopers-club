import type { Meta, StoryObj } from '@storybook/react-vite';

import { BlockVisibility } from './block-visibility';

const meta = {
  title: 'Layouts/Block visibility',
  component: BlockVisibility,
  args: { value: 'public', roles: ['public', 'viewer', 'member', 'editor'], onChange: () => {} },
} satisfies Meta<typeof BlockVisibility>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The compact badge of the audience of a block; it opens the list of the roles to choose from. */
export const Public: Story = {};

export const Restricted: Story = { args: { value: 'member' } };
