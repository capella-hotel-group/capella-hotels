import { applyBlockIdentity } from '@/utils/block-identity.js';
import { isUniversalEditor } from '@/utils/env.js';
import { isEnabled, textOf } from '@/utils/link.js';

const BLOCK = 'content-carousel';
const ITEM_MODEL = 'content-carousel-item';
const SLIDE_LIMIT = 10;
const AUTOPLAY_MS = 5000;
const SWIPE_THRESHOLD_PX = 40;
const CHEVRON =
  '<svg viewBox="0 0 11 20" width="11" height="20" aria-hidden="true" focusable="false"><path d="M10 1 1 10l9 9" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

function isSlideRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === ITEM_MODEL;
  return !!row.querySelector('picture, img');
}

function hide(element: Element): void {
  element.classList.add(`${BLOCK}-hidden`);
}

/** Walks past wrapper divs to the element that holds the authored text. */
function resolveField(row: HTMLElement): HTMLElement {
  let field = row;
  while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
    field = field.firstElementChild as HTMLElement;
  }
  return (field.querySelector(':scope > p') as HTMLElement | null) ?? field;
}

function decorateText(row: HTMLElement | undefined, className: string): HTMLElement | null {
  if (!row) return null;
  const field = resolveField(row);
  if (!textOf(field)) {
    hide(row);
    return null;
  }
  field.classList.add(className);
  return field;
}

function decorateSlide(row: HTMLElement, index: number, total: number): void {
  row.classList.add(`${BLOCK}-slide`);
  row.setAttribute('role', 'group');
  row.setAttribute('aria-roledescription', 'slide');
  row.setAttribute('aria-label', `${index + 1} of ${total}`);

  const cells = [...row.children] as HTMLElement[];
  const mediaCell = cells.find((cell) => cell.querySelector('picture, img'));
  const altText = cells
    .filter((cell) => cell !== mediaCell)
    .map(textOf)
    .find(Boolean);

  // cells that are not the image (e.g. a separate alt text cell) stay in the DOM for the editor only
  cells.forEach((cell) => {
    if (cell !== mediaCell) hide(cell);
  });
  mediaCell?.classList.add(`${BLOCK}-media`);

  const img = mediaCell?.querySelector('img');
  if (img && !img.getAttribute('alt') && altText) img.setAttribute('alt', altText);
  if (img) {
    img.loading = index === 0 ? 'eager' : 'lazy';
    img.decoding = 'async';
  }
}

function createButton(label: string, testId: string, className: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.dataset.testid = testId;
  return button;
}

function initCarousel(block: HTMLElement, stage: HTMLElement, slides: HTMLElement[]): HTMLElement {
  const count = slides.length;
  const dots = document.createElement('div');
  dots.className = `${BLOCK}-dots`;

  const dotButtons = slides.map((_, index) => {
    const dot = createButton(`Go to slide ${index + 1}`, `${BLOCK}-dot`, `${BLOCK}-dot`);
    dot.addEventListener('click', () => select(index, true));
    return dot;
  });
  dots.append(...dotButtons);

  let current = 0;
  let timer: number | undefined;
  const paused = new Set<string>();
  const autoplay =
    block.classList.contains('autoplay') &&
    count > 1 &&
    !isUniversalEditor() &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function stop(): void {
    window.clearTimeout(timer);
    timer = undefined;
  }

  function schedule(): void {
    stop();
    if (!autoplay || paused.size || document.hidden) return;
    timer = window.setTimeout(() => select(current + 1, false), AUTOPLAY_MS);
  }

  function select(next: number, userInitiated: boolean): void {
    current = (next + count) % count;
    slides.forEach((slide, index) => {
      const active = index === current;
      slide.toggleAttribute('inert', !active);
      slide.setAttribute('aria-hidden', String(!active));
      slide.classList.toggle('is-active', active);
      dotButtons[index]!.toggleAttribute('aria-current', active);
      if (active) dotButtons[index]!.setAttribute('aria-current', 'true');
    });
    if (userInitiated || autoplay) schedule();
  }

  if (count > 1) {
    const prev = createButton('Previous slide', `${BLOCK}-previous`, `${BLOCK}-arrow ${BLOCK}-arrow-prev`);
    const next = createButton('Next slide', `${BLOCK}-next`, `${BLOCK}-arrow ${BLOCK}-arrow-next`);
    prev.innerHTML = CHEVRON;
    next.innerHTML = CHEVRON;
    prev.addEventListener('click', () => select(current - 1, true));
    next.addEventListener('click', () => select(current + 1, true));
    stage.append(prev, next);
  } else {
    dots.hidden = true;
  }

  stage.addEventListener('keydown', (event) => {
    if (count < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    const rtl = getComputedStyle(block).direction === 'rtl';
    const forward = (event.key === 'ArrowRight') !== rtl;
    select(current + (forward ? 1 : -1), true);
  });

  let startX: number | null = null;
  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    startX = event.clientX;
    paused.add('swipe');
    stop();
  });
  const endSwipe = (event: PointerEvent) => {
    if (startX === null) return;
    const delta = event.clientX - startX;
    startX = null;
    paused.delete('swipe');
    if (Math.abs(delta) >= SWIPE_THRESHOLD_PX) {
      const rtl = getComputedStyle(block).direction === 'rtl';
      select(current + (delta < 0 !== rtl ? 1 : -1), true);
    } else schedule();
  };
  stage.addEventListener('pointerup', endSwipe);
  stage.addEventListener('pointercancel', endSwipe);

  [stage, dots].forEach((area) => {
    area.addEventListener('mouseenter', () => {
      paused.add('hover');
      stop();
    });
    area.addEventListener('mouseleave', () => {
      paused.delete('hover');
      schedule();
    });
    area.addEventListener('focusin', () => {
      paused.add('focus');
      stop();
    });
    area.addEventListener('focusout', () => {
      paused.delete('focus');
      schedule();
    });
  });

  document.addEventListener('visibilitychange', schedule);

  // selecting an item in the editor rail brings it into view
  block.addEventListener('aue:ui-select', (event) => {
    const target = event.target;
    const index = slides.findIndex((slide) => target instanceof Node && slide.contains(target));
    if (index >= 0) select(index, true);
  });

  select(0, false);
  schedule();
  return dots;
}

/** Replaces the authored row wrappers in the intro with the text elements themselves (title becomes a real h2). */
function flattenRows(intro: HTMLElement, title: HTMLElement | null, others: (HTMLElement | null)[]): void {
  const [eyebrow, description] = others;
  let heading: HTMLElement | null = null;
  if (title) {
    heading = document.createElement('h2');
    heading.className = title.className;
    heading.append(...title.childNodes);
  }
  intro.replaceChildren(...[eyebrow, heading, description].filter((el): el is HTMLElement => !!el));
}

/** Drops the wrapper divs and paragraph around the CTA link. */
function flattenCta(layout: HTMLElement): void {
  const row = layout.querySelector<HTMLElement>(`.${BLOCK}-cta-row`);
  const anchor = row?.querySelector<HTMLAnchorElement>(`a.${BLOCK}-cta`);
  if (row && anchor) row.replaceChildren(anchor);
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
}

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(`:scope > .${BLOCK}-layout`)) return;

  const rows = [...block.children] as HTMLElement[];
  const slideRows = rows.filter(isSlideRow);
  const [eyebrowRow, titleRow, descriptionRow, ctaRow, newTabRow] = applyBlockIdentity(
    block,
    rows.filter((row) => !slideRows.includes(row)),
    { contentRows: 5, hiddenClass: `${BLOCK}-hidden` },
  );

  block.dataset.testid = BLOCK;

  const intro = document.createElement('div');
  intro.className = `${BLOCK}-intro`;

  const eyebrow = decorateText(eyebrowRow, `${BLOCK}-eyebrow`);
  if (eyebrowRow && eyebrow) intro.append(eyebrowRow);

  const title = decorateText(titleRow, `${BLOCK}-title`);
  if (titleRow && title) {
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    intro.append(titleRow);
  }

  const description = decorateText(descriptionRow, `${BLOCK}-description`);
  if (descriptionRow && description) intro.append(descriptionRow);

  const rendered = slideRows.slice(0, SLIDE_LIMIT);
  // extras stay put so the editor keeps showing them in the content tree
  slideRows.slice(SLIDE_LIMIT).forEach(hide);
  rendered.forEach((row, index) => decorateSlide(row, index, rendered.length));

  const track = document.createElement('div');
  track.className = `${BLOCK}-track`;
  track.append(...rendered);

  const viewport = document.createElement('div');
  viewport.className = `${BLOCK}-viewport`;
  viewport.append(track);

  const stage = document.createElement('div');
  stage.className = `${BLOCK}-stage`;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-roledescription', 'carousel');
  stage.setAttribute('aria-label', textOf(title) || 'Carousel');
  stage.append(viewport);

  const layout = document.createElement('div');
  layout.className = `${BLOCK}-layout`;
  layout.append(intro);

  if (rendered.length) {
    layout.append(stage);
    layout.append(initCarousel(block, stage, rendered));
  }

  const anchor = [ctaRow, newTabRow].map((row) => row?.querySelector('a[href]')).find(Boolean) as
    HTMLAnchorElement | undefined;
  if (anchor && ctaRow) {
    const label = textOf(anchor);
    const href = anchor.getAttribute('href')?.trim();
    // without an authored label the link text falls back to the URL, so the CTA is dropped
    if (label && href && label !== href && label !== anchor.href) {
      const opensNewTab = isEnabled(newTabRow?.querySelector('p') ?? newTabRow ?? null);
      anchor.classList.add(`${BLOCK}-cta`);
      anchor.dataset.testid = `${BLOCK}-cta`;
      anchor.removeAttribute('title');
      anchor.target = opensNewTab ? '_blank' : '_self';
      if (opensNewTab) anchor.rel = 'noopener noreferrer';
      layout.append(ctaRow);
      ctaRow.classList.add(`${BLOCK}-cta-row`);
    } else hide(ctaRow);
  } else if (ctaRow) hide(ctaRow);

  if (newTabRow) hide(newTabRow);
  block.append(layout);

  // hidden rows are only needed by the editor's content tree
  if (!isUniversalEditor()) {
    block.querySelectorAll(`.${BLOCK}-hidden`).forEach((element) => element.remove());
    flattenRows(intro, title, [eyebrow, description]);
    flattenCta(layout);
    revealOnScroll(block, layout);
  }
}
