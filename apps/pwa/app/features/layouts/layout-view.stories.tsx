import type { Meta, StoryObj } from '@storybook/react-vite';

import { LayoutView } from './layout-view';
import { sampleMarkdown, viewImages } from './story-fixtures';

const meta = { title: 'Layouts/Layout view', component: LayoutView } satisfies Meta<
  typeof LayoutView
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AllBlocks: Story = {
  args: {
    blocks: [
      { id: '1', type: 'markdown', data: { markdown: sampleMarkdown } },
      { id: '2', type: 'separator', data: {} },
      { id: '3', type: 'gallery', data: { images: viewImages } },
    ],
  },
};

/** A type with no view is left out. */
export const UnknownType: Story = {
  args: {
    blocks: [
      { id: '1', type: 'markdown', data: { markdown: 'Avant' } },
      { id: '2', type: 'carousel', data: {} },
      { id: '3', type: 'markdown', data: { markdown: 'Après' } },
    ],
  },
};
