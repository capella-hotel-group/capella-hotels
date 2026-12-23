export type PageLinkReference = string | { _path?: string; _publishUrl?: string } | null | undefined;

const CONTENT_ROOT = '/content/capella-hotels';
const EDS_HOST = /(?:\.aem\.(?:page|live)$|^localhost$|^127\.0\.0\.1$)/i;

/**
 * Resolves an authored link (aem-content field value or Content Fragment reference) to a usable href.
 * - Internal page under /content/capella-hotels: `/global` on EDS hosts, `/content/capella-hotels/global.html` on author.
 * - Any other /content/<page> path (except /content/dam): `/page` on EDS hosts, `.html` path on author.
 * - Anything else (external URLs, mailto:, tel:, DAM assets) is returned unchanged.
 */
export function resolvePageLinkHref(reference: PageLinkReference): string {
  const value =
    (typeof reference === 'string' ? reference.trim() : reference?._path?.trim() || reference?._publishUrl?.trim()) ||
    '';
  if (!value) return '';

  let url: URL;
  try {
    url = new URL(value, window.location.href);
  } catch {
    return value;
  }

  const isAbsoluteAuthoredUrl = typeof reference === 'string' && !value.startsWith('/');
  const isContentPath = /^\/content\/(?!dam(?:\/|$))/i.test(url.pathname);
  if (isAbsoluteAuthoredUrl || !isContentPath) return value;

  if (!EDS_HOST.test(window.location.hostname)) {
    const path = /\.html$/i.test(url.pathname) ? url.pathname : `${url.pathname}.html`;
    return `${path}${url.search}${url.hash}`;
  }
  const pageName = url.pathname.replace(/\.html$/i, '');
  const stripped = pageName.startsWith(CONTENT_ROOT)
    ? pageName.slice(CONTENT_ROOT.length)
    : pageName.slice('/content'.length);
  return `${stripped || '/'}${url.search}${url.hash}`;
}
