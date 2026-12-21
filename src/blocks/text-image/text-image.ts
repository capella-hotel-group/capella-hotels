import { moveInstrumentation } from '@/app/scripts.js';
import { decorateLinkFields, propertyOf, textOf } from '@/utils/link.js';
import { textFromCell } from '@/utils/richtext.js';

function readFields(block: HTMLElement, rows: HTMLElement[]) {
  const eyebrow = propertyOf(block, 'eyebrow');
  const title = propertyOf(block, 'title');
  const description = propertyOf(block, 'description');
  const label = propertyOf(block, 'cta');
  const url = propertyOf(block, 'cta_link');
  const openInNewTab = propertyOf(block, 'cta_openInNewTab');
  if (eyebrow || title || description || label || url || openInNewTab) {
    return { eyebrow, title, description, label, url, openInNewTab };
  }

  const cells = rows
    .filter((row) => !row.querySelector('picture, [data-aue-prop="classes"]'))
    .map((row) => row.firstElementChild as HTMLElement | null);

  // The final CTA cell groups a label, a URL and an optional boolean. A link
  // inside rich copy alone does not identify a CTA.
  const last = cells.at(-1);
  const parts = [...(last?.children || [])] as HTMLElement[];
  const anchor = last?.querySelector<HTMLAnchorElement>('a[href]');
  const hasFlag = /^(true|false)$/i.test(textOf(parts.at(-1)));
  const isCta =
    cells.length > 3 ||
    (cells.length > 1 &&
      ((hasFlag && parts.length >= 2) ||
        (anchor &&
          parts.length === 2 &&
          parts[1]?.contains(anchor) &&
          textOf(anchor) === anchor.getAttribute('href'))));
  if (isCta) cells.pop();

  // Only the eyebrow is plain text. With fewer than three rows, a leading
  // rich-text paragraph belongs to the required title.
  const hasEyebrow = cells.length >= 3 || (cells.length === 2 && !cells[0]?.firstElementChild);
  const titleIndex = hasEyebrow ? 1 : 0;
  return {
    eyebrow: hasEyebrow ? cells[0] : null,
    title: cells[titleIndex],
    description: cells[titleIndex + 1],
    label: isCta ? parts[0] : null,
    url: isCta ? anchor : null,
    openInNewTab: isCta && hasFlag ? (parts.at(-1) ?? null) : null,
  };
}

function hasEditorData(element: Element): boolean {
  return (
    element.getAttributeNames().some((name) => name.startsWith('data-aue-') || name.startsWith('data-richtext-')) ||
    [...element.children].some(hasEditorData)
  );
}

export default function decorate(block: HTMLElement): void {
  block.dataset.testid = 'text-image';
  const position = textOf(propertyOf(block, 'classes'));
  if (position) block.classList.toggle('image-right', position === 'image-right');

  const rows = [...block.children] as HTMLElement[];
  const { eyebrow, title, description, label, url, openInNewTab } = readFields(block, rows);
  const picture = block.querySelector('picture');
  const copy = document.createElement('div');
  copy.className = 'text-image-copy';
  const header = document.createElement('div');
  if (eyebrow && textOf(eyebrow)) {
    eyebrow.classList.add('text-image-eyebrow');
    header.append(eyebrow);
  }
  if (title && textOf(title)) {
    const heading = document.createElement('h2');
    heading.textContent = textFromCell(title);
    moveInstrumentation(title, heading);
    header.append(heading);
  }
  if (header.childElementCount) copy.append(header);
  if (description && textOf(description)) {
    description.classList.add('text-image-description');
    copy.append(description);
  }

  if (url && label && !label.contains(url) && textOf(label)) {
    const { anchor, content } = decorateLinkFields({
      label,
      url,
      openInNewTab,
    });
    if (anchor) {
      anchor.classList.add('text-image-cta');
      anchor.dataset.testid = 'text-image-cta';
      copy.append(content);
    }
  }

  if (picture) {
    const field = picture.closest('[data-aue-prop="image"]') || picture;
    const image = field instanceof HTMLDivElement ? field : document.createElement('div');
    image.classList.add('text-image-visual');
    picture.classList.add('text-image-media');
    if (field !== image) image.append(field);
    block.append(image);
  }
  block.append(copy);

  // Only unconsumed editor metadata needs its original row.
  rows.forEach((row) => {
    if (row.parentElement !== block || row.classList.contains('text-image-visual')) return;
    if (hasEditorData(row)) row.hidden = true;
    else row.remove();
  });
}
