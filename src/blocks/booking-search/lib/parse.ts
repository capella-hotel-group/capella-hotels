import { DEFAULT_LIMITS } from '@/components/booking-controls/types';
import type { Limits, Location } from '@/components/booking-controls/types';
import { BLOCK } from './types';
import type { BookingConfig } from './types';

const ITEM_MODEL = 'booking-search-location';

/** Field rows after the identity rows — must match the order in `_booking-search.json`. Location items follow them. */
const ROW = {
  locationLabel: 0,
  datesLabel: 1,
  guestSingularLabel: 2,
  guestPluralLabel: 3,
  adultsLabel: 4,
  childrenLabel: 5,
  checkRatesLabel: 6,
  bookingUrl: 7,
  checkRatesOpenInNewTab: 8,
  doneLabel: 9,
  maxAdults: 10,
  maxChildren: 11,
  showLocation: 12,
  hotelId: 13,
  locationsPath: 14,
} as const;
/** Trailing optional rows (`showLocation`, `hotelId`, `locationsPath`) are excluded, so pages authored without them keep their identity rows aligned. */
const CONTENT_ROWS = ROW.showLocation;

/** Upper bound on an authored maximum, so a typo cannot build a huge counter. */
const MAX_ALLOWED = 20;

const cellText = (row?: Element): string => row?.textContent?.trim() || '';

/**
 * Leading identity rows: `id`, plus the removed `dataTestId` on pages not republished since. The first
 * boolean row is always `checkRatesOpenInNewTab`, so it pins the offset whichever trailing rows exist.
 */
function identityRowCount(fieldRows: HTMLElement[]): number {
  const anchor = fieldRows.findIndex((row) => /^(true|false)$/i.test(cellText(row)));
  if (anchor >= ROW.checkRatesOpenInNewTab) return anchor - ROW.checkRatesOpenInNewTab;
  return Math.min(Math.max(fieldRows.length - CONTENT_ROWS, 0), 1);
}

const cellsOf = (row: HTMLElement): HTMLElement[] => [...row.querySelectorAll<HTMLElement>(':scope > div')];

/** Every field emits one cell, so only item rows hold several; the editor's model name wins when present. */
function isLocationRow(row: HTMLElement, editing: boolean): boolean {
  return editing ? row.dataset.aueModel === ITEM_MODEL : cellsOf(row).length > 1;
}

function parseLocation(row: HTMLElement): Location | null {
  const [labelCell, codeCell] = cellsOf(row);
  const label = cellText(labelCell);
  const code = cellText(codeCell);
  return label && code ? { label, code } : null;
}

/** Reads the authored rows and hides them, keeping them in the DOM so the editor tree stays intact. */
export function parseConfig(block: HTMLElement): BookingConfig {
  const rows = [...block.querySelectorAll<HTMLElement>(':scope > div')];
  const editing = rows.some((row) => row.dataset.aueModel);
  const locationRows = rows.filter((row) => isLocationRow(row, editing));
  const fieldRows = rows.filter((row) => !locationRows.includes(row));

  const identityCount = identityRowCount(fieldRows);
  const contentRows = fieldRows.slice(identityCount);
  const blockId = identityCount ? cellText(fieldRows[0]).replace(/^#/, '') : '';
  if (blockId) block.id = blockId;
  [...fieldRows, ...locationRows].forEach((row) => row.classList.add(`${BLOCK}-source`));

  const text = (index: number, fallback: string): string => cellText(contentRows[index]) || fallback;

  const maximum = (index: number, min: number, fallback: number): number => {
    const value = Number.parseInt(cellText(contentRows[index]), 10);
    return Number.isFinite(value) ? Math.min(Math.max(value, min), MAX_ALLOWED) : fallback;
  };
  const limits: Limits = {
    adults: {
      min: DEFAULT_LIMITS.adults.min,
      max: maximum(ROW.maxAdults, DEFAULT_LIMITS.adults.min, DEFAULT_LIMITS.adults.max),
    },
    children: {
      min: DEFAULT_LIMITS.children.min,
      max: maximum(ROW.maxChildren, DEFAULT_LIMITS.children.min, DEFAULT_LIMITS.children.max),
    },
  };

  return {
    labels: {
      location: text(ROW.locationLabel, 'LOCATION'),
      dates: text(ROW.datesLabel, 'ARRIVAL/DEPARTURE'),
      guestSingular: text(ROW.guestSingularLabel, 'GUEST'),
      guestPlural: text(ROW.guestPluralLabel, 'GUESTS'),
      adults: text(ROW.adultsLabel, 'Adult'),
      children: text(ROW.childrenLabel, 'Children'),
      checkRates: text(ROW.checkRatesLabel, 'Check rates'),
      done: text(ROW.doneLabel, 'Done'),
    },
    locations: locationRows.map(parseLocation).filter((location): location is Location => !!location),
    limits,
    bookingUrl: cellText(contentRows[ROW.bookingUrl]),
    openInNewTab: cellText(contentRows[ROW.checkRatesOpenInNewTab]).toLowerCase() === 'true',
    // Rows authored before this field existed are empty, so the selector stays visible.
    showLocation: cellText(contentRows[ROW.showLocation]).toLowerCase() !== 'false',
    hotelId: cellText(contentRows[ROW.hotelId]),
    locationsPath:
      contentRows[ROW.locationsPath]?.querySelector('a')?.getAttribute('href')?.trim() ||
      cellText(contentRows[ROW.locationsPath]),
  };
}
