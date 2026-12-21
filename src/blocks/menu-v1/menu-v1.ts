import { moveInstrumentation } from '@/app/scripts';
import { applyBlockIdentity } from '@/utils/block-identity';
import { isUniversalEditor } from '@/utils/env';

/*
 * menu-v1 (CAP-207)
 * Block fields render as single-cell rows in model order: the `id` row, then
 * CONTENT_FIELDS. Test IDs are assigned here, never authored. Everything after them is an item: accolades, information rows,
 * social links and menu links, which may be authored in any order.
 */

const BLOCK = 'menu-v1';

const ITEM_MODELS = {
  accolade: 'menu-v1-accolade',
  info: 'menu-v1-info',
  social: 'menu-v1-social',
  menuLink: 'menu-v1-menu-link',
} as const;
type ItemKind = keyof typeof ITEM_MODELS;

const CONTENT_FIELDS = ['eyebrow', 'title', 'description', 'cta', 'socialLabel', 'menuLabel'] as const;
const IDENTITY_ROW_COUNT = 1;
const FIELD_ROW_COUNT = IDENTITY_ROW_COUNT + CONTENT_FIELDS.length;
const FLAGS = ['true', 'false'];
const BLOCK_TAGS = ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'];

function textOf(node?: Node | null): string {
  return node?.textContent?.trim() || '';
}

function cellsOf(row: Element): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>(':scope > div')];
}

function hasContent(cell: Element | null | undefined): cell is HTMLElement {
  return !!cell && (textOf(cell) !== '' || !!cell.querySelector('picture, img, a'));
}

function isFlag(element: Element | null | undefined): boolean {
  return !!element && FLAGS.includes(textOf(element).toLowerCase());
}

function isPresent<T>(value: T | null): value is T {
  return value !== null;
}

function itemKindOf(row: HTMLElement): ItemKind | null {
  const model = row.dataset.aueModel;
  if (model) {
    const match = Object.entries(ITEM_MODELS).find(([, id]) => id === model);
    return match ? (match[0] as ItemKind) : null;
  }

  // published markup carries no model, so each item is told apart by what it holds
  const hasPicture = !!row.querySelector('picture, img');
  const hasLink = !!row.querySelector('a[href]');
  if (hasPicture) return hasLink ? 'social' : 'accolade';
  if (hasLink || cellsOf(row).some((cell) => isFlag(cell.lastElementChild ?? cell))) return 'menuLink';
  return 'info';
}

/**
 * Moves a cell's content into `target`, keeping its editor instrumentation. A cell that
 * wraps its text in a single paragraph is unwrapped, so no `<p>` lands inside a `<dt>` or `<p>`.
 */
function fill(target: HTMLElement, cell: Element | null | undefined): HTMLElement {
  if (!cell) return target;
  const only = cell.children.length === 1 ? cell.firstElementChild : null;
  const source = only?.tagName === 'P' && textOf(only) === textOf(cell) ? only : cell;
  moveInstrumentation(cell, target);
  if (source !== cell) moveInstrumentation(source, target);
  target.append(...source.childNodes);
  return target;
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
}

/** Splits a node's own children at every direct `<br>`, or null when there is none. */
function linesOf(node: Node): DocumentFragment[] | null {
  if (![...node.childNodes].some((child) => child.nodeName === 'BR')) return null;
  const lines = [document.createDocumentFragment()];
  [...node.childNodes].forEach((child) => {
    if (child.nodeName === 'BR') lines.push(document.createDocumentFragment());
    else lines[lines.length - 1]!.append(child);
  });
  return lines;
}

function toSpans(lines: DocumentFragment[]): HTMLSpanElement[] {
  return lines
    .filter((line) => textOf(line))
    .map((line) => {
      const span = create('span');
      span.append(line);
      return span;
    });
}

/**
 * Rewrites the heading's authored lines as `<span>`s, since a `<p>` is not allowed in an
 * `<h2>`. Soft breaks and separate paragraphs both start a new line, so the stylesheet
 * can indent every second one.
 */
function splitIntoLines(heading: HTMLElement): void {
  const ownLines = linesOf(heading);
  if (ownLines) {
    heading.replaceChildren(...toSpans(ownLines));
    return;
  }

  [...heading.children].forEach((element) => {
    if (!BLOCK_TAGS.includes(element.tagName)) return;
    const whole = document.createDocumentFragment();
    whole.append(...element.childNodes);
    const spans = toSpans(linesOf(whole) ?? [whole]);
    if (spans.length) element.replaceWith(...spans);
    else element.remove();
  });
}

function buildHeader(eyebrowCell?: Element | null, titleCell?: Element | null): HTMLElement | null {
  const header = create('div', `${BLOCK}-header`);

  if (hasContent(eyebrowCell)) header.append(fill(create('p', `${BLOCK}-eyebrow`), eyebrowCell));

  if (hasContent(titleCell)) {
    const heading = create('h2', `${BLOCK}-title`);
    moveInstrumentation(titleCell, heading);
    heading.append(...titleCell.childNodes);
    splitIntoLines(heading);
    header.append(heading);
  }

  return header.childElementCount ? header : null;
}

function buildDescription(cell?: Element | null): HTMLElement | null {
  if (!hasContent(cell)) return null;
  const description = create('div', `${BLOCK}-description`);
  moveInstrumentation(cell, description);
  description.append(...cell.childNodes);
  return description;
}

interface LinkParts {
  label: string;
  href: string;
  openInNewTab: boolean;
}

/** Reads a grouped link cell: the label, the link and the open-in-new-tab flag arrive as siblings. */
function readLink(cell?: Element | null): LinkParts {
  const children = [...(cell?.children || [])];
  const anchor = cell?.querySelector('a[href]');
  const label = children.find((element) => !element.querySelector('a') && !element.matches('a') && !isFlag(element));
  return {
    label: textOf(label),
    href: anchor?.getAttribute('href')?.trim() || '',
    openInNewTab: children.some((element) => textOf(element).toLowerCase() === 'true'),
  };
}

function applyTarget(anchor: HTMLAnchorElement, openInNewTab: boolean): void {
  if (!openInNewTab) return;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
}

function buildCta(cell?: Element | null): HTMLElement | null {
  const { label, href, openInNewTab } = readLink(cell);
  if (!label || !href) return null;

  const anchor = create('a', `${BLOCK}-cta-link`);
  anchor.href = href;
  anchor.textContent = label;
  anchor.dataset.testid = `${BLOCK}-booking-cta`;
  applyTarget(anchor, openInNewTab);

  const wrapper = create('div', `${BLOCK}-cta`);
  wrapper.append(anchor);
  return wrapper;
}

function prepareImage(picture: Element | null | undefined): void {
  const img = picture?.querySelector('img');
  if (!img) return;
  img.loading = 'lazy';
  img.decoding = 'async';
  if (!img.hasAttribute('alt')) img.alt = '';
}

/** The text cells of an item, matched by field name in the editor and by order otherwise. */
function textCells(row: HTMLElement, fields: string[]): (HTMLElement | undefined)[] {
  const cells = cellsOf(row).filter((cell) => !cell.querySelector('picture, img, a') && !isFlag(cell));
  const byName = fields.map((field) =>
    cells.find((cell) => cell.dataset.aueProp === field || !!cell.querySelector(`:scope > [data-aue-prop="${field}"]`)),
  );
  if (byName.some(Boolean)) return byName;
  return fields.map((_field, index) => cells.filter(hasContent)[index]);
}

function buildAccolade(row: HTMLElement): HTMLLIElement {
  const item = create('li', `${BLOCK}-accolade`);
  moveInstrumentation(row, item);

  const picture = row.querySelector('picture');
  const badge = create('div', `${BLOCK}-accolade-badge`);
  if (picture) {
    prepareImage(picture);
    badge.append(picture);
  }

  const [titleCell, subtitleCell] = textCells(row, ['title', 'subtitle']);
  const text = create('div', `${BLOCK}-accolade-text`);
  if (hasContent(titleCell)) text.append(fill(create('p', `${BLOCK}-accolade-title`), titleCell));
  if (hasContent(subtitleCell)) text.append(fill(create('p', `${BLOCK}-accolade-subtitle`), subtitleCell));

  item.append(badge, text);
  return item;
}

function buildInfoRow(row: HTMLElement): HTMLElement {
  const element = create('div', `${BLOCK}-row`);
  moveInstrumentation(row, element);
  const [labelCell, valueCell] = textCells(row, ['label', 'value']);
  element.append(fill(create('dt'), labelCell), fill(create('dd'), valueCell));
  return element;
}

/*
 * An item without its URL is dropped from the published page, but kept in the editor
 * so a freshly added one stays visible and selectable.
 */

function buildSocialLink(row: HTMLElement): HTMLLIElement | null {
  const picture = row.querySelector('picture');
  const href = row.querySelector('a[href]')?.getAttribute('href')?.trim();
  if (!href && !isUniversalEditor()) return null;

  const item = create('li');
  moveInstrumentation(row, item);
  prepareImage(picture);
  if (!href) {
    item.append(picture ?? create('span', `${BLOCK}-social-placeholder`));
    return item;
  }

  const anchor = create('a', `${BLOCK}-social-link`);
  anchor.href = href;
  anchor.dataset.testid = `${BLOCK}-social-link`;
  applyTarget(anchor, true);
  if (picture) anchor.append(picture);
  if (!textOf(anchor) && !picture?.querySelector('img')?.alt) {
    anchor.setAttribute('aria-label', anchor.hostname || href);
  }
  item.append(anchor);
  return item;
}

function buildMenuLink(row: HTMLElement): HTMLLIElement | null {
  // label, URL and flag are one grouped field, so they share a single cell
  const cell = cellsOf(row).find(hasContent);
  const { label, href, openInNewTab } = readLink(cell);
  if (!href && !isUniversalEditor()) return null;

  const item = create('li');
  moveInstrumentation(row, item);
  if (!href) {
    const placeholder = create('span', `${BLOCK}-menu-link`);
    placeholder.textContent = label || 'Menu link';
    item.append(placeholder);
    return item;
  }

  const anchor = create('a', `${BLOCK}-menu-link`);
  anchor.href = href;
  anchor.textContent = label || href;
  anchor.dataset.testid = `${BLOCK}-menu-link`;
  applyTarget(anchor, openInNewTab);
  item.append(anchor);
  return item;
}

/** A labelled details row holding a list (social icons or menu links). */
function buildListRow(
  labelCell: Element | null | undefined,
  items: HTMLLIElement[],
  modifier: string,
): HTMLElement | null {
  if (!items.length && !(isUniversalEditor() && hasContent(labelCell))) return null;
  const element = create('div', `${BLOCK}-row ${BLOCK}-row-${modifier}`);
  const list = create('ul', `${BLOCK}-${modifier}`);
  list.append(...items);
  const value = create('dd');
  value.append(list);
  element.append(fill(create('dt'), hasContent(labelCell) ? labelCell : null), value);
  return element;
}

/** Fades and lifts each part in the first time it scrolls into view; the stylesheet owns the timing. */
function setupReveal(block: HTMLElement, parts: HTMLElement[]): void {
  if (
    !('IntersectionObserver' in window) ||
    isUniversalEditor() ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  block.classList.add('is-animated');
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  parts.forEach((part) => observer.observe(part));
}

export default function decorate(block: HTMLElement): void {
  const rows = [...block.children] as HTMLElement[];
  const inEditor = rows.some((row) => row.dataset.aueModel);
  const itemRows = rows.filter((row, index) => (inEditor ? !!row.dataset.aueModel : index >= FIELD_ROW_COUNT));
  const fieldRows = rows.filter((row) => !itemRows.includes(row));

  const [eyebrowRow, titleRow, descriptionRow, ctaRow, socialLabelRow, menuLabelRow] = applyBlockIdentity(
    block,
    fieldRows,
    { contentRows: CONTENT_FIELDS.length },
  ).map((row) => cellsOf(row)[0] ?? row);

  const items: Record<ItemKind, HTMLElement[]> = { accolade: [], info: [], social: [], menuLink: [] };
  itemRows.forEach((row) => {
    const kind = itemKindOf(row);
    if (kind) items[kind].push(row);
  });

  const header = buildHeader(eyebrowRow, titleRow);

  const overview = create('div', `${BLOCK}-overview`);
  const description = buildDescription(descriptionRow);
  if (description) overview.append(description);
  if (items.accolade.length) {
    const accolades = create('ul', `${BLOCK}-accolades`);
    accolades.append(...items.accolade.map(buildAccolade));
    overview.append(accolades);
  }
  const cta = buildCta(ctaRow);
  if (cta) overview.append(cta);

  const details = create('dl', `${BLOCK}-details`);
  details.append(...items.info.map(buildInfoRow));
  [
    buildListRow(socialLabelRow, items.social.map(buildSocialLink).filter(isPresent), 'social'),
    buildListRow(menuLabelRow, items.menuLink.map(buildMenuLink).filter(isPresent), 'menus'),
  ].forEach((row) => row && details.append(row));
  [...details.children].forEach((row, index) => {
    (row as HTMLElement).style.setProperty('--menu-v1-row-index', String(index));
  });

  const body = create('div', `${BLOCK}-body`);
  if (overview.childElementCount) body.append(overview);
  if (details.childElementCount) body.append(details);

  block.textContent = '';
  block.dataset.testid = BLOCK;
  if (header) block.append(header);
  if (body.childElementCount) block.append(body);

  setupReveal(
    block,
    [header, overview, details].filter((part): part is HTMLElement => !!part?.isConnected),
  );
}
