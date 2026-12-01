import { moveInstrumentation } from '@/app/scripts.js';
import { applyBlockIdentity } from '@/utils/block-identity.js';

const BLOCK = 'hero-banner-overview';
// eyebrow, heading and description are never conditional, so they always close the block
const TEXT_ROW_COUNT = 3;
const IDENTITY_ROW_COUNT = 2;
const MEDIA_TYPES = ['image', 'video'];

interface RowLayout {
  identityCount: number;
  assetRow?: HTMLElement;
  textRows: HTMLElement[];
}

const textOf = (el?: Element | null): string => el?.textContent?.trim() ?? '';
const hasMedia = (row: Element): boolean => row.querySelector('picture, img, a[href]') !== null;

// xwalk can drop the rows of conditionally hidden fields, so rows are matched by content, not position.
function locateRows(rows: HTMLElement[]): RowLayout {
  const head = rows.slice(0, Math.max(rows.length - TEXT_ROW_COUNT, 0));
  const assetIndex = head.findIndex(hasMedia);
  const typeIndex = head.findIndex((row) => MEDIA_TYPES.includes(textOf(row).toLowerCase()));

  let mediaIndex = Math.max(head.length - 2, 0);
  if (assetIndex >= 0) mediaIndex = Math.max(assetIndex - 1, 0);
  else if (typeIndex >= 0) mediaIndex = typeIndex;

  return {
    identityCount: Math.min(mediaIndex, IDENTITY_ROW_COUNT),
    assetRow: assetIndex >= 0 ? head[assetIndex] : undefined,
    textRows: rows.slice(head.length),
  };
}

// Alt text collapses into the asset cell as a sibling of the picture when the img carries none.
function applyAlt(cell: Element | null | undefined, picture: Element): void {
  const img = picture.querySelector('img');
  if (!img || img.getAttribute('alt')) return;
  const alt = textOf([...(cell?.children ?? [])].find((el) => !el.querySelector('picture, img, a')));
  if (alt) img.setAttribute('alt', alt);
}

function buildText(tag: 'p' | 'h1', part: string, cell: Element | null | undefined): HTMLElement | null {
  const text = cell?.textContent?.trim();
  if (!cell || !text) return null;
  const el = document.createElement(tag);
  el.className = `${BLOCK}-${part}`;
  el.textContent = text;
  moveInstrumentation(cell.querySelector('[data-aue-prop]') ?? cell, el);
  return el;
}

export default function decorate(block: HTMLElement): void {
  const rows = [...block.children] as HTMLElement[];
  const { identityCount, assetRow, textRows } = locateRows(rows);
  applyBlockIdentity(block, rows, { contentRows: rows.length - identityCount });
  const [eyebrowRow, headingRow, descriptionRow] = textRows;

  const media = document.createElement('div');
  media.className = `${BLOCK}-media`;
  const picture = assetRow?.querySelector('picture');
  if (picture) {
    applyAlt(assetRow?.firstElementChild, picture);
    media.append(picture);
  }

  const content = document.createElement('div');
  content.className = `${BLOCK}-content`;
  content.append(
    ...[
      buildText('p', 'eyebrow', eyebrowRow?.firstElementChild),
      buildText('h1', 'heading', headingRow?.firstElementChild),
      buildText('p', 'description', descriptionRow?.firstElementChild),
    ].filter((el): el is HTMLElement => el !== null),
  );

  block.setAttribute('data-testid', BLOCK);
  block.replaceChildren(media, content);
}
