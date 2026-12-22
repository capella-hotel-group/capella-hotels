import { resolveDAMUrl } from '@/utils/env';
import { toSiteMode } from './mode';
import type { HeroVideoConfig, HeroVideoItem } from './types';

/**
 * Block-level fields render as single-cell rows in model order: 0=prefix, 1=suffix, 2=transition,
 * 3=destinationLabel, 4=destinationUrl, 5=experienceLabel, 6=experienceUrl, 7=showOverlay, 8=activeMode.
 * Content saved with the removed seoHeading field may hold its text at 8; it is not a valid mode, so it reads as auto.
 * Content saved before showOverlay existed shifts activeMode up to 7.
 */
export function parseConfig(configRows: HTMLElement[]): HeroVideoConfig {
  const cell = (i: number): Element | null => configRows[i]?.children[0] ?? null;
  const cellText = (i: number): string => cell(i)?.textContent?.trim() ?? '';
  const cellAnchor = (i: number): HTMLAnchorElement | null => cell(i)?.querySelector<HTMLAnchorElement>('a') ?? null;

  const rawTransition = cellText(2).toLowerCase();
  const transition: HeroVideoConfig['transition'] =
    rawTransition === 'slide' || rawTransition === 'cut' ? rawTransition : 'crossfade';

  const showOverlayText = cellText(7).toLowerCase();
  const showOverlay = !(showOverlayText === 'false' || showOverlayText === '0' || showOverlayText === 'off');

  return {
    prefix: cellText(0) || 'See',
    suffix: cellText(1) || 'with new eyes',
    transition,
    destinationLabel: cellText(3) || 'Destinations',
    destinationHref: cellAnchor(4)?.getAttribute('href') || '/en/',
    experienceLabel: cellText(5) || 'Experiences',
    experienceHref: cellAnchor(6)?.getAttribute('href') || '/en/experience/',
    showOverlay,
    activeMode: toSiteMode(cellText(8)) ?? toSiteMode(cellText(7)),
  };
}

function hasField(cell: HTMLElement, name: string): boolean {
  const selector = `[data-aue-prop="${name}"]`;
  return cell.matches(selector) || Boolean(cell.querySelector(selector));
}

function isBooleanText(value: string): boolean {
  return /^(true|false|yes|no)$/i.test(value);
}

function isEnabled(value: string): boolean {
  return /^(true|yes)$/i.test(value);
}

/** True for a CSS object-position value such as "center", "left top" or "center 30%". */
function isFocalValue(value: string): boolean {
  const tokens = value.split(/\s+/).filter(Boolean);
  return (
    tokens.length > 0 &&
    tokens.length <= 4 &&
    tokens.every((token) => /^(left|right|top|bottom|center|-?\d+(\.\d+)?(%|px|r?em|vw|vh)?)$/i.test(token))
  );
}

interface TrailingSlots {
  focalDesktop?: HTMLElement;
  focalMobile?: HTMLElement;
  videoAlt?: HTMLElement;
}

/**
 * Reads the cells that follow the poster in model order (link, [openInNewTab], focalDesktop,
 * focalMobile, videoAlt). Empty focal cells are kept in delivery HTML, so slots keep an empty
 * landscape value from shifting the portrait one. Returns null when the cells don't line up.
 */
function readTrailingSlots(
  cells: HTMLElement[],
  posterCell: HTMLElement | undefined,
  videoCell: HTMLElement | undefined,
  linkCell: HTMLElement | undefined,
  openInNewTabCell: HTMLElement | undefined,
): TrailingSlots | null {
  const text = (cell?: HTMLElement): string => cell?.textContent?.trim() ?? '';
  let posterIndex = posterCell ? cells.indexOf(posterCell) : -1;
  if (posterIndex < 0 && videoCell) {
    const afterVideo = cells.indexOf(videoCell) + 1;
    if (cells[afterVideo] && !text(cells[afterVideo])) posterIndex = afterVideo;
  }
  if (posterIndex < 0) return null;

  const linkSlot = cells[posterIndex + 1];
  if (!linkSlot || (linkSlot !== linkCell && text(linkSlot))) return null;

  let index = posterIndex + 2;
  if (cells[index] && cells[index] === openInNewTabCell) index += 1;
  const [focalDesktop, focalMobile, videoAlt] = cells.slice(index, index + 3);
  const fitsFocal = (cell?: HTMLElement): boolean => !cell || !text(cell) || isFocalValue(text(cell));
  if (!fitsFocal(focalDesktop) || !fitsFocal(focalMobile)) return null;

  return { focalDesktop, focalMobile, videoAlt };
}

function getPosterUrl(img?: HTMLImageElement | null): string {
  if (!img) return '';
  if (img.currentSrc) return img.currentSrc;

  // currentSrc can still be empty while the first poster is downloading. EDS supplies
  // one WebP URL per media query. Reuse it for the CSS background and native video poster.
  const sources = img.closest('picture')?.querySelectorAll<HTMLSourceElement>('source[type="image/webp"]');
  for (const source of sources ?? []) {
    if (source.media && !window.matchMedia(source.media).matches) continue;
    const url = source.srcset.trim();
    if (/^[^,\s]+$/.test(url)) return new URL(url, img.baseURI).href;
  }
  return img.src;
}

export function parseItems(itemRows: HTMLElement[]): HeroVideoItem[] {
  const cellText = (cell?: Element | null): string => cell?.textContent?.trim() ?? '';
  const cellHref = (cell?: Element | null): string =>
    cell?.querySelector<HTMLAnchorElement>('a')?.getAttribute('href')?.trim() ?? '';
  const cellUrl = (cell?: Element | null): string => {
    const href = cellHref(cell);
    if (href) return href;
    const text = cellText(cell);
    return /^https?:\/\//i.test(text) || text.startsWith('/') ? text : '';
  };
  const looksLikeVideoReference = (value: string): boolean =>
    /\.(mp4|m4v|mov|ogv|ogg|webm|m3u8)(?:[?#].*)?$/i.test(value);

  // Keep every authored item, including empty rows added in Universal Editor.
  return itemRows.map((row): HeroVideoItem => {
    const cells = [...row.children] as HTMLElement[];
    const label = cellText(cells[0]) || 'New destination';
    const otherCells = cells.slice(1);
    const posterCell = otherCells.find((cell) => cell.querySelector('picture'));
    const linkedCells = otherCells.filter((cell) => cell !== posterCell && cellUrl(cell));
    const videoCell = linkedCells.find((cell) => looksLikeVideoReference(cellUrl(cell)));
    const linkCell = linkedCells.find((cell) => cell !== videoCell);
    const openInNewTabCell =
      otherCells.find((cell) => hasField(cell, 'openInNewTab')) ??
      otherCells.find((cell) => isBooleanText(cellText(cell)));

    const rawVideo = videoCell ? cellUrl(videoCell) : '';
    const videoUrl = rawVideo ? resolveDAMUrl(rawVideo) : '';
    const posterImg = posterCell?.querySelector<HTMLImageElement>('picture img');
    const posterUrl = getPosterUrl(posterImg);
    const posterAlt = posterImg?.getAttribute('alt')?.trim() ?? '';
    const linkHref = linkCell ? cellHref(linkCell) : '';
    const link = linkHref || null;
    const openInNewTab = isEnabled(cellText(openInNewTabCell));

    const videoAltField = otherCells.find((cell) => hasField(cell, 'videoAlt'));
    const slots = readTrailingSlots(cells, posterCell, videoCell, linkCell, openInNewTabCell);
    const textCells = otherCells.filter(
      (cell) =>
        cell !== posterCell &&
        cell !== videoCell &&
        cell !== linkCell &&
        cell !== openInNewTabCell &&
        cell !== videoAltField &&
        cellText(cell),
    );
    const focalCells = textCells.filter((cell) => isFocalValue(cellText(cell)));
    const focalDesktopCell =
      otherCells.find((cell) => hasField(cell, 'focalDesktop')) ?? (slots ? slots.focalDesktop : focalCells[0]);
    const focalMobileCell =
      otherCells.find((cell) => hasField(cell, 'focalMobile')) ?? (slots ? slots.focalMobile : focalCells[1]);
    const focalDesktop = cellText(focalDesktopCell) || 'center';
    const focalMobile = cellText(focalMobileCell) || 'center';
    const videoAltCell =
      videoAltField ?? (slots ? slots.videoAlt : textCells.find((cell) => !focalCells.includes(cell)));
    // Published AEM markup folds videoAlt into the video link, using the URL when unauthored.
    const videoLabel = cellText(videoCell?.querySelector('a'));
    const videoAlt = cellText(videoAltCell) || (videoLabel === rawVideo || videoLabel === videoUrl ? '' : videoLabel);

    return {
      label,
      videoUrl,
      posterUrl,
      posterAlt,
      videoAlt,
      link,
      openInNewTab,
      focalDesktop,
      focalMobile,
      sourceRow: row,
    };
  });
}
