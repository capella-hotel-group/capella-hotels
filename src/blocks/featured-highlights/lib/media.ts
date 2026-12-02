// keep in sync with the breakpoints in featured-highlights.css / src/styles/tokens.css
export const TABLET_QUERY = '(min-width: 768px)';

export const DESKTOP_QUERY = '(min-width: 1200px)';

export function matches(query: string): boolean {
  return window.matchMedia?.(query).matches ?? false;
}

export function prefersReducedMotion(): boolean {
  return matches('(prefers-reduced-motion: reduce)');
}

export function cardsPerView(): number {
  if (matches(DESKTOP_QUERY)) return 4;
  if (matches(TABLET_QUERY)) return 2;
  return 1;
}
