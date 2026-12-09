import type { Meta, StoryObj } from '@storybook/react-vite';

import { viewImages } from '../story-fixtures';
import { GalleryView } from './gallery-view';

const meta = { title: 'Layouts/Blocks/Gallery/View', component: GalleryView } satisfies Meta<
  typeof GalleryView
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithImages: Story = { args: { data: { images: viewImages } } };

/** An empty gallery renders nothing. */
export const Empty: Story = { args: { data: { images: [] } } };
