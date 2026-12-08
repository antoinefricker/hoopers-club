// The web side of the block registry: how each block type is shown and, in section 8, edited.
// A test checks that it lists the same types as the registry of `packages/core`.
import type { Actor, Role } from '@hoopers-club/core/access/types';
import type { ComponentType } from 'react';

import { GalleryView } from './blocks/gallery-view';
import { MarkdownView } from './blocks/markdown-view';
import { SeparatorView } from './blocks/separator-view';

export type BlockEditorProps = {
  data: unknown;
  onChange(data: unknown): void;
  blockMinRole: Role;
  actor: Actor;
  disabled?: boolean;
};

export interface BlockUi {
  label: string;
  /** How a visitor sees the block: `data` is what the server resolved for them. */
  View: ComponentType<{ data: unknown }>;
  /** How the block is edited. Not set until the layout editor exists. */
  Editor?: ComponentType<BlockEditorProps>;
}

export const blockUi: Record<string, BlockUi> = {
  markdown: { label: 'Texte', View: MarkdownView },
  separator: { label: 'Séparateur', View: SeparatorView },
  gallery: { label: "Galerie d'images", View: GalleryView },
};
