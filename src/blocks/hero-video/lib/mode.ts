export type SiteMode = 'destinations' | 'experiences';

export function toSiteMode(value: string | null | undefined): SiteMode | null {
  const mode = value?.trim().toLowerCase();
  return mode === 'destinations' || mode === 'experiences' ? mode : null;
}

// Author hosts serve pages as /content/capella-hotels/<page>.html; EDS hosts drop that prefix.
const CONTENT_PREFIX = /^\/content(?:\/capella-hotels)?(?=\/|$)/;

function normalizePath(href: string): string | null {
  if (!href.trim()) return null;
  let pathname: string;
  try {
    pathname = new URL(href, 'https://placeholder.invalid').pathname;
  } catch {
    return null;
  }
  const path = pathname
    .toLowerCase()
    .replace(CONTENT_PREFIX, '')
    .replace(/\.html$/, '')
    .replace(/\/index$/, '')
    .replace(/\/+$/, '');
  return path || '/';
}

// Length of the matched base path, or -1 when the page is not that page or one of its children.
function matchDepth(page: string, href: string): number {
  const base = normalizePath(href);
  if (base === null) return -1;
  if (base === '/') return 0;
  return page === base || page.startsWith(`${base}/`) ? base.length : -1;
}

/** An authored mode wins; otherwise the side whose page is the current page or its closest ancestor wins, with ties and no match falling back to destinations. */
export function resolveActiveMode(
  pathname: string,
  destinationHref: string,
  experienceHref: string,
  authoredMode: SiteMode | null = null,
): SiteMode {
  if (authoredMode) return authoredMode;
  const page = normalizePath(pathname) ?? '/';
  return matchDepth(page, experienceHref) > matchDepth(page, destinationHref) ? 'experiences' : 'destinations';
}
