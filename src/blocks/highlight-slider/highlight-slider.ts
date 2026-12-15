import { applyBlockIdentity } from '@/utils/block-identity';
import { bindDrag, bindWheel } from '@/utils/carousel-gestures';
import { createSlider, type Slider } from '@/utils/carousel-slider';
import { isUniversalEditor } from '@/utils/env';
import { isEnabled, textOf } from '@/utils/link';

const BLOCK = 'highlight-slider';
const ITEM_MODEL = 'highlight-slider-item';
const HIDDEN = `${BLOCK}-hidden`;
const CONTENT_ROWS = 7;
const CARD_LIMIT = 10;
// quartic ease-out: quick start, long gentle landing, as in the animation reference
const SLIDE_EASE: [number, number, number, number] = [0.25, 1, 0.5, 1];
const SLIDE_MS = 1000;
const STAGGER_S = 0.08;
// how far (as a share of the card) the photo drifts against the scroll: vertically with the page,
// sideways with the track, so it feels set deeper than its frame
const DRIFT_Y = 0.11;
const DRIFT_X = -0.05;

const CHEVRON_PREV =
  '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false"><path d="M19.71 4C15.98 7.16 12.47 10.56 9 14c1.79 1.78 3.59 3.56 5.44 5.27 1.52 1.41 3.69 3.42 5.27 4.73C16.71 20.46 11 14 11 14s7.21-8.24 8.71-10Z" fill="currentColor"/></svg>';
const CHEVRON_NEXT =
  '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false"><path d="M8.29 4c3.73 3.16 7.24 6.56 10.71 10-1.79 1.78-3.59 3.56-5.44 5.27-1.52 1.41-3.69 3.42-5.27 4.73C11.29 20.46 17 14 17 14S9.79 5.76 8.29 4Z" fill="currentColor"/></svg>';

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// in the editor every item row carries the item model; outside it the multi-cell shape gives a card away
function isCardRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === ITEM_MODEL;
  return row.children.length >= 2 || !!row.querySelector('picture, img');
}

/** Walks past the wrapper divs to the element that directly holds the authored content. */
function resolveField(row: HTMLElement): HTMLElement {
  let field = row;
  while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
    field = field.firstElementChild as HTMLElement;
  }
  return field;
}

/** Turns `element` into a heading: a real one on the live site, an ARIA one in the editor so inline editing survives. */
function toHeading(element: HTMLElement, level: number, className: string): HTMLElement {
  if (isUniversalEditor()) {
    element.classList.add(className);
    element.setAttribute('role', 'heading');
    element.setAttribute('aria-level', String(level));
    return element;
  }
  // a richtext field wraps its text in a single <p>; its children (line breaks included) become the heading
  const source =
    element.children.length === 1 && element.firstElementChild?.tagName === 'P' ? element.firstElementChild : element;
  const heading = document.createElement(`h${level}`);
  heading.className = className;
  heading.append(...source.childNodes);
  element.replaceWith(heading);
  return heading;
}

function decorateIntro(eyebrowRow?: HTMLElement, titleRow?: HTMLElement, listRow?: HTMLElement): HTMLElement {
  const intro = document.createElement('div');
  intro.className = `${BLOCK}-intro`;

  if (eyebrowRow && textOf(eyebrowRow)) {
    resolveField(eyebrowRow).classList.add(`${BLOCK}-eyebrow`);
    intro.append(eyebrowRow);
  } else eyebrowRow?.classList.add(HIDDEN);

  if (titleRow && (textOf(titleRow) || isUniversalEditor())) {
    toHeading(resolveField(titleRow), 2, `${BLOCK}-title`);
    intro.append(titleRow);
  } else titleRow?.classList.add(HIDDEN);

  if (listRow && (textOf(listRow) || isUniversalEditor())) {
    resolveField(listRow).classList.add(`${BLOCK}-list`);
    intro.append(listRow);
  } else listRow?.classList.add(HIDDEN);

  return intro;
}

/** Keeps a utility link only when it has both a URL and an authored label (an unlabelled link shows its URL). */
function decorateLink(linkRow?: HTMLElement, newTabRow?: HTMLElement): HTMLElement | null {
  newTabRow?.classList.add(HIDDEN);
  const anchor = linkRow?.querySelector<HTMLAnchorElement>('a[href]');
  const label = textOf(anchor);
  const href = anchor?.getAttribute('href')?.trim();
  if (!linkRow || !anchor || !label || !href || label === href || label === anchor.href) {
    linkRow?.classList.add(HIDDEN);
    return null;
  }
  const opensNewTab = isEnabled(newTabRow ? resolveField(newTabRow) : null);
  anchor.className = `${BLOCK}-link`;
  anchor.dataset.testid = `${BLOCK}-link`;
  anchor.removeAttribute('title');
  anchor.target = opensNewTab ? '_blank' : '_self';
  if (opensNewTab) anchor.rel = 'noopener noreferrer';
  else anchor.removeAttribute('rel');
  linkRow.classList.add(`${BLOCK}-link-row`);
  return linkRow;
}

// cells are identified by what they hold, since a field left empty may drop its cell entirely
function decorateCard(row: HTMLElement, index: number): void {
  row.classList.add(`${BLOCK}-card`);
  row.setAttribute('role', 'listitem');
  row.style.transitionDelay = `${index * STAGGER_S}s`;

  const cells = [...row.children] as HTMLElement[];
  let media = cells.find((cell) => cell.querySelector('picture, img'));
  const texts = cells.filter((cell) => cell !== media);
  const pick = (property: string, fallback?: HTMLElement): HTMLElement | undefined =>
    texts.find(
      (cell) => cell.matches(`[data-aue-prop="${property}"]`) || cell.querySelector(`[data-aue-prop="${property}"]`),
    ) ?? fallback;
  const titleCell = pick('cardTitle', texts[0]);
  const descriptionCell = pick(
    'cardDescription',
    texts.find((cell) => cell !== titleCell),
  );

  if (!media) {
    media = document.createElement('div');
    row.prepend(media);
  }
  media.classList.add(`${BLOCK}-card-media`);
  const img = media.querySelector('img');
  if (img) {
    img.loading = index < 2 ? 'eager' : 'lazy';
    img.decoding = 'async';
  }

  const text = document.createElement('div');
  text.className = `${BLOCK}-card-text`;
  if (titleCell && (textOf(titleCell) || isUniversalEditor())) {
    text.append(titleCell);
    toHeading(resolveField(titleCell), 3, `${BLOCK}-card-title`);
  } else titleCell?.classList.add(HIDDEN);
  if (descriptionCell && (textOf(descriptionCell) || isUniversalEditor())) {
    resolveField(descriptionCell).classList.add(`${BLOCK}-card-description`);
    text.append(descriptionCell);
  } else descriptionCell?.classList.add(HIDDEN);
  row.append(text);
}

function createArrow(direction: 'previous' | 'next'): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${BLOCK}-arrow ${BLOCK}-arrow-${direction}`;
  button.setAttribute('aria-label', direction === 'next' ? 'Next highlight' : 'Previous highlight');
  button.dataset.testid = `${BLOCK}-${direction}`;
  button.innerHTML = direction === 'next' ? CHEVRON_NEXT : CHEVRON_PREV;
  return button;
}

/**
 * Logical scroll position at which `card` sits at the track's start edge (scroll padding included).
 * Measured from the layout box (the track is the cards' offset parent), so the entrance transform doesn't skew it.
 */
function cardOffset(track: HTMLElement, card: HTMLElement, slider: Slider): number {
  const max = Math.max(0, track.scrollWidth - track.clientWidth);
  const padding = parseFloat(getComputedStyle(track).scrollPaddingInlineStart) || 0;
  const edge = slider.sign() > 0 ? card.offsetLeft : track.scrollWidth - card.offsetLeft - card.offsetWidth;
  return Math.min(max, Math.max(0, Math.round(edge - padding)));
}

function setupSlider(stage: HTMLElement, track: HTMLElement, cards: HTMLElement[]): void {
  const prev = createArrow('previous');
  const next = createArrow('next');
  stage.append(prev, next);

  const slider: Slider = createSlider(
    track,
    () => [...new Set(cards.map((card) => cardOffset(track, card, slider)))].sort((a, b) => a - b),
    { ease: SLIDE_EASE, slideMs: SLIDE_MS },
  );

  // the arrows track the target while a slide is in flight, so they settle before the cards do
  const sync = (target = slider.position()): void => {
    const points = slider.snapPoints();
    const atStart = target <= (points[0] ?? 0) + 1;
    const atEnd = !slider.scrollable() || target >= (points.at(-1) ?? 0) - 1;
    [
      [prev, atStart, next],
      [next, atEnd, prev],
    ].forEach(([button, off, other]) => {
      const arrow = button as HTMLButtonElement;
      // a focused arrow that is about to vanish hands focus to its partner instead of dropping it to <body>
      if (off && document.activeElement === arrow && !(other as HTMLButtonElement).disabled) {
        (other as HTMLButtonElement).focus();
      }
      arrow.disabled = off as boolean;
    });
  };

  const step = (direction: number): void => {
    const target = slider.stepTarget(direction);
    slider.slideTo(target);
    sync(target);
  };
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  track.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step((event.key === 'ArrowRight' ? 1 : -1) * slider.sign());
  });

  let frame = 0;
  track.addEventListener(
    'scroll',
    () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!slider.sliding()) sync();
      });
    },
    { passive: true },
  );

  bindWheel(track, slider);
  bindDrag(track, slider);

  // selecting a card in the editor rail brings it to the start of the track
  stage.addEventListener('aue:ui-select', (event) => {
    const card = cards.find((item) => event.target instanceof Node && item.contains(event.target));
    if (card) slider.slideTo(cardOffset(track, card, slider));
  });

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => sync()).observe(track);
  else window.addEventListener('resize', () => sync());
  sync();
}

/** Drifts each card's photo against the page scroll and the track scroll while the block is on screen. */
function setupParallax(block: HTMLElement, track: HTMLElement, cards: HTMLElement[]): void {
  const images = cards
    .map((card) => card.querySelector<HTMLElement>(`.${BLOCK}-card-media img`))
    .filter((img): img is HTMLElement => !!img);
  if (!images.length || !('IntersectionObserver' in window)) return;

  block.classList.add(`${BLOCK}-parallax`);
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const viewHeight = window.innerHeight;
    const trackRect = track.getBoundingClientRect();
    images.forEach((img) => {
      const rect = img.parentElement!.getBoundingClientRect();
      if (!rect.width) return;
      const clamp = (value: number): number => Math.max(-1, Math.min(1, value));
      const y = clamp((rect.top + rect.height / 2 - viewHeight / 2) / (viewHeight / 2 + rect.height / 2));
      const x = clamp(
        (rect.left + rect.width / 2 - (trackRect.left + trackRect.width / 2)) / (trackRect.width / 2 + rect.width / 2),
      );
      img.style.setProperty('--highlight-slider-drift-x', `${(x * rect.width * DRIFT_X).toFixed(1)}px`);
      img.style.setProperty('--highlight-slider-drift-y', `${(y * rect.height * DRIFT_Y).toFixed(1)}px`);
    });
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  let listening = false;
  new IntersectionObserver(([entry]) => {
    const visible = !!entry?.isIntersecting;
    if (visible === listening) return;
    listening = visible;
    const method = visible ? 'addEventListener' : 'removeEventListener';
    window[method]('scroll', schedule, { passive: true } as AddEventListenerOptions);
    window[method]('resize', schedule);
    track[method]('scroll', schedule, { passive: true } as AddEventListenerOptions);
    if (visible) schedule();
  }).observe(block);
}

/** Slides the cards in, one after another, the first time the block scrolls into view. */
function setupReveal(block: HTMLElement): void {
  if (!('IntersectionObserver' in window)) return;
  block.classList.add(`${BLOCK}-animate`);
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      block.classList.add(`${BLOCK}-visible`);
      observer.disconnect();
    },
    { threshold: 0.25 },
  );
  observer.observe(block);
}

/** Readable text of an element whose line breaks are `<br>`s, which `textContent` would glue together. */
function spokenText(element: Element | null): string {
  if (!element) return '';
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  return textOf(copy).replace(/\s+/g, ' ');
}

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(`:scope > .${BLOCK}-intro`)) return;

  const rows = [...block.children] as HTMLElement[];
  const cardRows = rows.filter(isCardRow);
  const [eyebrowRow, titleRow, listRow, primaryRow, primaryTabRow, secondaryRow, secondaryTabRow] = applyBlockIdentity(
    block,
    rows.filter((row) => !cardRows.includes(row)),
    { contentRows: CONTENT_ROWS, hiddenClass: HIDDEN },
  );
  block.dataset.testid = BLOCK;

  const intro = decorateIntro(eyebrowRow, titleRow, listRow);
  const links = [decorateLink(primaryRow, primaryTabRow), decorateLink(secondaryRow, secondaryTabRow)].filter(
    (link): link is HTMLElement => !!link,
  );
  if (links.length) {
    const linkList = document.createElement('div');
    linkList.className = `${BLOCK}-links`;
    links.forEach((link, index) => {
      if (index) {
        const divider = document.createElement('span');
        divider.className = `${BLOCK}-divider`;
        divider.setAttribute('aria-hidden', 'true');
        linkList.append(divider);
      }
      linkList.append(link);
    });
    intro.append(linkList);
  }

  const cards = cardRows.slice(0, CARD_LIMIT);
  // extras stay in the DOM so the editor still lists them in the content tree
  cardRows.slice(CARD_LIMIT).forEach((row) => row.classList.add(HIDDEN));
  cards.forEach(decorateCard);

  const track = document.createElement('div');
  track.className = `${BLOCK}-track`;
  track.setAttribute('role', 'list');
  track.tabIndex = 0;
  track.append(...cards);

  const stage = document.createElement('div');
  stage.className = `${BLOCK}-stage`;
  stage.setAttribute('role', 'region');
  stage.setAttribute('aria-roledescription', 'carousel');
  stage.setAttribute('aria-label', spokenText(intro.querySelector(`.${BLOCK}-title`)) || 'Highlights');
  stage.append(track);

  block.append(intro, stage);

  if (cards.length) setupSlider(stage, track, cards);

  if (isUniversalEditor()) return;
  // hidden rows only exist for the editor's content tree
  block.querySelectorAll(`.${HIDDEN}`).forEach((element) => element.remove());
  if (reducedMotion()) return;
  setupReveal(block);
  setupParallax(block, track, cards);
}
