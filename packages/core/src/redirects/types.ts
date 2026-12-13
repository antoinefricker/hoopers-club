/** A redirect with the page it points to, as the administration lists it. */
export type RedirectSummary = {
  id: string;
  fromPath: string;
  createdAt: Date;
  page: { id: string; title: string; path: string; isDraft: boolean };
};

export type RedirectsPage = {
  redirects: RedirectSummary[];
  total: number;
  page: number;
  pageSize: number;
};

/** A page an admin may pick as the target of a redirect. */
export type RedirectTarget = { id: string; title: string; path: string };
