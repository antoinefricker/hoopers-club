// Sample data for the stories: no network and no database, images are drawn as SVG data URLs.
import type { Actor } from '@hoopers-club/core/access/types';
import type { EditableLayout, ViewImage } from '@hoopers-club/core/layouts/types';

/** A colored rectangle with a caption, as a data URL, so that a story needs no file. */
export function sampleImage(label: string, color: string, width = 800, height = 600): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" font-family="sans-serif" font-size="48" fill="white" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SAMPLES: [string, string][] = [
  ['Tournoi', '#2a7fff'],
  ['Entraînement', '#e8590c'],
  ['Équipe', '#2f9e44'],
  ['Match', '#9c36b5'],
];

/** The images of a gallery as a visitor receives them. */
export const viewImages: ViewImage[] = SAMPLES.map(([label, color], index) => ({
  id: `view-${index}`,
  altText: `Photo : ${label}`,
  width: 800,
  height: 600,
  urls: {
    '320': sampleImage(label, color, 320, 240),
    '800': sampleImage(label, color),
    '1600': sampleImage(label, color, 1600, 1200),
  },
}));

/** What `/admin/medias` answers to the image picker: one image too restricted for most blocks. */
export const storyLibrary = [
  ...SAMPLES.map(([label, color], index) => ({
    id: `lib-${index}`,
    filename: `${label.toLowerCase()}.png`,
    altText: `Photo : ${label}`,
    minRole: 'viewer' as const,
    src: sampleImage(label, color, 320, 240),
  })),
  {
    id: 'lib-restricted',
    filename: 'reunion.png',
    altText: 'Photo : Réunion du bureau',
    minRole: 'manager' as const,
    src: sampleImage('Réunion', '#495057', 320, 240),
  },
];

export const sampleMarkdown = [
  '# Bienvenue au club',
  '',
  'Les entraînements ont lieu **le mardi** et *le jeudi* soir.',
  '',
  '- Poussins : 17 h',
  '- Cadets : 19 h',
  '',
  '[Voir le planning](https://example.com/planning)',
].join('\n');

/** Markdown that tries what the view must refuse: scripts, a handler, a remote image, a bad link. */
export const unsafeMarkdown = [
  'Un texte <script>alert(1)</script> avec <img src=x onerror="alert(2)"> du HTML brut.',
  '',
  '![Pixel de suivi](https://example.com/pixel.png)',
  '',
  '[Un lien piégé](javascript:alert(3))',
].join('\n');

export const editorActor: Actor = {
  userId: 'story-editor',
  assignments: [{ role: 'editor', scopeId: null }],
};

export const storySubject = { scopeId: null };

export const sampleLayout: EditableLayout = {
  id: 'story-layout',
  contentType: 'page',
  version: 3,
  allowedTypes: ['markdown', 'separator', 'gallery', 'play'],
  blocks: [
    { id: 'b1', type: 'markdown', minRole: 'public', data: { markdown: sampleMarkdown } },
    { id: 'b2', type: 'separator', minRole: 'public', data: {} },
    { id: 'b3', type: 'gallery', minRole: 'viewer', data: { imageIds: [] } },
  ],
};
