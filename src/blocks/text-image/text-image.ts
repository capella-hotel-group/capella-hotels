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

// Measure the rendered lines at entry, including soft wraps. Restore the plain
// heading afterwards so resizing and inline editing keep native text flow.
function maskHeading(heading: HTMLElement): void {
  const node = heading.firstChild;
  if (!(node instanceof Text)) return;

  const range = document.createRange();
  const starts = [0];
  let previousTop: number | undefined;
  for (const word of node.data.matchAll(/\S+/g)) {
    range.setStart(node, word.index);
    range.setEnd(node, word.index + 1);
    const { top } = range.getBoundingClientRect();
    if (previousTop !== undefined && top !== previousTop) starts.push(word.index);
    previousTop = top;
  }

  const masks = starts.map((start, index) => {
    const mask = document.createElement('span');
    mask.className = 'text-image-line';
    const line = document.createElement('span');
    line.textContent = node.data.slice(start, starts[index + 1]);
    line.style.setProperty('--text-image-delay', `${index * 100}ms`);
    mask.append(line);
    return mask;
  });
  heading.replaceChildren(...masks);
  window.setTimeout(
    () => {
      if (heading.firstChild === masks[0] && heading.textContent === node.data) heading.replaceChildren(node);
    },
    1200 + starts.length * 100,
  );
}

function revealOnScroll(block: HTMLElement): void {
  if (!window.IntersectionObserver || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

  const threshold = 0.2;
  const observer = new IntersectionObserver(
    async (entries) => {
      const entering = entries
        .filter((entry) => entry.isIntersecting && entry.intersectionRatio >= threshold)
        .map((entry) => entry.target as HTMLElement);
      if (!entering.length) return;
      entering.forEach((target) => observer.unobserve(target));

      // Keep simultaneous entries in sync without holding later copy behind an offscreen image.
      const image = entering.find((target) => target.classList.contains('text-image-visual'))?.querySelector('img');
      if (image?.decode) {
        await Promise.race([image.decode().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 600))]);
      }

      const heading = entering.find((target) => target.matches('h2'));
      if (heading) {
        maskHeading(heading);
        // Commit the initial positions of the newly inserted lines before transitioning.
        void heading.offsetHeight;
      }
      entering.forEach((target) => target.classList.add('is-in'));
    },
    { threshold },
  );
  block.classList.add('is-animated');
  block
    .querySelectorAll(
      '.text-image-visual, .text-image-eyebrow, .text-image-copy h2, .text-image-description, .text-image-cta',
    )
    .forEach((target) => observer.observe(target));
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
    // The CMS has one title for both breakpoints. Keep short authored lines intact.
    const lines = heading.textContent.split('\n');
    if (lines.length === 2 && lines.every((line) => line.split(/\s+/).length >= 3)) {
      heading.classList.add('text-image-balance');
    }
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
  revealOnScroll(block);
}
