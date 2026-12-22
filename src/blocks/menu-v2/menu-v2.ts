import { moveInstrumentation } from '@/app/scripts';
import { applyBlockIdentity } from '@/utils/block-identity';
import { isUniversalEditor } from '@/utils/env';

/*
 * menu-v2 (CAP-208)
 * Block rows: `id`, `heading`, `description` (one cell each), followed by any number of
 * `menu-v2-card` items. A card row holds the image (alt text collapses into it), title,
 * description and link (label collapses into the anchor). Empty fields can drop their
 * cell, so every cell is identified by what it carries, not by its position alone.
 * Decoration re-parents the authored elements so the editor keeps every field editable.
 */

const BLOCK = 'menu-v2';
const CARD_MODEL = 'menu-v2-card';
const CONTENT_ROWS = 2;
const DEFAULT_LINK_LABEL = 'View Menu';

// Exported from the Figma "arrow-icon" component (28x28); fill is currentColor.
const ARROW_PATHS: Record<'prev' | 'next', string> = {
  prev: 'M19.71 4C15.98 7.16 12.47 10.56 9 14C10.79 15.78 12.59 17.56 14.44 19.27C15.96 20.68 18.13 22.69 19.71 24C16.71 20.46 11 14 11 14C11 14 18.2116 5.76279 19.71 4Z',
  next: 'M9 4C12.73 7.16 16.24 10.56 19.71 14C17.92 15.78 16.12 17.56 14.27 19.27C12.75 20.68 10.58 22.69 9 24C12 20.46 17.5 14 17.5 14C17.5 14 10.4984 5.76279 9 4Z',
};

let blockCount = 0;

function textOf(node?: Node | null): string {
  return node?.textContent?.trim() || '';
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
}

function cellsOf(row: Element): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>(':scope > div')];
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

// in the editor every item row carries its model; published markup falls back to the cell shape
function isCardRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === CARD_MODEL;
  return cellsOf(row).length > 1 || !!row.querySelector('picture, img');
}

/**
 * Moves a cell's content into `target`, keeping its editor instrumentation. A cell that
 * wraps its text in a single paragraph is unwrapped, so no `<p>` lands inside a heading.
 */
function fill(target: HTMLElement, cell: Element): HTMLElement {
  const only = cell.children.length === 1 ? cell.firstElementChild : null;
  const source = only?.tagName === 'P' && textOf(only) === textOf(cell) ? only : cell;
  moveInstrumentation(cell, target);
  if (source !== cell) moveInstrumentation(source, target);
  target.append(...source.childNodes);
  if (source !== cell) source.remove();
  return target;
}

// AEM turns a url authored without a label into <a href="X">X</a>
function hasLabel(anchor: HTMLAnchorElement): boolean {
  const text = textOf(anchor);
  return !!text && text !== anchor.getAttribute('href')?.trim() && text !== anchor.href;
}

function createArrow(direction: 'prev' | 'next', controls: string): HTMLButtonElement {
  const button = create('button', `${BLOCK}-arrow ${BLOCK}-arrow-${direction}`);
  button.type = 'button';
  button.setAttribute('aria-label', direction === 'prev' ? 'Previous menu' : 'Next menu');
  button.setAttribute('aria-controls', controls);
  button.dataset.testid = `${BLOCK}-${direction === 'prev' ? 'previous' : 'next'}`;
  button.innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false"><path d="${ARROW_PATHS[direction]}" fill="currentColor"/></svg>`;
  return button;
}

/* ---------- intro ---------- */

function decorateIntro(headingRow: HTMLElement | undefined, descriptionRow: HTMLElement | undefined): HTMLElement {
  const intro = create('div', `${BLOCK}-intro`);

  if (headingRow) {
    const cell = cellsOf(headingRow)[0] || headingRow;
    headingRow.classList.add(`${BLOCK}-heading-row`);
    if (textOf(cell)) {
      const heading = fill(create('h2', `${BLOCK}-heading`), cell);
      cell.append(heading);
    } else {
      headingRow.classList.add(`${BLOCK}-hidden`);
    }
    intro.append(headingRow);
  }

  if (descriptionRow) {
    descriptionRow.classList.add(`${BLOCK}-description`);
    intro.append(descriptionRow);
  }

  return intro;
}

/* ---------- cards ---------- */

function fieldCell(row: HTMLElement, property: string): HTMLElement | undefined {
  const field = row.querySelector<HTMLElement>(`[data-aue-prop="${property}"]`);
  return cellsOf(row).find((cell) => cell === field || (field && cell.contains(field)));
}

interface CardCells {
  media?: HTMLElement;
  title?: HTMLElement;
  description?: HTMLElement;
  link?: HTMLElement;
}

function sortCells(row: HTMLElement): CardCells {
  const cells = cellsOf(row);
  const media = fieldCell(row, 'image') || cells.find((cell) => cell.querySelector('picture, img'));
  const link = fieldCell(row, 'link') || cells.find((cell) => cell !== media && cell.querySelector('a[href]'));
  const rest = cells.filter((cell) => cell !== media && cell !== link);
  const title = fieldCell(row, 'title') || rest[0];
  const description = fieldCell(row, 'description') || rest.find((cell) => cell !== title);
  return { media, title, description, link };
}

function decorateLink(cell: HTMLElement, title: string): boolean {
  const anchor = cell.querySelector<HTMLAnchorElement>('a[href]');
  if (!anchor) return false;

  // the global button decoration does not apply to this text link
  anchor.classList.remove('button', 'primary', 'secondary');
  anchor.closest('.button-container')?.classList.remove('button-container');
  anchor.classList.add(`${BLOCK}-card-link`);
  anchor.dataset.testid = `${BLOCK}-card-link`;
  if (!hasLabel(anchor)) anchor.textContent = DEFAULT_LINK_LABEL;
  if (title) anchor.setAttribute('aria-label', `${textOf(anchor)}: ${title}`);

  // the cell animates its row height from 0, so its content needs one clipping wrapper
  const inner = create('div', `${BLOCK}-card-cta-inner`);
  inner.append(...cell.childNodes);
  cell.append(inner);
  cell.classList.add(`${BLOCK}-card-cta`);
  return true;
}

function decorateCard(row: HTMLElement, index: number): void {
  row.classList.add(`${BLOCK}-card`);
  row.setAttribute('role', 'listitem');
  row.style.setProperty(`--${BLOCK}-index`, String(index));

  const { media, title, description, link } = sortCells(row);

  if (media) {
    media.classList.add(`${BLOCK}-card-media`);
    const img = media.querySelector('img');
    if (img) {
      img.loading = 'lazy';
      img.decoding = 'async';
      if (!img.hasAttribute('alt')) img.alt = '';
    }
  }

  const body = create('div', `${BLOCK}-card-body`);
  const titleText = textOf(title);

  if (title) {
    title.classList.add(`${BLOCK}-card-title-cell`);
    if (titleText) title.append(fill(create('h3', `${BLOCK}-card-title`), title));
    body.append(title);
  }

  if (description) {
    description.classList.add(`${BLOCK}-card-description`);
    if (!textOf(description)) description.classList.add(`${BLOCK}-hidden`);
    body.append(description);
  }

  if (link) {
    if (!decorateLink(link, titleText)) link.classList.add(`${BLOCK}-hidden`);
    body.append(link);
  }

  row.append(body);
}

/* ---------- carousel ---------- */

function setupCarousel(block: HTMLElement, track: HTMLElement, prev: HTMLButtonElement, next: HTMLButtonElement): void {
  const sync = (): void => {
    const max = track.scrollWidth - track.clientWidth;
    const atStart = track.scrollLeft <= 1;
    const atEnd = track.scrollLeft >= max - 1;
    // keep keyboard focus inside the carousel when the focused arrow disappears
    if (atStart && document.activeElement === prev && !atEnd) next.focus();
    if (atEnd && document.activeElement === next && !atStart) prev.focus();
    prev.disabled = atStart;
    next.disabled = atEnd;
  };

  const step = (): number => {
    const [first, second] = [...track.children] as HTMLElement[];
    if (!first) return track.clientWidth;
    return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
  };

  const go = (direction: 1 | -1): void => {
    track.scrollBy({ left: direction * step(), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  track.addEventListener('scroll', sync, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(sync).observe(track);
  sync();

  // selecting a card in the editor rail scrolls it into view
  block.addEventListener('aue:ui-select', (event: Event) => {
    const card = (event.target as Element | null)?.closest?.<HTMLElement>(`.${BLOCK}-card`);
    if (card && track.contains(card)) track.scrollTo({ left: card.offsetLeft - track.offsetLeft });
  });
}

function setupReveal(block: HTMLElement): void {
  if (isUniversalEditor() || prefersReducedMotion() || !('IntersectionObserver' in window)) return;

  block.classList.add(`${BLOCK}-reveal`);
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      block.classList.add('is-visible');
      observer.disconnect();
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  observer.observe(block);
}

export default function decorate(block: HTMLElement): void {
  blockCount += 1;
  block.dataset.testid = BLOCK;

  const rows = [...block.children] as HTMLElement[];
  const cardRows = rows.filter(isCardRow);
  const fieldRows = rows.filter((row) => !cardRows.includes(row));
  const [headingRow, descriptionRow] = applyBlockIdentity(block, fieldRows, {
    contentRows: CONTENT_ROWS,
    hiddenClass: `${BLOCK}-hidden`,
  });

  const intro = decorateIntro(headingRow, descriptionRow);

  const carousel = create('div', `${BLOCK}-carousel`);
  carousel.setAttribute('role', 'region');
  carousel.setAttribute('aria-roledescription', 'carousel');
  carousel.setAttribute('aria-label', textOf(headingRow) || 'Menus');

  const track = create('div', `${BLOCK}-track`);
  track.id = `${BLOCK}-track-${blockCount}`;
  track.setAttribute('role', 'list');
  // scrollable content must be reachable by keyboard even when no card has a link
  track.tabIndex = 0;
  cardRows.forEach((row, index) => {
    decorateCard(row, index);
    track.append(row);
  });

  const prev = createArrow('prev', track.id);
  const next = createArrow('next', track.id);
  carousel.append(track, prev, next);

  block.append(intro, carousel);

  setupCarousel(block, track, prev, next);
  setupReveal(block);
}
