import { hornsPlay } from '@hoopers-club/core/plays/samples/horns';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { PlayView } from './play-view';

const meta = { title: 'Layouts/Blocks/Play/View', component: PlayView } satisfies Meta<
  typeof PlayView
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithPlay: Story = {
  args: { data: { play: { id: hornsPlay.id, title: 'Horns', document: hornsPlay } } },
};

/** A play that was deleted, unpublished or is out of reach renders nothing. */
export const NoPlay: Story = { args: { data: { play: null } } };
