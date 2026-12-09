import type { Meta, StoryObj } from '@storybook/react-vite';

import { sampleMarkdown, unsafeMarkdown } from '../story-fixtures';
import { MarkdownView } from './markdown-view';

const meta = { title: 'Layouts/Blocks/Text/View', component: MarkdownView } satisfies Meta<
  typeof MarkdownView
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithContent: Story = { args: { data: { markdown: sampleMarkdown } } };

/** Nothing is rendered for an empty text. */
export const Empty: Story = { args: { data: { markdown: '' } } };

/** Raw HTML, a remote image and a `javascript:` link are all dropped. */
export const UnsafeContent: Story = { args: { data: { markdown: unsafeMarkdown } } };
