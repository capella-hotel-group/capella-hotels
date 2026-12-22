import { moveInstrumentation } from '@/app/scripts';
import { applyBlockIdentity } from '@/utils/block-identity';
import { isUniversalEditor } from '@/utils/env';

/*
 * menu-v1 (CAP-207)
 * Every model field renders as a single-cell row in model order: the `id` row, then
 * CONTENT_FIELDS. The four lists (accolades, details, socials, menus) are multifields,
 * so each arrives inside its own cell. Test IDs are assigned here, never authored.
 */

const BLOCK = 'menu-v1';

const CONTENT_FIELDS = [
  'eyebrow',
  'title',
  'description',
  'cta',
  'accolades',
  'details',
  'socialLabel',
  'socials',
  'menuLabel',
  'menus',
] as const;
type ContentField = (typeof CONTENT_FIELDS)[number];

const FLAGS = ['true', 'false'];
const BLOCK_TAGS = ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'];

function textOf(node?: Node | null): string {
  return node?.textContent?.trim() || '';
}

function hasContent(cell: Element | null | undefined): cell is HTMLElement {
  return !!cell && (textOf(cell) !== '' || !!cell.querySelector('picture, img, a'));
}

function isFlag(element: Element | null | undefined): boolean {
  return !!element && FLAGS.includes(textOf(element).toLowerCase());
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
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

/* ---------- multifields ---------- */

interface Entry {
  pictures: HTMLPictureElement[];
  links: HTMLAnchorElement[];
  flags: string[];
  /** the text fields, in model order (an empty field is dropped from the markup) */
  texts: Element[];
  /** the authored list item, when the entry arrives as one */
  source: HTMLElement | null;
}

function toEntry(parts: Element[], source: HTMLElement | null): Entry {
  const entry: Entry = { pictures: [], links: [], flags: [], texts: [], source };
  parts.forEach((part) => {
    const picture = part.matches('picture') ? part : part.querySelector('picture');
    const link = part.matches('a[href]') ? part : part.querySelector('a[href]');
    if (picture) entry.pictures.push(picture as HTMLPictureElement);
    else if (link) entry.links.push(link as HTMLAnchorElement);
    else if (isFlag(part)) entry.flags.push(textOf(part).toLowerCase());
    else if (textOf(part)) entry.texts.push(part);
  });
  return entry;
}

/**
 * Splits a multifield cell into its entries. Entries arrive either as a flat run of
 * one `<p>` per filled field separated by `<hr>`, or, when every entry has a single
 * filled field, as a `<ul>` with one `<li>` per entry.
 */
function entriesOf(cell: Element | null | undefined): Entry[] {
  if (!cell) return [];

  if (cell.querySelector(':scope > hr')) {
    const groups: Element[][] = [[]];
    [...cell.children].forEach((child) => {
      if (child.tagName === 'HR') groups.push([]);
      else groups[groups.length - 1]!.push(child);
    });
    return groups.filter((group) => group.some(hasContent)).map((group) => toEntry(group, null));
  }

  const items = [...cell.querySelectorAll<HTMLElement>(':scope > ul > li, :scope > ol > li')];
  if (items.length) {
    return items.filter(hasContent).map((item) => toEntry(item.children.length ? [...item.children] : [item], item));
  }

  return hasContent(cell) ? [toEntry(cell.children.length ? [...cell.children] : [cell], null)] : [];
}

/** Creates the list that replaces an authored multifield, carrying its instrumentation. */
function listFor(cell: Element | null | undefined, className: string): HTMLUListElement {
  const list = create('ul', className);
  if (cell) moveInstrumentation(cell, list);
  return list;
}

function itemFor(entry: Entry, className?: string): HTMLLIElement {
  const item = create('li', className);
  if (entry.source) moveInstrumentation(entry.source, item);
  return item;
}

function textElement(tag: 'p' | 'dt' | 'dd', className: string | undefined, part?: Element): HTMLElement {
  const element = create(tag, className);
  if (part) {
    moveInstrumentation(part, element);
    element.append(...part.childNodes);
  }
  return element;
}

function prepareImage(picture: HTMLPictureElement | undefined, alt?: Element): void {
  const img = picture?.querySelector('img');
  if (!img) return;
  img.loading = 'lazy';
  img.decoding = 'async';
  // the authored alt text outranks whatever the asset itself carries
  if (textOf(alt)) img.alt = textOf(alt);
  else if (!img.hasAttribute('alt')) img.alt = '';
}

function applyTarget(anchor: HTMLAnchorElement, openInNewTab: boolean): void {
  if (!openInNewTab) return;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
}

/* ---------- heading ---------- */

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

/* ---------- overview ---------- */

function buildDescription(cell?: Element | null): HTMLElement | null {
  if (!hasContent(cell)) return null;
  const description = create('div', `${BLOCK}-description`);
  moveInstrumentation(cell, description);
  description.append(...cell.childNodes);
  return description;
}

/** Reads the grouped CTA cell: label, link and open-in-new-tab flag arrive as siblings. */
function buildCta(cell?: Element | null): HTMLElement | null {
  const children = [...(cell?.children || [])];
  const href = cell?.querySelector('a[href]')?.getAttribute('href')?.trim();
  const label = textOf(children.find((element) => !element.querySelector('a') && !isFlag(element)));
  if (!label || !href) return null;

  const anchor = create('a', `${BLOCK}-cta-link`);
  anchor.href = href;
  anchor.textContent = label;
  anchor.dataset.testid = `${BLOCK}-booking-cta`;
  applyTarget(
    anchor,
    children.some((element) => textOf(element).toLowerCase() === 'true'),
  );

  const wrapper = create('div', `${BLOCK}-cta`);
  wrapper.append(anchor);
  return wrapper;
}

/** Accolade entry fields: image, altText, title, subtitle. */
function buildAccolades(cell?: Element | null): HTMLUListElement | null {
  const entries = entriesOf(cell).filter((entry) => entry.pictures.length || entry.texts.length);
  if (!entries.length) return null;

  const list = listFor(cell, `${BLOCK}-accolades`);
  entries.forEach((entry) => {
    const [alt, title, subtitle] = entry.texts;
    const item = itemFor(entry, `${BLOCK}-accolade`);

    const badge = create('div', `${BLOCK}-accolade-badge`);
    const picture = entry.pictures[0];
    if (picture) {
      prepareImage(picture, alt);
      badge.append(picture);
    }

    const text = create('div', `${BLOCK}-accolade-text`);
    if (title) text.append(textElement('p', `${BLOCK}-accolade-title`, title));
    if (subtitle) text.append(textElement('p', `${BLOCK}-accolade-subtitle`, subtitle));

    item.append(badge, text);
    list.append(item);
  });
  return list;
}

/* ---------- details ---------- */

/** Detail entry fields: label, value. */
function buildDetailRows(cell?: Element | null): HTMLElement[] {
  return entriesOf(cell).map((entry) => {
    const [label, value] = entry.texts;
    const row = create('div', `${BLOCK}-row`);
    if (entry.source) moveInstrumentation(entry.source, row);
    row.append(textElement('dt', undefined, label), textElement('dd', undefined, value));
    return row;
  });
}

/** Social entry fields: image, altText, link. Entries without a link are not rendered. */
function buildSocials(cell?: Element | null): HTMLUListElement | null {
  const entries = entriesOf(cell).filter((entry) => entry.links.length);
  if (!entries.length) return null;

  const list = listFor(cell, `${BLOCK}-social`);
  entries.forEach((entry) => {
    const href = entry.links[0]!.getAttribute('href')!.trim();
    const picture = entry.pictures[0];
    prepareImage(picture, entry.texts[0]);

    const anchor = create('a', `${BLOCK}-social-link`);
    anchor.href = href;
    anchor.dataset.testid = `${BLOCK}-social-link`;
    applyTarget(anchor, true);
    if (picture) anchor.append(picture);
    if (!picture?.querySelector('img')?.alt) anchor.setAttribute('aria-label', anchor.hostname || href);

    const item = itemFor(entry);
    item.append(anchor);
    list.append(item);
  });
  return list;
}

/** Menu entry fields: label, link, openInNewTab. Entries without a link are not rendered. */
function buildMenus(cell?: Element | null): HTMLUListElement | null {
  const entries = entriesOf(cell).filter((entry) => entry.links.length);
  if (!entries.length) return null;

  const list = listFor(cell, `${BLOCK}-menus`);
  entries.forEach((entry) => {
    const link = entry.links[0]!;
    const href = link.getAttribute('href')!.trim();

    const anchor = create('a', `${BLOCK}-menu-link`);
    anchor.href = href;
    anchor.textContent = textOf(entry.texts[0]) || textOf(link) || href;
    anchor.dataset.testid = `${BLOCK}-menu-link`;
    applyTarget(anchor, entry.flags.includes('true'));

    const item = itemFor(entry);
    item.append(anchor);
    list.append(item);
  });
  return list;
}

/** A labelled details row holding a list (social icons or menu links). */
function buildListRow(labelCell: Element | null | undefined, list: HTMLUListElement | null): HTMLElement | null {
  if (!list) return null;
  const row = create('div', `${BLOCK}-row ${BLOCK}-row-${list.className.replace(`${BLOCK}-`, '')}`);
  const value = create('dd');
  value.append(list);
  row.append(fill(create('dt'), hasContent(labelCell) ? labelCell : null), value);
  return row;
}

/* ---------- motion ---------- */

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
  const rows = applyBlockIdentity(block, [...block.children] as HTMLElement[], {
    contentRows: CONTENT_FIELDS.length,
  });
  const cell = Object.fromEntries(
    CONTENT_FIELDS.map((field, index) => [field, rows[index]?.firstElementChild ?? null]),
  ) as Record<ContentField, Element | null>;

  const header = buildHeader(cell.eyebrow, cell.title);

  const overview = create('div', `${BLOCK}-overview`);
  [buildDescription(cell.description), buildAccolades(cell.accolades), buildCta(cell.cta)].forEach(
    (part) => part && overview.append(part),
  );

  const details = create('dl', `${BLOCK}-details`);
  if (cell.details) moveInstrumentation(cell.details, details);
  details.append(...buildDetailRows(cell.details));
  [buildListRow(cell.socialLabel, buildSocials(cell.socials)), buildListRow(cell.menuLabel, buildMenus(cell.menus))]
    .filter((row): row is HTMLElement => !!row)
    .forEach((row) => details.append(row));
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
