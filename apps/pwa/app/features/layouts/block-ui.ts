// The web side of the block registry: how each block type is shown and edited.
// A test checks that it lists the same types as the registry of `packages/core`.
import type { Actor, Role } from '@hoopers-club/core/access/types';
import { Images, type LucideIcon, Minus, Route, Type } from 'lucide-react';
import type { ComponentType } from 'react';

import { GalleryEditor } from './blocks/gallery-editor';
import { GalleryPreview } from './blocks/gallery-preview';
import { GalleryView } from './blocks/gallery-view';
import { MarkdownEditor } from './blocks/markdown-editor';
import { MarkdownPreview } from './blocks/markdown-preview';
import { MarkdownView } from './blocks/markdown-view';
import { PlayEditor } from './blocks/play-editor';
import { PlayPreview } from './blocks/play-preview';
import { PlayView } from './blocks/play-view';
import { SeparatorEditor } from './blocks/separator-editor';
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
  /** Shown before the label in the card, the add menu and the block types screen. */
  icon: LucideIcon;
  /** The data of a new block: the same as the registry of core, checked by a test. */
  initialData(): unknown;
  /** How a visitor sees the block: `data` is what the server resolved for them. */
  View: ComponentType<{ data: unknown }>;
  /**
   * How the block looks in the editor's preview mode: the same rendering as `View`, built from
   * the data the editor holds (ids, not what the server resolved).
   */
  Preview: ComponentType<{ data: unknown }>;
  /** How the block is edited. */
  Editor: ComponentType<BlockEditorProps>;
}

export const blockUi: Record<string, BlockUi> = {
  markdown: {
    label: 'Texte',
    icon: Type,
    initialData: () => ({ markdown: '' }),
    View: MarkdownView,
    Preview: MarkdownPreview,
    Editor: MarkdownEditor,
  },
  separator: {
    label: 'Séparateur',
    icon: Minus,
    initialData: () => ({}),
    View: SeparatorView,
    Preview: SeparatorView,
    Editor: SeparatorEditor,
  },
  gallery: {
    label: "Galerie d'images",
    icon: Images,
    initialData: () => ({ imageIds: [] }),
    View: GalleryView,
    Preview: GalleryPreview,
    Editor: GalleryEditor,
  },
  play: {
    label: 'Système de jeu',
    icon: Route,
    initialData: () => ({ playId: null }),
    View: PlayView,
    Preview: PlayPreview,
    Editor: PlayEditor,
  },
};
