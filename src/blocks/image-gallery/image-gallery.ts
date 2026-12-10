import { applyBlockIdentity } from '@/utils/block-identity.js';
import { isUniversalEditor, resolveDAMUrl } from '@/utils/env.js';
import { textOf } from '@/utils/link.js';

const BLOCK = 'image-gallery';
const ITEM_MODEL = 'gallery-item';
const MEDIA_TYPES = ['image', 'video'];
const ARROW =
  '<svg viewBox="0 0 11 20" width="11" height="20" aria-hidden="true" focusable="false"><path d="M10 1 1 10l9 9" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
const CLOSE =
  '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path d="m2 2 16 16M18 2 2 18" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
const PLAY =
  '<svg viewBox="0 0 17 20" width="17" height="20" aria-hidden="true" focusable="false"><path d="M1 1.5v17L15.5 10z" fill="none" stroke="currentColor" stroke-width="1.17" stroke-linejoin="round"/></svg>';

interface GalleryItem {
  row: HTMLElement;
  kind: 'image' | 'video';
  caption: string;
  videoSrc: string;
  label: string;
}

function hide(element: Element): void {
  element.classList.add(`${BLOCK}-hidden`);
}

function isItemRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === ITEM_MODEL;
  return !!row.querySelector('picture, img, a[href]');
}

function createButton(label: string, testId: string, className: string, html: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.dataset.testid = testId;
  button.innerHTML = html;
  return button;
}

function createVideo(src: string, label: string, preview: boolean): HTMLVideoElement {
  const video = document.createElement('video');
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  if (label) video.setAttribute('aria-label', label);
  if (preview) {
    video.muted = true;
    video.preload = 'metadata';
    video.tabIndex = -1;
    // the fragment makes the browser paint the first frame as the card poster
    video.src = `${src}#t=0.1`;
  } else {
    video.controls = true;
    video.autoplay = true;
    video.src = src;
  }
  return video;
}

/**
 * Cells are identified by content, not position: the media-type cell and the
 * reference cell may be dropped from published HTML.
 */
function parseItem(row: HTMLElement): GalleryItem {
  const cells = [...row.children] as HTMLElement[];
  const mediaCell = cells.find((cell) => cell.querySelector('picture, img, a[href]'));
  const textCells = cells.filter((cell) => cell !== mediaCell);
  const captionCell = textCells[textCells.length - 1];
  const typeCell = textCells.find((cell) => cell !== captionCell && MEDIA_TYPES.includes(textOf(cell).toLowerCase()));

  textCells.forEach((cell) => {
    if (cell === captionCell) cell.classList.add(`${BLOCK}-caption`);
    else hide(cell);
  });
  if (!captionCell || !textOf(captionCell)) captionCell?.classList.add(`${BLOCK}-caption-empty`);

  const anchor = mediaCell?.querySelector<HTMLAnchorElement>('a[href]');
  const hasPicture = !!mediaCell?.querySelector('picture, img');
  const authoredType = textOf(typeCell).toLowerCase();
  const isVideo = !!anchor && !hasPicture && authoredType !== 'image';

  mediaCell?.classList.add(`${BLOCK}-media`);
  const caption = textOf(captionCell);
  const label = textOf(anchor) || mediaCell?.querySelector('img')?.getAttribute('alt') || caption;

  const item: GalleryItem = {
    row,
    kind: isVideo ? 'video' : 'image',
    caption,
    videoSrc: '',
    label,
  };

  if (mediaCell && isVideo && anchor) {
    item.videoSrc = resolveDAMUrl(anchor.getAttribute('href') ?? '');
    const video = createVideo(item.videoSrc, label, true);
    const play = document.createElement('span');
    play.className = `${BLOCK}-play`;
    play.setAttribute('aria-hidden', 'true');
    play.innerHTML = PLAY;
    mediaCell.replaceChildren(video, play);
    mediaCell.classList.add(`${BLOCK}-media-video`);
  }

  const img = mediaCell?.querySelector('img');
  if (img) {
    img.decoding = 'async';
    img.draggable = false;
  }
  return item;
}

function stripInstrumentation(root: Element): void {
  [root, ...root.querySelectorAll('*')].forEach((el) => {
    [...el.attributes].forEach(({ name }) => {
      if (name.startsWith('data-aue-') || name.startsWith('data-richtext-')) el.removeAttribute(name);
    });
  });
}

function createLightbox(items: GalleryItem[], onClose: (index: number) => void) {
  const dialog = document.createElement('dialog');
  dialog.className = `${BLOCK}-lightbox`;
  dialog.setAttribute('aria-label', 'Enlarged gallery');
  dialog.dataset.testid = `${BLOCK}-lightbox`;

  const counter = document.createElement('p');
  counter.className = `${BLOCK}-counter`;
  counter.dataset.testid = `${BLOCK}-counter`;
  counter.setAttribute('aria-live', 'polite');

  const close = createButton('Close', `${BLOCK}-close`, `${BLOCK}-close`, CLOSE);
  const prev = createButton('Previous image', `${BLOCK}-lightbox-previous`, `${BLOCK}-lightbox-arrow`, ARROW);
  const next = createButton('Next image', `${BLOCK}-lightbox-next`, `${BLOCK}-lightbox-arrow`, ARROW);
  prev.classList.add(`${BLOCK}-lightbox-prev`);
  next.classList.add(`${BLOCK}-lightbox-next`);

  const figure = document.createElement('figure');
  figure.className = `${BLOCK}-figure`;
  const stage = document.createElement('div');
  stage.className = `${BLOCK}-figure-media`;
  const captionEl = document.createElement('figcaption');
  captionEl.className = `${BLOCK}-figure-caption`;
  figure.append(stage, captionEl);

  dialog.append(counter, close, prev, figure, next);

  let current = 0;

  function show(index: number): void {
    current = (index + items.length) % items.length;
    const item = items[current]!;
    stage.querySelector('video')?.pause();
    if (item.kind === 'video') {
      stage.replaceChildren(createVideo(item.videoSrc, item.label, false));
    } else {
      const picture = item.row.querySelector(`.${BLOCK}-media picture, .${BLOCK}-media img`);
      const clone = picture?.cloneNode(true) as HTMLElement | undefined;
      if (clone) {
        stripInstrumentation(clone);
        clone.querySelectorAll('img').forEach((img) => {
          img.loading = 'eager';
        });
        if (clone instanceof HTMLImageElement) clone.loading = 'eager';
        stage.replaceChildren(clone);
      } else stage.replaceChildren();
    }
    captionEl.textContent = item.caption;
    counter.textContent = `${current + 1} / ${items.length}`;
    const single = items.length < 2;
    prev.hidden = single;
    next.hidden = single;
  }

  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  close.addEventListener('click', () => dialog.close());
  // a click on the dark backdrop closes the overlay
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      dialog.close();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const rtl = getComputedStyle(dialog).direction === 'rtl';
    show(current + ((event.key === 'ArrowRight') !== rtl ? 1 : -1));
  });
  dialog.addEventListener('close', () => {
    stage.querySelector('video')?.pause();
    stage.replaceChildren();
    document.documentElement.classList.remove(`${BLOCK}-lock`);
    onClose(current);
  });

  return {
    element: dialog,
    open(index: number): void {
      show(index);
      document.documentElement.classList.add(`${BLOCK}-lock`);
      dialog.showModal();
    },
  };
}

function initGallery(block: HTMLElement, stage: HTMLElement, items: GalleryItem[]): HTMLElement | null {
  const count = items.length;
  let current = 0;
  const editing = isUniversalEditor();

  // built on first open so no empty dialog markup sits in the page
  let lightbox: ReturnType<typeof createLightbox> | null = null;
  const openLightbox = (index: number): void => {
    if (!lightbox) {
      lightbox = createLightbox(items, (closedIndex) => {
        select(closedIndex);
        items[closedIndex]?.row.focus();
      });
      block.append(lightbox.element);
    }
    lightbox.open(index);
  };

  function relativePosition(index: number): number {
    let pos = (((index - current) % count) + count) % count;
    if (pos > count / 2) pos -= count;
    return pos;
  }

  function select(next: number): void {
    current = (next + count) % count;
    items.forEach(({ row, caption }, index) => {
      const pos = relativePosition(index);
      const active = pos === 0;
      const near = Math.abs(pos) <= 1;
      row.style.setProperty('--pos', String(Math.max(-2, Math.min(2, pos))));
      row.classList.toggle('is-active', active);
      row.classList.toggle('is-side', !active && near);
      row.setAttribute('aria-current', String(active));
      row.setAttribute('aria-label', active ? `Open enlarged view: ${caption}` : `Show: ${caption}`);
      row.toggleAttribute('inert', !near && !editing);
      row.tabIndex = near ? 0 : -1;
    });
  }

  items.forEach((item, index) => {
    const { row } = item;
    row.setAttribute('role', 'button');
    row.addEventListener('click', () => {
      if (row.classList.contains('is-active')) openLightbox(index);
      else select(index);
    });
    row.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      row.click();
    });
  });

  let nav: HTMLElement | null = null;
  if (count > 1) {
    const prev = createButton('Previous image', `${BLOCK}-previous`, `${BLOCK}-arrow ${BLOCK}-arrow-prev`, ARROW);
    const next = createButton('Next image', `${BLOCK}-next`, `${BLOCK}-arrow ${BLOCK}-arrow-next`, ARROW);
    prev.addEventListener('click', () => select(current - 1));
    next.addEventListener('click', () => select(current + 1));
    nav = document.createElement('div');
    nav.className = `${BLOCK}-nav`;
    nav.append(prev, next);

    stage.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const rtl = getComputedStyle(block).direction === 'rtl';
      select(current + ((event.key === 'ArrowRight') !== rtl ? 1 : -1));
    });
  }

  // selecting an item in the editor rail brings it to the center
  block.addEventListener('aue:ui-select', (event) => {
    const target = event.target;
    const index = items.findIndex(({ row }) => target instanceof Node && row.contains(target));
    if (index >= 0) select(index);
  });

  // mirrors :hover with a class so the zoom still follows the pointer when the browser's hover state is stale
  stage.addEventListener('pointerover', (event) => {
    const card = event.target instanceof Element ? event.target.closest('[role="button"]') : null;
    items.forEach(({ row }) => row.classList.toggle('is-hovered', row === card));
  });
  stage.addEventListener('pointerleave', () => {
    items.forEach(({ row }) => row.classList.remove('is-hovered'));
  });

  select(0);
  return nav;
}

/** Plays the entrance animation once, when the block first scrolls into view. */
function revealOnScroll(block: HTMLElement, target: HTMLElement): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  block.classList.add(`${BLOCK}-animate`);
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      block.classList.add(`${BLOCK}-visible`);
      observer.disconnect();
    },
    { threshold: 0.15 },
  );
  observer.observe(target);

  // scroll-linked progress: 0 when the block top enters the viewport, 1 once it reaches ~45% of the height
  let frame = 0;
  const update = () => {
    frame = 0;
    const { top } = block.getBoundingClientRect();
    const progress = Math.min(1, Math.max(0, (window.innerHeight - top) / (window.innerHeight * 0.55)));
    block.style.setProperty('--image-gallery-reveal', progress.toFixed(3));
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  update();
}

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(`:scope > .${BLOCK}-layout`)) return;

  const rows = [...block.children] as HTMLElement[];
  const itemRows = rows.filter(isItemRow);
  const [eyebrowRow, titleRow] = applyBlockIdentity(
    block,
    rows.filter((row) => !itemRows.includes(row)),
    { contentRows: 2, hiddenClass: `${BLOCK}-hidden` },
  );

  block.dataset.testid = BLOCK;

  const intro = document.createElement('div');
  intro.className = `${BLOCK}-intro`;

  [
    [eyebrowRow, `${BLOCK}-eyebrow`],
    [titleRow, `${BLOCK}-title`],
  ].forEach(([row, className]) => {
    if (!(row instanceof HTMLElement)) return;
    if (!textOf(row)) {
      hide(row);
      return;
    }
    let field = row;
    while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
      field = field.firstElementChild as HTMLElement;
    }
    const text = row === titleRow ? field : ((field.querySelector(':scope > p') as HTMLElement | null) ?? field);
    text.classList.add(className as string);
    if (row === titleRow) {
      text.setAttribute('role', 'heading');
      text.setAttribute('aria-level', '2');
    }
    intro.append(row);
  });

  const items = itemRows.map(parseItem);

  const track = document.createElement('div');
  track.className = `${BLOCK}-track`;
  track.append(...itemRows);

  const stage = document.createElement('div');
  stage.className = `${BLOCK}-stage`;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-roledescription', 'carousel');
  stage.setAttribute('aria-label', textOf(titleRow) || 'Image gallery');
  stage.append(track);

  const layout = document.createElement('div');
  layout.className = `${BLOCK}-layout`;
  layout.append(intro);

  if (items.length) {
    layout.append(stage);
    const nav = initGallery(block, stage, items);
    if (nav) stage.append(nav);
  }

  block.append(layout);

  // hidden rows are only needed by the editor's content tree
  if (!isUniversalEditor()) {
    block.querySelectorAll(`.${BLOCK}-hidden`).forEach((element) => element.remove());
    revealOnScroll(block, layout);
  }
}
