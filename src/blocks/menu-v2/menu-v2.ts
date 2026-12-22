import { moveInstrumentation } from '@/app/scripts';
import { applyBlockIdentity } from '@/utils/block-identity';
import { setupCardParallax, setupCardReveal, setupCardSlider, reducedMotion } from '@/utils/card-slider';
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

const SLIDER = { prefix: BLOCK, labels: { previous: 'Previous menu', next: 'Next menu' } };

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

  const { media, title, description, link } = sortCells(row);

  if (media) {
    media.classList.add(`${BLOCK}-card-media`);
    const img = media.querySelector('img');
    if (img) {
      img.loading = index < 2 ? 'eager' : 'lazy';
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

export default function decorate(block: HTMLElement): void {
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
  track.setAttribute('role', 'list');
  // scrollable content must be reachable by keyboard even when no card has a link
  track.tabIndex = 0;
  cardRows.forEach((row, index) => {
    decorateCard(row, index);
    track.append(row);
  });

  carousel.append(track);
  block.append(intro, carousel);

  if (!cardRows.length) return;
  setupCardSlider(carousel, track, cardRows, SLIDER);
  if (isUniversalEditor() || reducedMotion()) return;
  setupCardReveal(block, cardRows, SLIDER);
  setupCardParallax(block, track, cardRows, SLIDER);
}
