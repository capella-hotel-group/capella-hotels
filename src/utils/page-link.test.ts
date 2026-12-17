import { resolvePageLinkHref } from './page-link';

describe('resolvePageLinkHref', () => {
  it('treats any /content/ page as internal, but not DAM assets', () => {
    expect(resolvePageLinkHref('/content/other-site/page.html')).toBe('/other-site/page');
    expect(resolvePageLinkHref('/content/page')).toBe('/page');
    expect(resolvePageLinkHref('/content/dam/capella/file.pdf')).toBe('/content/dam/capella/file.pdf');
  });

  it('maps internal content paths to EDS paths and keeps query/hash', () => {
    expect(resolvePageLinkHref('/content/capella-hotels/global')).toBe('/global');
    expect(resolvePageLinkHref('/content/capella-hotels/global.html?a=1#x')).toBe('/global?a=1#x');
    expect(resolvePageLinkHref({ _path: '/content/capella-hotels' })).toBe('/');
  });

  it('leaves external and non-site links unchanged', () => {
    expect(resolvePageLinkHref('https://example.com/a')).toBe('https://example.com/a');
    expect(resolvePageLinkHref('mailto:a@b.com')).toBe('mailto:a@b.com');
    expect(resolvePageLinkHref('/global')).toBe('/global');
  });

  it('returns empty string for empty values', () => {
    expect(resolvePageLinkHref(null)).toBe('');
    expect(resolvePageLinkHref('  ')).toBe('');
  });
});
