import type { Meta, StoryObj } from '@storybook/react-vite';

import { LayoutEditor } from './layout-editor';
import { editorActor, sampleLayout, storySubject } from './story-fixtures';

const meta = {
  title: 'Layouts/Layout editor',
  component: LayoutEditor,
  args: { actor: editorActor, subject: storySubject, layout: sampleLayout },
} satisfies Meta<typeof LayoutEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { args: { layout: { ...sampleLayout, blocks: [] } } };

/** The block of a manager: the editor can move it, not read or change it. */
export const WithLockedBlock: Story = {
  args: {
    layout: {
      ...sampleLayout,
      blocks: [
        sampleLayout.blocks[0]!,
        { id: 'locked', type: 'markdown', minRole: 'manager', locked: true },
        sampleLayout.blocks[2]!,
      ],
    },
  },
};

/** Someone else saved first. */
export const WithConflict: Story = { args: { errorCode: 'conflict' } };

export const OnlyTextAllowed: Story = {
  args: { layout: { ...sampleLayout, allowedTypes: ['markdown'] } },
};
