import { formatParisDateTime } from '@hoopers-club/core/pages/dates';
import type { PageRecord } from '@hoopers-club/core/pages/types';

import type { PickedImage } from '../layouts/image-picker';
import type { PageFormValues } from './page-form';

/** The values of an empty form: a draft that inherits everything, at the first level. */
export function emptyFormValues(): PageFormValues {
  return {
    title: '',
    slug: '',
    parentId: '',
    publicationStatus: 'draft',
    publicationStartDate: '',
    publicationEndDate: '',
    scope: 'inherit',
    minRole: '',
    seoTitle: '',
    seoDescription: '',
    seoImage: null,
    version: 1,
  };
}

/** The values of the form of a page that exists. */
export function pageFormValues(page: PageRecord, seoImage: PickedImage | null): PageFormValues {
  return {
    title: page.title,
    slug: page.slug,
    parentId: page.parentId ?? '',
    publicationStatus: page.publicationStatus,
    publicationStartDate: formatParisDateTime(page.publicationStartDate),
    publicationEndDate: formatParisDateTime(page.publicationEndDate),
    scope: page.scopeMode === 'scope' ? (page.scopeId ?? 'inherit') : page.scopeMode,
    minRole: page.minRole ?? '',
    seoTitle: page.seoTitle ?? '',
    seoDescription: page.seoDescription ?? '',
    seoImage,
    version: page.version,
  };
}
