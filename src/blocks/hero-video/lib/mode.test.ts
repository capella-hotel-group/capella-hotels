import { resolveActiveMode } from './mode';

const DEST = '/en/';
const EXP = '/en/experience/';

describe('resolveActiveMode', () => {
  it.each([
    ['the experience page', '/en/experience/', 'experiences'],
    ['the experience page without a trailing slash', '/en/experience', 'experiences'],
    ['the experience page with .html', '/en/experience.html', 'experiences'],
    ['the experience index page', '/en/experience/index.html', 'experiences'],
    ['the experience page in another case', '/EN/Experience/', 'experiences'],
    ['the experience page on the author host', '/content/capella-hotels/en/experience.html', 'experiences'],
    ['a child of the experience page', '/en/experience/kyoto-tea-ceremony', 'experiences'],
    ['the destination page', '/en/', 'destinations'],
    ['a child of the destination page', '/en/hotels/kyoto', 'destinations'],
    ['a sibling sharing the experience prefix', '/en/experiences-old', 'destinations'],
    ['a page outside both', '/fr/', 'destinations'],
  ])('%s -> %s', (_label, pathname, expected) => {
    expect(resolveActiveMode(pathname, DEST, EXP)).toBe(expected);
  });

  it.each([
    ['an absolute URL', 'https://www.capellahotels.com/en/experience/'],
    ['a query and hash', '/en/experience/?utm_source=mail#top'],
    ['a .html suffix', '/en/experience.html'],
    ['an author content path', '/content/capella-hotels/en/experience.html'],
  ])('normalises an experience href with %s', (_label, href) => {
    expect(resolveActiveMode('/en/experience/', DEST, href)).toBe('experiences');
  });

  it('prefers the deeper page when the experience page is the parent of the destination page', () => {
    expect(resolveActiveMode('/en/destinations/kyoto', '/en/destinations/', '/en/')).toBe('destinations');
    expect(resolveActiveMode('/en/', '/en/destinations/', '/en/')).toBe('experiences');
    expect(resolveActiveMode('/en/spa', '/en/destinations/', '/en/')).toBe('experiences');
  });

  it.each([
    ['both hrefs empty', '', ''],
    ['an empty experience href', DEST, ''],
    ['identical hrefs', EXP, EXP],
  ])('falls back to destinations with %s', (_label, dest, exp) => {
    expect(resolveActiveMode('/en/experience/', dest, exp)).toBe('destinations');
  });

  it('lets an authored mode override the URL', () => {
    expect(resolveActiveMode('/en/experience/', DEST, EXP, 'destinations')).toBe('destinations');
    expect(resolveActiveMode('/en/', DEST, EXP, 'experiences')).toBe('experiences');
  });

  it('falls back to the URL when the authored mode is auto', () => {
    expect(resolveActiveMode('/en/experience/', DEST, EXP, null)).toBe('experiences');
  });
});
