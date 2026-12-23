import type { StayLabels } from '@/components/booking-controls/stay-fields';

// eyebrow, heading and description are never conditional, so they close a block without a variation marker
const TEXT_ROW_COUNT = 3;
const IDENTITY_ROW_COUNT = 2;
const MEDIA_TYPES = ['image', 'video'];
const BOOLEAN_TEXTS = ['true', 'false', 'yes', 'no'];

// The prefix keeps the stored values apart from real eyebrow texts such as "Accommodation".
const MARKER = /^bar-[a-z]+$/;
const ACCOMMODATION = 'bar-accommodation';
const KNOWN_MARKERS = ['bar-none', ACCOMMODATION];
const ABSOLUTE_URL = /^https?:\/\//i;
const NEW_FIELD_COUNT = 8;

type LabelKey = keyof AccommodationConfig['labels'];

// Authoring order of the Accommodation label fields; the URL field follows them.
const DEFAULT_LABELS: [LabelKey, string][] = [
  ['dates', 'ARRIVAL/DEPARTURE'],
  ['guestPlural', 'GUESTS'],
  ['guestSingular', 'GUEST'],
  ['adults', 'Adult'],
  ['children', 'Children'],
  ['done', 'Done'],
  ['cta', 'CHECK AVAILABILITY'],
];

export interface AccommodationConfig {
  labels: StayLabels & { cta: string };
  /** '' unless the authored value is an absolute http(s) address. */
  ctaUrl: string;
}

export interface RowLayout {
  identityCount: number;
  isVideo: boolean;
  assetRow?: HTMLElement;
  videoAltRow?: HTMLElement;
  mobileRow?: HTMLElement;
  overlayRow?: HTMLElement;
  textRows: HTMLElement[];
}

export interface HeroRows extends RowLayout {
  accommodation: AccommodationConfig | null;
  /** Accommodation config rows; the Universal Editor needs them to stay in the block. */
  sourceRows: HTMLElement[];
}

const textOf = (el?: Element | null): string => el?.textContent?.trim() ?? '';
const hasMedia = (row: Element): boolean => row.querySelector('picture, img, a[href]') !== null;
const isEmpty = (row: Element): boolean => !hasMedia(row) && textOf(row) === '';

// xwalk can drop the rows of conditionally hidden fields, so rows are matched by content, not position.
function locateMedia(head: HTMLElement[]): Omit<RowLayout, 'textRows'> {
  const assetIndex = head.findIndex(hasMedia);
  const typeIndex = head.findIndex((row) => MEDIA_TYPES.includes(textOf(row).toLowerCase()));

  let mediaIndex = Math.max(head.length - 2, 0);
  if (assetIndex >= 0) mediaIndex = Math.max(assetIndex - 1, 0);
  else if (typeIndex >= 0) mediaIndex = typeIndex;

  const typeRow = head[mediaIndex];
  const afterAsset = assetIndex >= 0 ? assetIndex + 1 : mediaIndex + 1;
  const tail = head.slice(afterAsset);
  const overlayRow = [...tail]
    .reverse()
    .find((row) => !hasMedia(row) && BOOLEAN_TEXTS.includes(textOf(row).toLowerCase()));
  return {
    identityCount: Math.min(mediaIndex, IDENTITY_ROW_COUNT),
    isVideo: typeRow !== undefined && !hasMedia(typeRow) && textOf(typeRow).toLowerCase() === 'video',
    assetRow: assetIndex >= 0 ? head[assetIndex] : undefined,
    videoAltRow: tail.find((row) => row !== overlayRow && !hasMedia(row) && textOf(row) !== ''),
    mobileRow: assetIndex >= 0 ? head.slice(assetIndex + 1).find(hasMedia) : undefined,
    overlayRow,
  };
}

// Content saved before the variation fields existed can arrive with all of them as empty rows after the text.
// Only the complete set is dropped, so a hero that merely has no text parses as before.
function dropNewEmptyRows(rows: HTMLElement[]): HTMLElement[] {
  const added = rows.slice(-NEW_FIELD_COUNT);
  return added.length === NEW_FIELD_COUNT && added.every(isEmpty) ? rows.slice(0, -NEW_FIELD_COUNT) : rows;
}

function urlOf(row?: HTMLElement): string {
  const value = row?.querySelector('a[href]')?.getAttribute('href')?.trim() ?? textOf(row);
  return ABSOLUTE_URL.test(value) ? value : '';
}

function parseAccommodation(rows: HTMLElement[]): Pick<HeroRows, 'accommodation' | 'sourceRows'> {
  const labelCount = DEFAULT_LABELS.length;
  let urlIndex = rows.reduce(
    (last, row, i) => (row.querySelector('a[href]') || ABSOLUTE_URL.test(textOf(row)) ? i : last),
    -1,
  );
  if (urlIndex < labelCount) urlIndex = rows.length - 1;

  const hasAll = rows.length >= NEW_FIELD_COUNT;
  const sourceRows = hasAll ? rows.slice(urlIndex - labelCount, urlIndex + 1) : rows;
  const labels = Object.fromEntries(
    DEFAULT_LABELS.map(([key, fallback], i) => [key, (hasAll && textOf(sourceRows[i])) || fallback]),
  ) as unknown as AccommodationConfig['labels'];

  return { accommodation: { labels, ctaUrl: hasAll ? urlOf(rows[urlIndex]) : '' }, sourceRows };
}

// The marker follows the media fields. Searching only past them keeps a Block ID such as "bar-lounge" out.
function findMarker(rows: HTMLElement[]): number {
  let assetIndex = rows.findIndex(hasMedia);
  // Without an asset the first link can be the Accommodation CTA URL, which sits after the marker.
  if (rows.slice(1, Math.max(assetIndex, 0)).some((row) => MARKER.test(textOf(row)))) assetIndex = -1;
  const typeIndex = rows.findIndex((row) => MEDIA_TYPES.includes(textOf(row).toLowerCase()));

  let anchor = 0;
  if (assetIndex >= 0) anchor = assetIndex;
  else if (typeIndex >= 0) anchor = typeIndex;
  const find = (matches: (text: string) => boolean): number =>
    rows.findIndex((row, i) => i > anchor && matches(textOf(row)));
  // A known value wins, so that an alt text such as "bar-lounge" ahead of the marker is left alone.
  const known = find((text) => KNOWN_MARKERS.includes(text));
  return known >= 0 ? known : find((text) => MARKER.test(text));
}

export function parseHeroRows(rows: HTMLElement[]): HeroRows {
  const markerIndex = findMarker(rows);

  if (markerIndex < 0) {
    const content = dropNewEmptyRows(rows);
    const head = content.slice(0, Math.max(content.length - TEXT_ROW_COUNT, 0));
    return { ...locateMedia(head), textRows: content.slice(head.length), accommodation: null, sourceRows: [] };
  }

  const media = locateMedia(rows.slice(0, markerIndex));
  const textStart = markerIndex + 1;
  if (textOf(rows[markerIndex]) !== ACCOMMODATION) {
    const textRows = rows.slice(textStart, textStart + TEXT_ROW_COUNT);
    return { ...media, textRows, accommodation: null, sourceRows: [] };
  }

  const textRows = rows.slice(textStart, textStart + 2);
  return { ...media, textRows, ...parseAccommodation(rows.slice(textStart + 2)) };
}
