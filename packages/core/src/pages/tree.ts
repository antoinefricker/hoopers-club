// The page tree in memory. A site has a few dozen pages and 3 levels at most, so the queries and
// the mutations load the pages and walk them here, which keeps the inheritance rules in one place.
import { resolveEffective } from './rules';
import type { EffectivePage, PageRecord } from './types';

/** Siblings in display order: the home page first, then by position. */
function bySiblingOrder(a: PageRecord, b: PageRecord): number {
  if (a.path === '' && b.path !== '') return -1;
  if (b.path === '' && a.path !== '') return 1;
  return a.position - b.position || a.id.localeCompare(b.id);
}

export type PageIndex = ReturnType<typeof indexPages>;

export function indexPages(records: readonly PageRecord[]) {
  const byId = new Map(records.map((page) => [page.id, page]));
  const childrenOf = new Map<string | null, PageRecord[]>();
  for (const page of records) {
    const siblings = childrenOf.get(page.parentId) ?? [];
    siblings.push(page);
    childrenOf.set(page.parentId, siblings);
  }
  for (const siblings of childrenOf.values()) siblings.sort(bySiblingOrder);

  /** The page, then its parent, up to the root. Stops on a missing parent or a loop. */
  function chainOf(id: string): PageRecord[] {
    const chain: PageRecord[] = [];
    const seen = new Set<string>();
    let current = byId.get(id);
    while (current && !seen.has(current.id)) {
      chain.push(current);
      seen.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return chain;
  }

  /** The page and its descendants. */
  function subtreeIds(id: string): Set<string> {
    const ids = new Set<string>([id]);
    const stack = [id];
    while (stack.length > 0) {
      for (const child of childrenOf.get(stack.pop()!) ?? []) {
        if (!ids.has(child.id)) {
          ids.add(child.id);
          stack.push(child.id);
        }
      }
    }
    return ids;
  }

  /** The number of levels in the page's subtree, the page included: 1 for a leaf. */
  function height(id: string): number {
    const children = childrenOf.get(id) ?? [];
    return 1 + Math.max(0, ...children.map((child) => height(child.id)));
  }

  /** Pages in tree order: each page followed by its descendants. */
  function inTreeOrder(): PageRecord[] {
    const ordered: PageRecord[] = [];
    const visit = (page: PageRecord) => {
      ordered.push(page);
      for (const child of childrenOf.get(page.id) ?? []) visit(child);
    };
    for (const root of childrenOf.get(null) ?? []) visit(root);
    return ordered;
  }

  function effectiveOf(id: string): EffectivePage {
    return resolveEffective(chainOf(id));
  }

  return { byId, childrenOf, chainOf, subtreeIds, height, inTreeOrder, effectiveOf };
}

/** The siblings that can be reordered: the home page stays first and is not one of them. */
export function reorderable(siblings: readonly PageRecord[]): PageRecord[] {
  return siblings.filter((page) => page.path !== '');
}
