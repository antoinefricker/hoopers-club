import type { DashboardFigure } from '@hoopers-club/core/dashboard/queries.server';

const FIGURE_NOUNS: Record<DashboardFigure, { one: string; many: string }> = {
  pages: { one: 'page', many: 'pages' },
  posts: { one: 'article', many: 'articles' },
  media: { one: 'média', many: 'médias' },
  users: { one: 'utilisateur', many: 'utilisateurs' },
  invitations: { one: 'invitation en attente', many: 'invitations en attente' },
};

const number = new Intl.NumberFormat('fr-FR');

/** A figure of the dashboard as a short French phrase: "1 page", "12 articles", "0 média". */
export function figureText(figure: DashboardFigure, total: number): string {
  const noun = FIGURE_NOUNS[figure];
  // In French, zero takes the singular.
  return `${number.format(total)} ${total > 1 ? noun.many : noun.one}`;
}

/** Whether a navigation key has a figure on its dashboard card. */
export function isFigure(key: string): key is DashboardFigure {
  return key in FIGURE_NOUNS;
}
