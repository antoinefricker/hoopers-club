import type { ViewBlock } from '@hoopers-club/core/layouts/types';
import type { PublicPage } from '@hoopers-club/core/pages/types';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';

import { LayoutView } from '../layouts/layout-view';

type PageViewProps = {
  page: PublicPage;
  blocks: ViewBlock[];
  /** The viewer sees a page that is not public because they can edit it. */
  unpublished: boolean;
  canEdit: boolean;
};

/** The public view of a page: its title, then its blocks. */
export function PageView({ page, blocks, unpublished, canEdit }: PageViewProps): ReactElement {
  return (
    <main className="container mx-auto grid max-w-4xl gap-6 p-4 pt-8">
      {unpublished && (
        <Alert role="status">
          <AlertTitle>
            {page.publicationStatus === 'draft' ? 'Brouillon' : 'Non publiée'}
          </AlertTitle>
          <AlertDescription>
            Cette page n’est pas visible du public : seules les personnes qui peuvent la modifier la
            voient.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">{page.title}</h1>
        {canEdit && (
          <Button asChild variant="outline" size="sm">
            <Link to={`/admin/pages/${page.id}`}>Modifier cette page</Link>
          </Button>
        )}
      </div>
      <LayoutView blocks={blocks} />
    </main>
  );
}
