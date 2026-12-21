import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { type BlockEditorProps } from '../block-ui';
import { editorActor, sampleMarkdown } from '../story-fixtures';
import { GalleryEditor } from './gallery-editor';
import { MarkdownEditor } from './markdown-editor';
import { PlayEditor } from './play-editor';
import { SeparatorEditor } from './separator-editor';

/** Keeps the data in state, as the layout editor does, so that a story can be edited. */
function Stateful({
  Editor,
  initial,
  blockMinRole,
}: {
  Editor: (props: BlockEditorProps) => React.ReactElement;
  initial: unknown;
  blockMinRole: BlockEditorProps['blockMinRole'];
}) {
  const [data, setData] = useState(initial);
  return (
    <>
      <Editor data={data} onChange={setData} blockMinRole={blockMinRole} actor={editorActor} />
      <pre className="mt-4 rounded-md bg-muted p-2 text-xs">{JSON.stringify(data, null, 2)}</pre>
    </>
  );
}

const meta = { title: 'Layouts/Blocks/Editors', component: Stateful } satisfies Meta<
  typeof Stateful
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Text: Story = {
  args: { Editor: MarkdownEditor, initial: { markdown: sampleMarkdown }, blockMinRole: 'public' },
};

export const EmptyText: Story = {
  args: { Editor: MarkdownEditor, initial: { markdown: '' }, blockMinRole: 'public' },
};

export const Separator: Story = {
  args: { Editor: SeparatorEditor, initial: {}, blockMinRole: 'public' },
};

/**
 * Open the picker and add images: the image of the managers is listed but cannot be chosen for a
 * block that others see. The images already stored in a layout are read from the media route of
 * the app, which Storybook does not have, so this story starts empty.
 */
export const Gallery: Story = {
  args: { Editor: GalleryEditor, initial: { imageIds: [] }, blockMinRole: 'viewer' },
};

/** The list of plays comes from `/admin/systemes/choix`, which Storybook does not serve: the select stays disabled. */
export const Play: Story = {
  args: { Editor: PlayEditor, initial: { playId: null }, blockMinRole: 'public' },
};
