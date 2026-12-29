function stripHtml(html: string): string {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  return wrapper.textContent?.trim() ?? '';
}

// richtext fields (title/headline) author line breaks as <p> paragraphs or <br> inside a
// single paragraph; flatten both into a list of plain-text lines.
export function linesFromCell(cell?: Element | null): string[] {
  if (!cell) return [];
  const paragraphs = [...cell.querySelectorAll('p')];
  const sources = paragraphs.length ? paragraphs.map((p) => p.innerHTML) : [cell.innerHTML];
  const lines = sources
    .flatMap((html) => html.split(/<br\s*\/?>/i))
    .map(stripHtml)
    .filter(Boolean);
  const fallback = cell.textContent?.trim();
  return lines.length ? lines : fallback ? [fallback] : [];
}

// '\n'-joined plain text for a single heading (pair with CSS white-space: pre-line).
export function textFromCell(cell?: Element | null): string {
  return linesFromCell(cell).join('\n');
}
