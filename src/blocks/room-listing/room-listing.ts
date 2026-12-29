import { moveInstrumentation } from '@/app/scripts.js';
import { applyBlockIdentity } from '@/utils/block-identity.js';
import { getBasePathBasedOnEnv, isUniversalEditor, resolveDAMUrl } from '@/utils/env.js';
import { fillNumbers, formatNumber } from '@/utils/locale-number.js';
import { fetchTagChildren, normalizeTag } from '@/utils/tags.js';

// AEM persisted query listing the accommodation Content Fragments under `;path=<folder>`
const ROOMS_QUERY = '/graphql/execute.json/capella-hotels/PageListing';
// paths.json maps /content/capella-hotels/* to the site root
const SITE_CONTENT_ROOT = '/content/capella-hotels';
const DEFAULT_PAGE_SIZE = 6;
const DEFAULT_MORE_LABEL = 'Show more';
const DEFAULT_COMPARE_LABEL = 'Compare';
const DEFAULT_TRAY_HEADING = 'Compare rooms';
const DEFAULT_SELECTION_COUNT_TEXT = '{selected} of {max} selected';
const DEFAULT_CLEAR_ALL_LABEL = 'Clear all';
const DEFAULT_COMPARE_BUTTON_LABEL = 'Compare';
// Figma Room Comparison - Mobile 13396:42179: "On mobile, only allow to compare 2 rooms at once"
const COMPARE_MAX = 3;
const COMPARE_MAX_MOBILE = 2;
// min-width queries, so environments without layout (tests) fall back to the desktop behaviour
const TABLET_QUERY = '(width >= 768px)';
const DESKTOP_QUERY = '(width >= 1200px)';
const REVEAL_STAGGER_MS = 70;
const COLUMN_OUT_MS = 320;
const COLUMN_SLIDE_MS = 450;
const EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
const MODAL_FADE_MS = 450;

type ReviewLinkType = 'floorPlan' | '360';

interface RoomImage {
  src: string;
  alt: string;
}

interface ReviewLink {
  type: ReviewLinkType;
  url: string;
}

interface RoomSpecs {
  size: string;
  guests: string;
  view: string;
  bed: string;
  livingSpace: string;
  highlights: string;
}

interface Room {
  id: string;
  categoryId: string;
  categoryLabel: string;
  title: string;
  description: string;
  images: RoomImage[];
  reviewLinks: ReviewLink[];
  specs: RoomSpecs;
  availability: RoomCta | null;
  details: RoomCta | null;
}

interface RoomCta {
  label: string;
  url: string;
  newTab: boolean;
}

interface Category {
  id: string;
  label: string;
}

const DEFAULT_LISTING_LABELS = {
  allFilter: 'All',
  trayHint: 'Select one more room to compare.',
  maxSelectedTooltip: 'You can compare up to {max} rooms',
  floorPlan: 'Floor plan',
  view360: '360 view',
  loading: 'Loading rooms…',
  unavailable: 'Rooms are not available right now.',
  noRooms: 'No rooms are available.',
};

interface ListingLabels {
  allFilter: string;
  floorPlan: string;
  view360: string;
  loading: string;
  unavailable: string;
  noRooms: string;
}

const DEFAULT_ROW_HEADERS = ['Room type', 'Size', 'Guests', 'Bed', 'View', 'Living space', 'Highlights'] as const;
// content rows after the identity rows. Pages rendered before the label fields existed carry only
// the 7 listing fields (eyebrow through the load-more label); current pages carry all 27 fields
// plus the comparison row headers. Identity rows are measured from the tail against this count.
const LEGACY_CONTENT_ROW_COUNT = 7;
const CONTENT_ROW_COUNT = 27 + DEFAULT_ROW_HEADERS.length;
const contentRowCount = (rowCount: number): number =>
  rowCount > LEGACY_CONTENT_ROW_COUNT + 2 ? CONTENT_ROW_COUNT : LEGACY_CONTENT_ROW_COUNT;

const COMPARE_ROW_READERS: Array<(room: Room) => string> = [
  (room) => room.categoryLabel,
  (room) => room.specs.size,
  (room) => room.specs.guests,
  (room) => room.specs.bed,
  (room) => room.specs.view,
  (room) => room.specs.livingSpace,
  (room) => room.specs.highlights,
];

const DEFAULT_OVERLAY_LABELS = {
  heading: DEFAULT_TRAY_HEADING,
  close: 'Close',
  emptySlot: 'Add a room to compare',
  select: 'Select a room',
  remove: 'Remove',
};

const ICONS = {
  floorPlan:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21H3V3H21V21H16"/><path d="M11 3V8M11 11V21M11 12H21"/><path d="M16 21V17C14.9391 17 13.9217 17.4214 13.1716 18.1716C12.4214 18.9217 12 19.9391 12 21"/></svg>',
  '360':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5C5.5 4.5 6 4.5 6.5 4.5C8.5 4.5 8.5 7.5 6.5 7.5C8.5 7.5 8.5 10.5 6.5 10.5C6 10.5 5.5 10.5 5 10"/><path d="M13 4.5C11 4.5 10 6 10 8.5C10 11.2 13.5 11.2 13.5 8.7C13.5 6.5 10 6.5 10 8.7"/><path d="M18.5 6C18.5 5.17157 17.8284 4.5 17 4.5C16.1716 4.5 15.5 5.17157 15.5 6V9C15.5 9.82843 16.1716 10.5 17 10.5C17.8284 10.5 18.5 9.82843 18.5 9V6Z"/><path d="M21 5C21.5523 5 22 4.55228 22 4C22 3.44772 21.5523 3 21 3C20.4477 3 20 3.44772 20 4C20 4.55228 20.4477 5 21 5Z"/><path d="M19 13.8C20.3 14.5 21 15.5 21 16.5C21 19 17 21 12 21C7 21 3 19 3 16.5C3 14.2 7 13 12 13H15"/><path d="M13 11.5L15 13L13 14.5"/></svg>',
  size: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9V5H9M15 5H19V9M19 15V19H15M9 19H5V15"/><path d="M8 16L16 8M8 12.5V16H11.5M16 11.5V8H12.5"/></svg>',
  guests:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 10.5C10.3807 10.5 11.5 9.38071 11.5 8C11.5 6.61929 10.3807 5.5 9 5.5C7.61929 5.5 6.5 6.61929 6.5 8C6.5 9.38071 7.61929 10.5 9 10.5Z"/><path d="M4.5 18V16.5C4.5 15.3065 4.97411 14.1619 5.81802 13.318C6.66193 12.4741 7.80653 12 9 12C10.1935 12 11.3381 12.4741 12.182 13.318C13.0259 14.1619 13.5 15.3065 13.5 16.5V18"/><path d="M16.5 11C17.6046 11 18.5 10.1046 18.5 9C18.5 7.89543 17.6046 7 16.5 7C15.3954 7 14.5 7.89543 14.5 9C14.5 10.1046 15.3954 11 16.5 11Z"/><path d="M14.5 13.3C15.12 12.78 15.82 12.5 16.5 12.5C17.4283 12.5 18.3185 12.8687 18.9749 13.5251C19.6313 14.1815 20 15.0717 20 16V17.5"/></svg>',
  view: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="0.875" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19.875V11.125C5 9.26848 5.7375 7.48801 7.05025 6.17525C8.36301 4.8625 10.1435 4.125 12 4.125C13.8565 4.125 15.637 4.8625 16.9497 6.17525C18.2625 7.48801 19 9.26848 19 11.125V19.875H5Z"/><path d="M12 4.125V19.875"/><path d="M8.5 11.7812C9.34569 11.7812 10.0312 11.0957 10.0312 10.25C10.0312 9.40431 9.34569 8.71875 8.5 8.71875C7.65431 8.71875 6.96875 9.40431 6.96875 10.25C6.96875 11.0957 7.65431 11.7812 8.5 11.7812Z"/><path d="M5.875 17.25L8.5 14.625L11.125 17.25M12.875 17.25L15.0625 15.0625L18.125 18.125"/></svg>',
  prev: '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M14.0781 2.85938C11.4138 5.11652 8.9067 7.54509 6.42812 10.0022C7.7067 11.2737 8.99241 12.5451 10.3138 13.7665C11.3996 14.7737 12.9496 16.2094 14.0781 17.1451C11.9353 14.6165 7.85672 10.0022 7.85672 10.0022C7.85672 10.0022 13.0079 4.11851 14.0781 2.85938Z" fill="currentColor"/></svg>',
  next: '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6.42871 2.85938C9.093 5.11652 11.6001 7.54509 14.0787 10.0022C12.8001 11.2737 11.5144 12.5451 10.193 13.7665C9.10728 14.7737 7.55728 16.2094 6.42871 17.1451C8.57157 14.6165 12.5001 10.0022 12.5001 10.0022C12.5001 10.0022 7.49897 4.11851 6.42871 2.85938Z" fill="currentColor"/></svg>',
  close:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6L14.485 14.485M14.485 6L6 14.485"/></svg>',
  chevron:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7.5L10 12.5L15 7.5"/></svg>',
};

const textOf = (element?: Element | null): string => element?.textContent?.trim() || '';
// aem-content renders as a link; fall back to the cell text
const rowLinkOrText = (row: Element): string => row.querySelector('a')?.getAttribute('href')?.trim() || textOf(row);
const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
// CAP-138: compare spec values ignoring case, whitespace and punctuation (e.g. "77 m²" vs "77M²", "1,200" vs "1200")
const normalizeCompareValue = (value: string): string => value.replace(/[\s\p{P}]/gu, '').toLowerCase();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function iconButton(className: string, icon: string, label: string, testId: string): HTMLButtonElement {
  const button = el('button', className);
  button.type = 'button';
  button.innerHTML = icon;
  button.setAttribute('aria-label', label);
  button.dataset.testid = testId;
  return button;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function onMediaChange(query: MediaQueryList, listener: () => void): void {
  if (typeof query.addEventListener === 'function') query.addEventListener('change', listener);
}

/* ---------- data ---------- */

// keeps only http(s) and same-origin paths; DAM paths are served by the publish origin
function safeUrl(value: unknown): string {
  const raw = str(value);
  if (!raw) return '';
  try {
    const url = new URL(raw, window.location.origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (url.origin !== window.location.origin) return url.href;
    const path = `${url.pathname}${url.search}${url.hash}`;
    return url.pathname.startsWith('/content/dam/') ? resolveDAMUrl(path) : path;
  } catch {
    return '';
  }
}

// a Content Fragment reference arrives as { _path, _publishUrl }; site pages map through paths.json
function referencePath(value: unknown): string {
  const ref = record(value);
  return str(ref._path) || str(ref._publishUrl) || str(value);
}

function pageUrl(path: string): string {
  if (!path.startsWith(`${SITE_CONTENT_ROOT}/`)) return safeUrl(path);
  return safeUrl(path.slice(SITE_CONTENT_ROOT.length).replace(/\.html$/, ''));
}

// internal page reference wins over the external URL, as in the other CF-driven blocks
function parseCta(data: Record<string, unknown>, prefix: string, labelKey: string): RoomCta | null {
  const internal = referencePath(data[`${prefix}InternalLink`]);
  const url = internal ? pageUrl(internal) : safeUrl(data[`${prefix}ExternalLink`]);
  const label = str(data[labelKey]);
  if (!url || !label) return null;
  return { label, url, newTab: data[`${prefix}OpenInNewTab`] === true };
}

const SPEC_KEYS: Array<keyof RoomSpecs> = ['size', 'guests', 'view', 'bed', 'livingSpace', 'highlights'];
const specKey = (key: string): string => key.toLowerCase().replace(/[^a-z0-9]/g, '');
const SPEC_KEY_LOOKUP = new Map(SPEC_KEYS.map((key) => [specKey(key), key]));

// CAP-236: the `specs` multifield holds one "key || value" entry per spec and replaces the
// legacy `specifications` JSON field, which is still read when no entry parses.
function parseSpecs(data: Record<string, unknown>): RoomSpecs {
  const entries = (Array.isArray(data.specs) ? data.specs : [])
    .map((entry) => {
      const [key = '', ...rest] = str(entry).split('||');
      return [SPEC_KEY_LOOKUP.get(specKey(key)), rest.join('||').trim()] as const;
    })
    .filter((entry): entry is readonly [keyof RoomSpecs, string] => !!entry[0] && !!entry[1]);
  const source: Record<string, unknown> = entries.length ? Object.fromEntries(entries) : record(data.specifications);
  return Object.fromEntries(SPEC_KEYS.map((key) => [key, str(source[key])])) as unknown as RoomSpecs;
}

function parseRoom(value: unknown, index: number): Room | null {
  const data = record(value);
  const title = str(data.title);
  if (!title) return null;
  const alt = str(data.carouselImageAltText);
  const images = (Array.isArray(data.carouselImages) ? data.carouselImages : [])
    .map((image) => safeUrl(referencePath(image)))
    .filter(Boolean)
    .map((src) => ({ src, alt }));
  const reviewType = data.reviewLinkType;
  const reviewUrl = safeUrl(data.reviewLinkUrl);
  const reviewLinks: ReviewLink[] =
    (reviewType === 'floorPlan' || reviewType === '360') && reviewUrl ? [{ type: reviewType, url: reviewUrl }] : [];
  const category = Array.isArray(data.category) ? data.category[0] : data.category;
  return {
    id: str(data._path) || `room-${index + 1}`,
    categoryId: normalizeTag(str(category)),
    // the fragment carries only the tag id; the label is filled in from the tag titles
    categoryLabel: '',
    title,
    description: str(record(data.description).plaintext) || str(data.description),
    images,
    reviewLinks,
    specs: parseSpecs(data),
    availability: parseCta(data, 'availabilityCta', 'availabilityctalabel'),
    details: parseCta(data, 'detailsCta', 'detailsCtaLabel'),
  };
}

async function loadRooms(fragmentPath: string): Promise<Room[]> {
  const folder = fragmentPath.replace(/\.(?:html|json)$/i, '');
  // nothing to list until the author picks a folder; the pattern also keeps the path out of the query syntax
  if (!/^\/content\/dam\/[\w\-/.]+$/.test(folder)) return [];
  const response = await fetch(`${getBasePathBasedOnEnv()}${ROOMS_QUERY};path=${folder}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Rooms request failed: ${response.status}`);
  const payload = record(await response.json());
  const items = record(record(payload.data).listContentList).items;
  const seen = new Set<string>();
  return (Array.isArray(items) ? items : []).map(parseRoom).filter((room): room is Room => {
    if (!room || seen.has(room.id)) return false;
    seen.add(room.id);
    return true;
  });
}

function rootTagPath(tag: string): string {
  const id = normalizeTag(tag);
  const separator = id.indexOf(':');
  if (separator < 1) return '';
  return `/content/cq:tags/${id.slice(0, separator)}/${id.slice(separator + 1)}`.replace(/\/+$/, '');
}

/**
 * Room types are the direct children of the authored root tag. The tag servlet has no
 * meaningful order, so types follow the order rooms arrive in; unused types go last.
 */
async function loadCategories(rootTag: string, rooms: Room[]): Promise<Category[]> {
  const path = rootTagPath(rootTag);
  if (!path) return [];
  const rootId = normalizeTag(path);
  const titles = await fetchTagChildren(path);
  const rank = (id: string): number => {
    const index = rooms.findIndex((room) => room.categoryId === id);
    return index < 0 ? rooms.length : index;
  };
  return [...titles]
    .filter(([id]) => id.startsWith(`${rootId}/`) && !id.slice(rootId.length + 1).includes('/'))
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => rank(a.id) - rank(b.id));
}

/* ---------- heading ---------- */

// the Universal Editor nests one more instrumented div inside a richtext cell
function resolveField(row: HTMLElement): HTMLElement {
  let field = row;
  while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
    field = field.firstElementChild as HTMLElement;
  }
  return field;
}

// `<p>one<br>two</p>` becomes `<p>one</p><p>two</p>` so every line can be indented and masked
function splitOnLineBreaks(container: Element): void {
  [...container.children].forEach((element) => {
    if (!element.querySelector('br')) return;
    const lines = [document.createDocumentFragment()];
    [...element.childNodes].forEach((node) => {
      if (node.nodeName === 'BR') lines.push(document.createDocumentFragment());
      else lines[lines.length - 1]!.append(node);
    });
    const paragraphs = lines
      .filter((line) => line.textContent?.trim())
      .map((line) => {
        const paragraph = document.createElement(element.tagName);
        paragraph.append(line);
        return paragraph;
      });
    if (paragraphs.length) element.replaceWith(...paragraphs);
  });
}

/**
 * Moves the title field into an `<h2>`. A heading only accepts phrasing content, so each
 * line becomes a `<span>`; the stylesheet shows them as blocks so the stagger still applies.
 */
function buildHeading(field: HTMLElement, takeInstrumentation: boolean): HTMLElement {
  const heading = el('h2', 'room-listing-title');
  if (takeInstrumentation) moveInstrumentation(field, heading);
  [...field.childNodes].forEach((node) => {
    if (node.nodeName === 'P' || node.nodeName === 'DIV') {
      const line = document.createElement('span');
      line.append(...node.childNodes);
      heading.append(line);
    } else if (node.nodeType !== Node.TEXT_NODE || node.textContent?.trim()) {
      heading.append(node);
    }
  });
  return heading;
}

function prepareTitleLines(title: HTMLElement): void {
  [...title.children].forEach((line, index) => {
    const inner = el('span', 'room-listing-title-line-inner');
    inner.append(...line.childNodes);
    line.append(inner);
    line.classList.add('room-listing-title-line');
    (line as HTMLElement).style.setProperty('--line-index', String(index + 1));
  });
}

function revealOnce(element: HTMLElement, callback: () => void): void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      callback();
    },
    { threshold: 0.4 },
  );
  observer.observe(element);
}

function buildHeader(eyebrowRow?: HTMLElement, titleRow?: HTMLElement): HTMLElement {
  const header = el('div', 'room-listing-header');
  if (eyebrowRow && textOf(eyebrowRow)) {
    resolveField(eyebrowRow).classList.add('room-listing-eyebrow');
    header.append(eyebrowRow);
  }
  if (titleRow && textOf(titleRow)) {
    const field = resolveField(titleRow);
    splitOnLineBreaks(field);
    const title = buildHeading(field, field !== titleRow);
    if (field === titleRow) titleRow.replaceChildren(title);
    else field.replaceWith(title);
    header.append(titleRow);
    if (!prefersReducedMotion() && !isUniversalEditor() && 'IntersectionObserver' in window) {
      prepareTitleLines(title);
      header.classList.add('is-animated');
      revealOnce(header, () => header.classList.add('is-in'));
    }
  }
  if (!header.childElementCount) header.hidden = true;
  return header;
}

/* ---------- media ---------- */

function createCarousel(images: RoomImage[], label: string): HTMLElement {
  const media = el('div', 'room-listing-media');
  const track = el('div', 'room-listing-track');
  images.forEach((image, index) => {
    const img = el('img');
    img.src = image.src;
    img.alt = image.alt || `${label}, photo ${index + 1}`;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 800;
    img.height = 600;
    const loaded = (): void => {
      img.classList.add('is-loaded');
      if (index === 0) media.classList.remove('is-loading');
    };
    if (img.complete && img.naturalWidth) loaded();
    else {
      if (index === 0) media.classList.add('is-loading');
      img.addEventListener('load', loaded, { once: true });
      img.addEventListener('error', loaded, { once: true });
    }
    track.append(img);
  });
  media.append(track);
  if (images.length < 2) return media;

  const slides = [...track.children] as HTMLElement[];
  const counter = el('span', 'room-listing-counter');
  counter.setAttribute('aria-hidden', 'true');
  media.tabIndex = 0;
  media.setAttribute('role', 'region');
  media.setAttribute('aria-roledescription', 'carousel');
  media.setAttribute('aria-label', `${label} photos`);

  let active = 0;
  const go = (index: number): void => {
    active = (index + slides.length) % slides.length;
    track.style.transform = `translateX(${-100 * active}%)`;
    counter.textContent = `${active + 1} / ${slides.length}`;
    slides.forEach((slide, slideIndex) => slide.setAttribute('aria-hidden', String(slideIndex !== active)));
  };

  const prev = iconButton(
    'room-listing-arrow room-listing-arrow-prev',
    ICONS.prev,
    'Previous photo',
    'room-listing-previous',
  );
  const next = iconButton('room-listing-arrow room-listing-arrow-next', ICONS.next, 'Next photo', 'room-listing-next');
  prev.addEventListener('click', () => go(active - 1));
  next.addEventListener('click', () => go(active + 1));
  media.addEventListener('keydown', (event) => {
    if (event.target !== media) return;
    if (event.key === 'ArrowLeft') go(active - 1);
    else if (event.key === 'ArrowRight') go(active + 1);
  });

  let startX: number | null = null;
  media.addEventListener('touchstart', (event) => (startX = event.touches[0]?.clientX ?? null), { passive: true });
  media.addEventListener('touchend', (event) => {
    const endX = event.changedTouches[0]?.clientX;
    if (startX === null || endX === undefined) return;
    const delta = endX - startX;
    startX = null;
    if (Math.abs(delta) > 40) go(active + (delta < 0 ? 1 : -1));
  });

  media.append(prev, next, counter);
  go(0);
  return media;
}

function createReviewLinks(room: Room, labels: Record<ReviewLinkType, string>): HTMLElement | null {
  if (!room.reviewLinks.length) return null;
  const links = el('div', 'room-listing-review-links');
  room.reviewLinks.forEach((link) => {
    const label = labels[link.type];
    const anchor = el('a', 'room-listing-review-link');
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.dataset.testid = 'room-listing-review-link';
    anchor.setAttribute('aria-label', `${label}, ${room.title} (opens in a new tab)`);
    anchor.innerHTML = ICONS[link.type];
    anchor.append(el('span', 'room-listing-review-label', label));
    links.append(anchor);
  });
  return links;
}

function ctaLink(cta: RoomCta, className: string, testId: string, room: Room): HTMLAnchorElement {
  const anchor = el('a', className, cta.label);
  anchor.href = cta.url;
  anchor.dataset.testid = testId;
  anchor.setAttribute('aria-label', `${cta.label}, ${room.title}${cta.newTab ? ' (opens in a new tab)' : ''}`);
  if (cta.newTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  return anchor;
}

function createActions(room: Room, scope: string): HTMLElement {
  const actions = el('div', 'room-listing-actions');
  if (room.availability) {
    actions.append(ctaLink(room.availability, 'room-listing-button', `${scope}-check-availability`, room));
  }
  if (room.details) actions.append(ctaLink(room.details, 'room-listing-link', `${scope}-discover`, room));
  return actions;
}

/* ---------- compare ---------- */

interface CompareApi {
  register(input: HTMLInputElement, label: HTMLElement, roomId: string): void;
}

interface CompareLabels {
  compareLabel: string;
  trayHeading: string;
  selectionCountText: string;
  clearAllLabel: string;
  compareButtonLabel: string;
  overlayEyebrow: string;
  overlayHeading: string;
  overlayCloseLabel: string;
  overlaySelectionCountText: string;
  overlayEmptySlotLabel: string;
  overlaySelectLabel: string;
  overlayRemoveLabel: string;
  rowHeaders: string[];
  trayHint: string;
  maxSelectedTooltip: string;
}

function formatSelectionCount(template: string, selected: number, maximum: number): string {
  return fillNumbers(template, { selected, max: maximum });
}

function createCompare(
  block: HTMLElement,
  rooms: Room[],
  eyebrow: string,
  categoryLabels: Map<string, string>,
  labels: CompareLabels,
): CompareApi {
  const byId = new Map(rooms.map((room) => [room.id, room]));
  const boxes: Array<{ input: HTMLInputElement; label: HTMLElement; roomId: string; limit: HTMLElement }> = [];
  const tabletUp = window.matchMedia(TABLET_QUERY);
  const desktopUp = window.matchMedia(DESKTOP_QUERY);
  const maxRooms = (): number => (tabletUp.matches ? COMPARE_MAX : COMPARE_MAX_MOBILE);
  let picked: string[] = [];
  // rows the visitor opened or closed in the open dialog, by row index; reset on every open
  const rowToggles = new Map<number, boolean>();
  let justAdded = '';
  let removing = false;
  // column x positions taken just before a room leaves, so the rest can slide into place
  let slideFrom: Map<string, number> | null = null;

  // tray
  const tray = el('aside', 'room-listing-tray');
  tray.setAttribute('aria-label', labels.trayHeading);
  tray.dataset.testid = 'room-listing-tray';
  const toggle = el('button', 'room-listing-tray-head');
  toggle.type = 'button';
  toggle.dataset.testid = 'room-listing-tray-toggle';
  toggle.setAttribute('aria-expanded', 'true');
  const trayTitle = el('span', 'room-listing-tray-title');
  const count = el('span', 'room-listing-tray-count');
  count.setAttribute('aria-live', 'polite');
  trayTitle.append(el('span', 'room-listing-tray-eyebrow', labels.trayHeading), count);
  toggle.append(trayTitle);
  toggle.insertAdjacentHTML('beforeend', ICONS.chevron);
  // mobile minimised bar (Figma 13396:41220): a thumbnail per picked room plus the free slots
  const thumbs = el('ul', 'room-listing-tray-thumbs');
  thumbs.setAttribute('aria-hidden', 'true');
  const slotsWrap = el('div', 'room-listing-tray-slots');
  slotsWrap.id = `${block.id || 'room-listing'}-tray-slots`;
  toggle.setAttribute('aria-controls', slotsWrap.id);
  const slots = el('ul', 'room-listing-tray-list');
  slotsWrap.append(slots);
  const hint = el('p', 'room-listing-tray-hint', labels.trayHint);
  const trayActions = el('div', 'room-listing-tray-actions');
  const clear = el('button', 'room-listing-link', labels.clearAllLabel);
  clear.type = 'button';
  clear.dataset.testid = 'room-listing-clear-all';
  const open = el('button', 'room-listing-button room-listing-button-solid');
  open.type = 'button';
  open.dataset.testid = 'room-listing-compare-open';
  trayActions.append(clear, open);
  tray.append(thumbs, toggle, slotsWrap, hint, trayActions);

  // full-page comparison
  const dialog = el('dialog', 'room-listing-compare');
  dialog.dataset.testid = 'room-listing-compare-modal';
  const dialogTitleId = `${block.id || 'room-listing'}-compare-title`;
  dialog.setAttribute('aria-labelledby', dialogTitleId);
  const dialogInner = el('div', 'room-listing-compare-inner');
  const dialogHead = el('div', 'room-listing-compare-head');
  const dialogHeading = el('div', 'room-listing-compare-heading');
  const dialogEyebrow = labels.overlayEyebrow || eyebrow;
  if (dialogEyebrow) dialogHeading.append(el('p', 'room-listing-compare-eyebrow', dialogEyebrow));
  const dialogTitle = el('h2', 'room-listing-compare-title', labels.overlayHeading);
  dialogTitle.id = dialogTitleId;
  dialogHeading.append(dialogTitle);
  const close = el('button', 'room-listing-compare-close');
  close.type = 'button';
  close.dataset.testid = 'room-listing-compare-close';
  // mobile shows the icon only, so the button keeps the label as its name
  close.setAttribute('aria-label', labels.overlayCloseLabel);
  close.append(el('span', 'room-listing-compare-close-label', labels.overlayCloseLabel));
  close.insertAdjacentHTML('beforeend', ICONS.close);
  dialogHead.append(dialogHeading, close);

  // mobile: once the room cards scroll away, a compact bar keeps the heading, close and the
  // compared rooms in view (Figma 13396:41969)
  const bar = el('div', 'room-listing-compare-bar');
  bar.setAttribute('aria-hidden', 'true');
  const barTop = el('div', 'room-listing-compare-bar-top');
  barTop.append(el('p', 'room-listing-compare-bar-title', labels.overlayHeading));
  const barClose = iconButton(
    'room-listing-compare-bar-close',
    ICONS.close,
    labels.overlayCloseLabel,
    'room-listing-compare-bar-close',
  );
  barClose.tabIndex = -1;
  barTop.append(barClose);
  const barRooms = el('ul', 'room-listing-compare-bar-rooms');
  bar.append(barTop, barRooms);
  const scroller = el('div', 'room-listing-compare-scroll');
  const table = el('div', 'room-listing-compare-table');
  table.setAttribute('role', 'table');
  table.setAttribute('aria-label', 'Room comparison');
  scroller.append(table);
  dialogInner.append(dialogHead, scroller);
  dialog.append(bar, dialogInner);

  block.append(tray, dialog);

  // column x positions (keyed by data-col) taken before the table rebuilds, so every column
  // that survives can slide from where it was
  const captureColumns = (): void => {
    if (!dialog.open || prefersReducedMotion()) return;
    slideFrom = new Map(
      [...table.querySelectorAll<HTMLElement>('.room-listing-compare-rooms > [data-col]')].map((column) => [
        column.dataset.col || '',
        column.getBoundingClientRect().left,
      ]),
    );
  };

  const add = (roomId: string): void => {
    if (picked.includes(roomId) || picked.length >= maxRooms() || !byId.has(roomId)) return;
    captureColumns();
    picked.push(roomId);
    justAdded = roomId;
    render();
  };

  const remove = (roomId: string): void => {
    captureColumns();
    const slot = slots.querySelector<HTMLElement>(`[data-room-id="${CSS.escape(roomId)}"]`);
    picked = picked.filter((id) => id !== roomId);
    // the tray sits behind the open dialog, so skip its exit and let the columns slide now
    if (slot && !prefersReducedMotion() && !dialog.open) {
      slot.classList.add('is-leaving');
      window.setTimeout(render, 280);
    } else render();
  };

  // only one room picker is open at a time; this closes the open one
  let closeOpenPicker: (() => void) | null = null;

  // custom listbox (Figma 10414:30797 / 10414:30853): options carry a thumbnail and the
  // room's size and view, grouped by room type
  const createPicker = (index: number): HTMLElement => {
    const cell = el('div', 'room-listing-compare-cell room-listing-compare-empty');
    cell.setAttribute('role', 'cell');
    cell.append(el('div', 'room-listing-compare-placeholder', labels.overlayEmptySlotLabel));

    const picker = el('div', 'room-listing-compare-picker');
    const listId = `${block.id || 'room-listing'}-picker-${index}`;
    const button = el('button', 'room-listing-compare-picker-button');
    button.type = 'button';
    button.dataset.testid = 'room-listing-compare-select';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', listId);
    button.append(el('span', 'room-listing-compare-picker-label', labels.overlaySelectLabel));
    button.insertAdjacentHTML('beforeend', ICONS.chevron);

    const list = el('ul', 'room-listing-compare-picker-list');
    list.id = listId;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', labels.overlaySelectLabel);
    list.tabIndex = -1;

    const options: HTMLElement[] = [];
    // bucket by category in first-seen order so each heading appears once
    const groups = new Map<string, Room[]>();
    rooms
      .filter((room) => !picked.includes(room.id))
      .forEach((room) => {
        const group = categoryLabels.get(room.categoryId) || room.categoryLabel || '';
        groups.set(group, [...(groups.get(group) ?? []), room]);
      });
    groups.forEach((groupRooms, group) => {
      if (group) {
        const heading = el('li', 'room-listing-compare-picker-group', group);
        heading.setAttribute('role', 'presentation');
        list.append(heading);
      }
      groupRooms.forEach((room) => {
        const option = el('li', 'room-listing-compare-picker-option');
        option.id = `${listId}-${room.id}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.dataset.roomId = room.id;
        option.dataset.testid = 'room-listing-compare-option';
        if (room.images[0]) {
          const thumb = el('img');
          thumb.src = room.images[0].src;
          thumb.alt = '';
          thumb.width = 56;
          thumb.height = 42;
          thumb.loading = 'lazy';
          option.append(thumb);
        }
        const text = el('span', 'room-listing-compare-picker-text');
        text.append(el('span', 'room-listing-compare-picker-name', room.title));
        const meta = [room.specs.size, room.specs.view].filter(Boolean).join(' · ');
        if (meta) text.append(el('span', 'room-listing-compare-picker-meta', meta));
        option.append(text);
        options.push(option);
        list.append(option);
      });
    });

    let active = -1;
    const setActive = (next: number): void => {
      if (!options.length) return;
      active = (next + options.length) % options.length;
      options.forEach((option, optionIndex) => option.classList.toggle('is-active', optionIndex === active));
      list.setAttribute('aria-activedescendant', options[active]!.id);
      options[active]!.scrollIntoView({ block: 'nearest' });
    };
    const setOpen = (open: boolean): void => {
      picker.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
      if (open) {
        closeOpenPicker?.();
        closeOpenPicker = () => setOpen(false);
        setActive(0);
        list.focus({ preventScroll: true });
      } else if (closeOpenPicker) {
        closeOpenPicker = null;
      }
    };
    const choose = (option?: HTMLElement): void => {
      const roomId = option?.dataset.roomId;
      if (roomId) add(roomId);
    };

    button.addEventListener('click', () => setOpen(!picker.classList.contains('is-open')));
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      setOpen(true);
    });
    list.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') setActive(active + 1);
      else if (event.key === 'ArrowUp') setActive(active - 1);
      else if (event.key === 'Home') setActive(0);
      else if (event.key === 'End') setActive(options.length - 1);
      else if (event.key === 'Enter' || event.key === ' ') choose(options[active]);
      else if (event.key === 'Escape' || event.key === 'Tab') {
        // Escape closes the list only, not the dialog
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
        }
        setOpen(false);
        if (event.key === 'Escape') button.focus();
        return;
      } else return;
      event.preventDefault();
    });
    options.forEach((option, optionIndex) => {
      option.addEventListener('mouseenter', () => setActive(optionIndex));
      option.addEventListener('click', () => choose(option));
    });

    picker.append(button, list);
    cell.append(picker);
    return cell;
  };

  // FLIP: surviving columns start where they were and glide to their new place; a freed
  // "add a room" column slides in from the right; a newly added room uses its own entrance
  const slideColumns = (from: Map<string, number>): void => {
    table.querySelectorAll<HTMLElement>('.room-listing-compare-rooms > [data-col]').forEach((column) => {
      const key = column.dataset.col || '';
      const cells = table.querySelectorAll(`[data-col="${CSS.escape(key)}"]`);
      const previous = from.get(key);
      const timing = { duration: COLUMN_SLIDE_MS, easing: EASE };
      if (previous === undefined) {
        if (!key.startsWith('empty-')) return;
        const offset = column.getBoundingClientRect().width;
        cells.forEach((cell) =>
          cell.animate(
            [
              { transform: `translateX(${offset}px)`, opacity: 0 },
              { transform: 'none', opacity: 1 },
            ],
            timing,
          ),
        );
        return;
      }
      const delta = previous - column.getBoundingClientRect().left;
      if (Math.abs(delta) < 1) return;
      cells.forEach((cell) => cell.animate([{ transform: `translateX(${delta}px)` }, { transform: 'none' }], timing));
    });
  };

  const buildTable = (): void => {
    closeOpenPicker = null;
    const selected = picked.map((id) => byId.get(id)).filter((room): room is Room => !!room);
    const columns = maxRooms();
    const empty = Math.max(0, columns - selected.length);
    // below desktop every spec row is an accordion (Figma 13396:40832 / 13396:41866)
    const accordion = !desktopUp.matches;
    table.style.setProperty('--compare-columns', String(columns));
    table.replaceChildren();

    const row = (className: string): HTMLElement => {
      const element = el('div', `room-listing-compare-row ${className}`);
      element.setAttribute('role', 'row');
      table.append(element);
      return element;
    };
    const cell = (room: Room | null, className = '', role = 'cell'): HTMLElement => {
      const element = el('div', `room-listing-compare-cell ${className}`.trim());
      element.setAttribute('role', role);
      if (room) {
        element.dataset.roomId = room.id;
        if (room.id === justAdded) element.classList.add('is-entering');
      }
      return element;
    };

    const roomsRow = row('room-listing-compare-rooms');
    roomsRow.append(cell(null, 'room-listing-compare-label', 'rowheader'));
    roomsRow.firstElementChild!.textContent = formatSelectionCount(
      labels.overlaySelectionCountText,
      selected.length,
      columns,
    );
    selected.forEach((room) => {
      const column = cell(room, 'room-listing-compare-room', 'columnheader');
      const media = createCarousel(room.images, room.title);
      const removeButton = el('button', 'room-listing-compare-remove');
      removeButton.type = 'button';
      removeButton.dataset.testid = 'room-listing-compare-remove';
      removeButton.setAttribute('aria-label', `${labels.overlayRemoveLabel} ${room.title}`);
      removeButton.innerHTML = ICONS.close;
      removeButton.append(el('span', 'room-listing-compare-remove-label', labels.overlayRemoveLabel));
      removeButton.addEventListener('click', () => {
        if (removing) return;
        removing = true;
        const finish = (): void => {
          removing = false;
          remove(room.id);
        };
        if (prefersReducedMotion()) {
          finish();
          return;
        }
        table
          .querySelectorAll(`[data-room-id="${CSS.escape(room.id)}"]`)
          .forEach((element) => element.classList.add('is-leaving'));
        window.setTimeout(finish, COLUMN_OUT_MS);
      });
      media.append(removeButton);
      column.append(media, el('h3', 'room-listing-compare-room-title', room.title));
      if (room.description) column.append(el('p', 'room-listing-compare-room-description', room.description));
      roomsRow.append(column);
    });
    for (let index = 0; index < empty; index += 1) roomsRow.append(createPicker(index));

    COMPARE_ROW_READERS.forEach((read, rowIndex) => {
      const label = labels.rowHeaders[rowIndex] || DEFAULT_ROW_HEADERS[rowIndex]!;
      const values = selected.map(read);
      const differs = values.length > 1 && new Set(values.map(normalizeCompareValue)).size > 1;
      const dataRow = row(`room-listing-compare-data${differs ? ' is-different' : ''}`);
      const header = cell(null, 'room-listing-compare-label', 'rowheader');
      dataRow.append(header);
      if (accordion) {
        // rows whose values differ start open; the rest start closed
        const expanded = rowToggles.get(rowIndex) ?? differs;
        dataRow.classList.toggle('is-collapsed', !expanded);
        const button = el('button', 'room-listing-compare-label-toggle');
        button.type = 'button';
        button.dataset.testid = 'room-listing-compare-row-toggle';
        button.setAttribute('aria-expanded', String(expanded));
        button.append(el('span', 'room-listing-compare-label-text', label));
        button.insertAdjacentHTML('beforeend', ICONS.chevron);
        button.addEventListener('click', () => {
          const open = dataRow.classList.toggle('is-collapsed') === false;
          button.setAttribute('aria-expanded', String(open));
          rowToggles.set(rowIndex, open);
        });
        header.append(button);
      } else header.textContent = label;
      selected.forEach((room, index) => {
        const value = cell(room);
        value.textContent = values[index] || '—';
        dataRow.append(value);
      });
      for (let index = 0; index < empty; index += 1) dataRow.append(cell(null, 'is-blank'));
    });

    const actionsRow = row('room-listing-compare-actions');
    actionsRow.append(cell(null));
    selected.forEach((room) => {
      const actions = cell(room);
      actions.append(createActions(room, 'room-listing-compare'));
      actionsRow.append(actions);
    });
    for (let index = 0; index < empty; index += 1) actionsRow.append(cell(null));
    barRooms.replaceChildren(
      ...selected.map((room) => {
        const item = el('li', 'room-listing-compare-bar-room');
        if (room.images[0]) {
          const thumb = el('img');
          thumb.src = room.images[0].src;
          thumb.alt = '';
          thumb.width = 48;
          thumb.height = 36;
          item.append(thumb);
        }
        item.append(el('span', 'room-listing-compare-bar-name', room.title));
        return item;
      }),
    );
    justAdded = '';
    const columnKeys = [...selected.map((room) => room.id), ...Array.from({ length: empty }, (_, k) => `empty-${k}`)];
    table.querySelectorAll('.room-listing-compare-row').forEach((tableRow) => {
      [...tableRow.children].slice(1).forEach((element, index) => {
        (element as HTMLElement).dataset.col = columnKeys[index] || '';
      });
    });
    if (slideFrom) slideColumns(slideFrom);
    slideFrom = null;
    // the rebuilt table drops the control that had focus, so keep focus inside the dialog
    if (dialog.open && !dialog.contains(document.activeElement)) close.focus();
  };

  function render(): void {
    const max = maxRooms();
    const full = picked.length >= max;
    const limitText = formatSelectionCount(labels.maxSelectedTooltip, picked.length, max);
    boxes.forEach(({ input, label, roomId, limit }) => {
      const on = picked.includes(roomId);
      input.checked = on;
      input.disabled = full && !on;
      label.classList.toggle('is-full', full && !on);
      // desktop keeps the tooltip; tablet and mobile spell the limit out next to the checkbox
      label.title = full && !on ? limitText : '';
      limit.textContent = full && !on ? limitText : '';
    });

    thumbs.replaceChildren(
      ...Array.from({ length: max }, (_, index) => {
        const item = el('li', 'room-listing-tray-thumb');
        const room = byId.get(picked[index] || '');
        if (room?.images[0]) {
          const thumb = el('img');
          thumb.src = room.images[0].src;
          thumb.alt = '';
          thumb.width = 32;
          thumb.height = 24;
          item.append(thumb);
        } else item.classList.add('is-empty');
        return item;
      }),
    );

    slots.replaceChildren(
      ...picked
        .map((id) => byId.get(id))
        .filter((room): room is Room => !!room)
        .map((room) => {
          const slot = el('li', 'room-listing-tray-slot');
          slot.dataset.roomId = room.id;
          if (room.images[0]) {
            const thumb = el('img');
            thumb.src = room.images[0].src;
            thumb.alt = '';
            thumb.width = 64;
            thumb.height = 48;
            slot.append(thumb);
          }
          slot.append(el('span', 'room-listing-tray-name', room.title));
          const removeButton = iconButton(
            'room-listing-tray-remove',
            ICONS.close,
            `Remove ${room.title}`,
            'room-listing-tray-remove',
          );
          removeButton.addEventListener('click', () => remove(room.id));
          slot.append(removeButton);
          return slot;
        }),
    );

    count.textContent = formatSelectionCount(labels.selectionCountText, picked.length, max);
    open.textContent = `${labels.compareButtonLabel} (${formatNumber(picked.length)})`;
    open.disabled = picked.length < 2;
    hint.hidden = picked.length !== 1;
    // the tray opens as the minimised bar on mobile (Figma 13396:41205) and expanded above it
    if (picked.length && !tray.classList.contains('is-visible')) setMinimised(!tabletUp.matches);
    tray.classList.toggle('is-visible', picked.length > 0);
    tray.inert = picked.length === 0;
    if (dialog.open) buildTable();
  }

  // the compact header takes over once the heading has scrolled out of view
  let barFrame = 0;
  const syncBar = (): void => {
    barFrame = 0;
    const condensed = !tabletUp.matches && dialogTitle.getBoundingClientRect().bottom < 0;
    dialog.classList.toggle('is-condensed', condensed);
    bar.setAttribute('aria-hidden', String(!condensed));
    barClose.tabIndex = condensed ? 0 : -1;
  };
  dialog.addEventListener(
    'scroll',
    () => {
      if (!barFrame) barFrame = requestAnimationFrame(syncBar);
    },
    { passive: true },
  );

  let lastFocus: HTMLElement | null = null;
  const openDialog = (): void => {
    if (picked.length < 2) return;
    rowToggles.clear();
    buildTable();
    lastFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    document.documentElement.classList.add('room-listing-locked');
    dialog.scrollTop = 0;
    requestAnimationFrame(() => dialog.classList.add('is-open'));
    close.focus();
  };
  const closeDialog = (): void => {
    if (!dialog.open) return;
    dialog.classList.remove('is-open', 'is-condensed');
    window.setTimeout(
      () => {
        dialog.close();
        document.documentElement.classList.remove('room-listing-locked');
        if (lastFocus?.isConnected) lastFocus.focus();
      },
      prefersReducedMotion() ? 0 : MODAL_FADE_MS,
    );
  };

  function setMinimised(minimised: boolean): void {
    tray.classList.toggle('is-minimised', minimised);
    toggle.setAttribute('aria-expanded', String(!minimised));
  }
  toggle.addEventListener('click', () => setMinimised(!tray.classList.contains('is-minimised')));
  clear.addEventListener('click', () => {
    picked = [];
    render();
  });
  open.addEventListener('click', openDialog);
  close.addEventListener('click', closeDialog);
  barClose.addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeDialog();
  });
  // other page scripts may swallow Escape before the native cancel fires
  dialog.addEventListener('click', (event) => {
    if (!(event.target as Element).closest('.room-listing-compare-picker')) closeOpenPicker?.();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    closeDialog();
  });

  // narrowing to mobile drops the rooms past its limit for good, so they are no longer
  // compared rather than just hidden; widening never brings them back
  onMediaChange(tabletUp, () => {
    if (picked.length > maxRooms()) picked = picked.slice(0, maxRooms());
    render();
  });
  onMediaChange(desktopUp, () => {
    if (dialog.open) buildTable();
  });

  render();

  return {
    register(input, label, roomId) {
      const limit = el('span', 'room-listing-compare-limit');
      limit.setAttribute('aria-live', 'polite');
      label.append(limit);
      boxes.push({ input, label, roomId, limit });
      input.addEventListener('change', () => {
        if (input.checked) add(roomId);
        else remove(roomId);
      });
      render();
    },
  };
}

/* ---------- cards ---------- */

function createSpec(kind: 'size' | 'guests' | 'view', value: string): HTMLElement | null {
  if (!value) return null;
  const spec = el('p', `room-listing-spec room-listing-spec-${kind}`);
  spec.innerHTML = ICONS[kind];
  spec.append(el('span', '', value));
  return spec;
}

function createCard(room: Room, compare: CompareApi, compareLabel: string, labels: ListingLabels): HTMLElement {
  const card = el('article', 'room-listing-card');
  card.dataset.category = room.categoryId;
  card.setAttribute('aria-label', room.title);

  const media = createCarousel(room.images, room.title);
  const reviewLinks = createReviewLinks(room, {
    floorPlan: labels.floorPlan,
    '360': labels.view360,
  });
  if (reviewLinks) media.append(reviewLinks);
  card.append(media);

  const body = el('div', 'room-listing-card-body');
  const intro = el('div', 'room-listing-card-intro');
  if (room.categoryLabel) intro.append(el('p', 'room-listing-card-eyebrow', room.categoryLabel));
  intro.append(el('h3', 'room-listing-card-title', room.title));
  body.append(intro);
  if (room.description) body.append(el('p', 'room-listing-card-description', room.description));

  const specs = el('div', 'room-listing-specs');
  const specRow = el('div', 'room-listing-spec-row');
  [
    createSpec('size', room.specs.size),
    createSpec('guests', room.specs.guests),
    createSpec('view', room.specs.view),
  ].forEach((spec) => spec && specRow.append(spec));
  specs.append(specRow);
  const label = el('label', 'room-listing-compare-toggle');
  const input = el('input');
  input.type = 'checkbox';
  input.dataset.testid = 'room-listing-compare-checkbox';
  input.setAttribute('aria-label', `${compareLabel} ${room.title}`);
  label.append(input, el('span', '', compareLabel));
  compare.register(input, label, room.id);
  const actions = createActions(room, 'room-listing');
  actions.append(label);
  body.append(specs, actions);

  card.append(body);
  return card;
}

// placeholder card with the same frame, spacing and type metrics as a real card
function createSkeletonCard(): HTMLElement {
  const card = el('div', 'room-listing-card room-listing-skeleton');
  card.setAttribute('aria-hidden', 'true');
  const bone = (modifier: string): HTMLElement => el('span', `room-listing-bone room-listing-bone-${modifier}`);
  const media = el('div', 'room-listing-media');
  const body = el('div', 'room-listing-card-body');
  const intro = el('div', 'room-listing-card-intro');
  intro.append(bone('eyebrow'), bone('title'));
  const description = el('div', 'room-listing-skeleton-lines');
  description.append(bone('line'), bone('line-short'));
  const actions = el('div', 'room-listing-actions');
  actions.append(bone('button'), bone('link'));
  body.append(intro, description, bone('specs'), actions);
  card.append(media, body);
  return card;
}

function reveal(cards: HTMLElement[]): void {
  if (prefersReducedMotion() || isUniversalEditor()) return;
  cards.forEach((card) => card.classList.add('is-entering'));
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      cards.forEach((card, index) =>
        window.setTimeout(() => card.classList.remove('is-entering'), index * REVEAL_STAGGER_MS),
      ),
    ),
  );
}

interface ListingConfig {
  fragmentPath: string;
  enableFilters: boolean;
  rootTag: string;
  pageSize: number;
  moreLabel: string;
  eyebrow: string;
  compareLabels: CompareLabels;
  labels: ListingLabels;
}

async function renderListing(
  block: HTMLElement,
  config: ListingConfig,
  status: HTMLElement,
  filtersContainer: HTMLElement,
  grid: HTMLElement,
  more: HTMLButtonElement,
): Promise<void> {
  // skeletons hold the first page's footprint so the layout does not jump when data lands
  const skeletons = Array.from({ length: config.pageSize }, createSkeletonCard);
  grid.append(...skeletons);
  grid.setAttribute('aria-busy', 'true');
  status.classList.add('is-loading');
  status.textContent = config.labels.loading;
  const finishLoading = (): void => {
    skeletons.forEach((skeleton) => skeleton.remove());
    filtersContainer.querySelector('.room-listing-filters-skeleton')?.remove();
    grid.removeAttribute('aria-busy');
    status.classList.remove('is-loading');
  };

  let rooms: Room[];
  let categories: Category[] = [];
  try {
    rooms = await loadRooms(config.fragmentPath);
    // tag titles name both the filter tabs and each card's room type
    if (rooms.length) categories = await loadCategories(config.rootTag, rooms);
  } catch (error) {
    console.warn('[room-listing] Could not load rooms.', error);
    finishLoading();
    status.textContent = config.labels.unavailable;
    return;
  }
  finishLoading();
  if (!rooms.length) {
    status.textContent = config.labels.noRooms;
    return;
  }

  const categoryLabels = new Map(categories.map((category) => [category.id, category.label]));
  rooms.forEach((room) => {
    room.categoryLabel =
      categoryLabels.get(room.categoryId) || (room.categoryId.split('/').pop() || '').replace(/[-_]/g, ' ');
  });
  const compare = createCompare(block, rooms, config.eyebrow, categoryLabels, config.compareLabels);
  const cards = rooms.map((room) => createCard(room, compare, config.compareLabels.compareLabel, config.labels));
  grid.append(...cards);
  status.textContent = '';

  let selected = '';
  let visibleCount = config.pageSize;
  const matching = (): HTMLElement[] => cards.filter((card) => !selected || card.dataset.category === selected);
  const update = (): HTMLElement[] => {
    const shown = matching().slice(0, visibleCount);
    cards.forEach((card) => {
      card.hidden = !shown.includes(card);
    });
    more.hidden = matching().length <= shown.length;
    status.textContent = shown.length ? '' : config.labels.noRooms;
    return shown;
  };

  more.addEventListener('click', () => {
    const before = cards.filter((card) => !card.hidden);
    visibleCount += config.pageSize;
    const added = update().filter((card) => !before.includes(card));
    reveal(added);
    added[0]?.querySelector<HTMLElement>('a, button, [tabindex="0"]')?.focus({ preventScroll: true });
  });

  if (config.enableFilters && categories.length) {
    const filters = el('div', 'room-listing-filters');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', 'Filter by room type');
    const buttons: HTMLButtonElement[] = [];
    [{ id: '', label: config.labels.allFilter }, ...categories].forEach((category, index) => {
      if (index) {
        const separator = el('span', 'room-listing-filter-separator');
        separator.setAttribute('aria-hidden', 'true');
        filters.append(separator);
      }
      const button = el('button', 'room-listing-filter', category.label);
      button.type = 'button';
      button.dataset.testid = 'room-listing-filter';
      button.setAttribute('aria-pressed', String(!category.id));
      button.addEventListener('click', () => {
        buttons.forEach((entry) => entry.setAttribute('aria-pressed', String(entry === button)));
        selected = category.id;
        visibleCount = config.pageSize;
        reveal(update());
      });
      buttons.push(button);
      filters.append(button);
    });
    filtersContainer.append(filters);
  }

  update();
}

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(':scope > .room-listing-grid')) return;

  // Keep the legacy row count so identity fields are detected for existing and extended models.
  // Rows after the identity fields, in model order: eyebrow, title, enableCategoryFilters,
  // categoryRootTag, fragmentPath, itemsPerPage, loadMoreLabel, compareLabel, allFilterLabel,
  // floorPlanLabel, view360Label, loadingMessage, noRoomsMessage, unavailableMessage, then the Comparison Tray tab
  // (heading, selectionCountText, clearAllLabel, compareButtonLabel, trayHint, maxSelectedTooltip), the Comparison Overlay
  // tab (eyebrow, heading, close, selectionCountText, emptySlot, select, remove, 7 row headers)
  const rows = [...block.children] as HTMLElement[];
  const [
    eyebrowRow,
    titleRow,
    filterRow,
    rootRow,
    fragmentRow,
    pageSizeRow,
    moreLabelRow,
    compareLabelRow,
    allFilterRow,
    floorPlanRow,
    view360Row,
    loadingRow,
    noRoomsRow,
    unavailableRow,
    trayHeadingRow,
    selectionCountRow,
    clearAllRow,
    compareButtonRow,
    trayHintRow,
    maxSelectedTooltipRow,
    overlayEyebrowRow,
    overlayHeadingRow,
    overlayCloseRow,
    overlayCountRow,
    overlayEmptyRow,
    overlaySelectRow,
    overlayRemoveRow,
    ...afterOverlayRows
  ] = applyBlockIdentity(block, rows, {
    contentRows: contentRowCount(rows.length),
    hiddenClass: 'room-listing-config',
  });
  const rowHeaderRows = afterOverlayRows.slice(0, DEFAULT_ROW_HEADERS.length);
  [
    filterRow,
    rootRow,
    fragmentRow,
    pageSizeRow,
    moreLabelRow,
    compareLabelRow,
    allFilterRow,
    floorPlanRow,
    view360Row,
    loadingRow,
    noRoomsRow,
    unavailableRow,
    trayHeadingRow,
    selectionCountRow,
    clearAllRow,
    compareButtonRow,
    trayHintRow,
    maxSelectedTooltipRow,
    overlayEyebrowRow,
    overlayHeadingRow,
    overlayCloseRow,
    overlayCountRow,
    overlayEmptyRow,
    overlaySelectRow,
    overlayRemoveRow,
    ...afterOverlayRows,
  ].forEach((row) => row?.classList.add('room-listing-config'));

  const pageSize = Number.parseInt(textOf(pageSizeRow), 10);
  const config: ListingConfig = {
    enableFilters: textOf(filterRow).toLowerCase() !== 'false',
    rootTag: textOf(rootRow).split(',')[0]?.trim() ?? '',
    pageSize: Number.isFinite(pageSize) && pageSize >= 1 ? pageSize : DEFAULT_PAGE_SIZE,
    moreLabel: textOf(moreLabelRow) || DEFAULT_MORE_LABEL,
    eyebrow: textOf(eyebrowRow),
    fragmentPath: fragmentRow ? rowLinkOrText(fragmentRow) : '',
    compareLabels: {
      compareLabel: textOf(compareLabelRow) || DEFAULT_COMPARE_LABEL,
      trayHeading: textOf(trayHeadingRow) || DEFAULT_TRAY_HEADING,
      selectionCountText: textOf(selectionCountRow) || DEFAULT_SELECTION_COUNT_TEXT,
      clearAllLabel: textOf(clearAllRow) || DEFAULT_CLEAR_ALL_LABEL,
      compareButtonLabel: textOf(compareButtonRow) || DEFAULT_COMPARE_BUTTON_LABEL,
      overlayEyebrow: textOf(overlayEyebrowRow),
      overlayHeading: textOf(overlayHeadingRow) || DEFAULT_OVERLAY_LABELS.heading,
      overlayCloseLabel: textOf(overlayCloseRow) || DEFAULT_OVERLAY_LABELS.close,
      overlaySelectionCountText: textOf(overlayCountRow) || DEFAULT_SELECTION_COUNT_TEXT,
      overlayEmptySlotLabel: textOf(overlayEmptyRow) || DEFAULT_OVERLAY_LABELS.emptySlot,
      overlaySelectLabel: textOf(overlaySelectRow) || DEFAULT_OVERLAY_LABELS.select,
      overlayRemoveLabel: textOf(overlayRemoveRow) || DEFAULT_OVERLAY_LABELS.remove,
      rowHeaders: DEFAULT_ROW_HEADERS.map((fallback, index) => textOf(rowHeaderRows[index]) || fallback),
      trayHint: textOf(trayHintRow) || DEFAULT_LISTING_LABELS.trayHint,
      maxSelectedTooltip: textOf(maxSelectedTooltipRow) || DEFAULT_LISTING_LABELS.maxSelectedTooltip,
    },
    labels: {
      allFilter: textOf(allFilterRow) || DEFAULT_LISTING_LABELS.allFilter,
      floorPlan: textOf(floorPlanRow) || DEFAULT_LISTING_LABELS.floorPlan,
      view360: textOf(view360Row) || DEFAULT_LISTING_LABELS.view360,
      loading: textOf(loadingRow) || DEFAULT_LISTING_LABELS.loading,
      unavailable: textOf(unavailableRow) || DEFAULT_LISTING_LABELS.unavailable,
      noRooms: textOf(noRoomsRow) || DEFAULT_LISTING_LABELS.noRooms,
    },
  };

  block.dataset.testid = 'room-listing';
  const header = buildHeader(eyebrowRow, titleRow);
  const filters = el('div', 'room-listing-filters-container');
  if (config.enableFilters) {
    const placeholder = el('div', 'room-listing-filters-skeleton room-listing-bone');
    placeholder.setAttribute('aria-hidden', 'true');
    filters.append(placeholder);
  }
  const status = el('p', 'room-listing-status');
  status.setAttribute('role', 'status');
  const grid = el('div', 'room-listing-grid');
  const more = el('button', 'room-listing-link room-listing-more', config.moreLabel);
  more.type = 'button';
  more.hidden = true;
  more.dataset.testid = 'room-listing-show-more';

  block.prepend(header);
  block.append(filters, status, grid, more);
  void renderListing(block, config, status, filters, grid, more);
}
