/**
 * Detaches the authored SEO heading (the `seoHeading` + `seoHeadingType` fields collapse into a
 * server-rendered `<h1>` inside a single-cell row) so the block's positional row parsing never
 * sees it. The row is always removed; the heading is returned only as a fallback when no other h1
 * exists on the page, since Google prefers a visible h1 as the main title. Reusing the element
 * keeps it in the delivered HTML and keeps its Universal Editor instrumentation. `startIndex`
 * skips rows that may legitimately hold an h1.
 */
export function takeSeoHeading(block: HTMLElement, blockName: string, startIndex = 0): HTMLHeadingElement | null {
  const rows = [...block.children].slice(startIndex);
  const row = rows.find((candidate) => {
    const cell = candidate.children.length === 1 ? candidate.firstElementChild : null;
    const heading = cell?.children.length === 1 ? cell.firstElementChild : null;
    return heading?.tagName === 'H1' && !!heading.textContent?.trim();
  });
  const heading = row?.querySelector('h1');
  if (!row || !heading) return null;
  row.remove();
  const pageHasOtherH1 = [...document.querySelectorAll('main h1')].some((h1) => !block.contains(h1));
  if (pageHasOtherH1) return null;
  heading.classList.add(`${blockName}-seo-heading`);
  return heading;
}
