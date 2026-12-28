import type { Meta, StoryObj } from '@storybook/react-vite';

import { BlockTypeLabel } from './block-type-label';
import { blockUi } from './block-ui';

const meta = {
  title: 'Layouts/Block type label',
  component: BlockTypeLabel,
  args: { type: 'markdown' },
} satisfies Meta<typeof BlockTypeLabel>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Each block type with its icon, as in the card header, the add menu and the rules table. */
export const AllTypes: Story = {
  render: () => (
    <ul className="grid gap-3">
      {Object.keys(blockUi).map((type) => (
        <li key={type}>
          <BlockTypeLabel type={type} />
        </li>
      ))}
    </ul>
  ),
};

/** A type the web side does not know falls back to a neutral icon. */
export const UnknownType: Story = { args: { type: 'old_block', label: 'Ancien bloc' } };
