import { applyBlockIdentity } from '@/utils/block-identity.js';

const SCALAR_FIELDS = ['eyebrow', 'reviewLinkType', 'reviewLink', 'title', 'description', 'highlights'];
const CTA_PREFIXES = ['booking', 'detail'];
const CONTENT_ROWS = SCALAR_FIELDS.length + CTA_PREFIXES.length * 3;

function createField(className: string, value: string): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = value;
  return el;
}

/** Reads the plain value of a cell; references resolve to their image src or link href. */
function readCell(cell?: Element): string {
  if (!cell) return '';
  const img = cell.querySelector('img');
  if (img) return img.getAttribute('src') ?? '';
  const anchor = cell.querySelector('a');
  if (anchor) return anchor.getAttribute('href') ?? anchor.textContent?.trim() ?? '';
  return cell.textContent?.trim() ?? '';
}

function createItem(itemClass: string, fields: [string, string][]): HTMLElement {
  const item = document.createElement('div');
  item.className = itemClass;
  fields.forEach(([name, value]) => item.append(createField(name, value)));
  return item;
}

function getGroup(container: HTMLElement, name: string): HTMLElement {
  let group = container.querySelector<HTMLElement>(`:scope > .${name}`);
  if (!group) {
    group = document.createElement('div');
    group.className = name;
    container.append(group);
  }
  return group;
}

// Details and images both author two cells; only the image row's first cell holds a picture.
function isDetailRow(cell?: Element): boolean {
  return !cell?.querySelector('picture, img, a');
}

export default function decorate(block: HTMLElement): void {
  const rows = [...block.children] as HTMLElement[];
  const firstItem = rows.findIndex((row) => row.children.length > 1);
  const splitAt = firstItem === -1 ? rows.length : firstItem;
  const itemRows = rows.slice(splitAt);

  const contentRows = applyBlockIdentity(block, rows.slice(0, splitAt), {
    contentRows: CONTENT_ROWS,
    hiddenClass: 'content-listing-hidden',
  });

  const output = document.createElement('div');
  output.className = 'content-listing-data';
  output.hidden = true;

  SCALAR_FIELDS.forEach((name, index) => {
    output.append(createField(name, readCell(contentRows[index]?.children[0])));
  });

  CTA_PREFIXES.forEach((prefix, index) => {
    const offset = SCALAR_FIELDS.length + index * 3;
    const cell = (i: number) => readCell(contentRows[offset + i]?.children[0]);
    output.append(
      createItem(`${prefix}-cta`, [
        ['label', cell(0)],
        ['link', cell(1)],
        ['openInNewTab', String(cell(2).toLowerCase() === 'true')],
      ]),
    );
  });

  itemRows.forEach((row) => {
    const cells = [...row.children];
    if (isDetailRow(cells[0])) {
      getGroup(output, 'details').append(
        createItem('detail-item', [
          ['type', readCell(cells[0])],
          ['value', readCell(cells[1])],
        ]),
      );
    } else {
      getGroup(output, 'images').append(
        createItem('image-item', [
          ['image', readCell(cells[0])],
          ['imageAlt', readCell(cells[1])],
        ]),
      );
    }
  });

  block.append(output);
}
