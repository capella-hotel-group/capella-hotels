import { applyBlockIdentity } from '@/utils/block-identity';
import { isUniversalEditor } from '@/utils/env';

const ITEM_MODEL = 'featured-highlights-item';
const HIDDEN_CLASS = 'featured-highlights-hidden';

// the authoring spec allows up to ten cards; extras stay in the DOM for the editor but are not shown
const CARD_LIMIT = 10;

// keep in sync with the breakpoints in featured-highlights.css / src/styles/tokens.css
const TABLET_QUERY = '(min-width: 768px)';
const DESKTOP_QUERY = '(min-width: 1200px)';

const AUTOPLAY_MS = 5000;

// motion tokens (CAP-135); the durations themselves live in the stylesheet
const CARD_STAGGER_MS = 80;
// cards revealed together with the intro wait this long, so the intro always leads
const INTRO_LEAD_MS = 300;
const INTRO_THRESHOLD = 0.2;
const DESKTOP_CARD_THRESHOLD = 0.15;
const MOBILE_CARD_THRESHOLD = 0.2;

function matches(query: string): boolean {
  return window.matchMedia?.(query).matches ?? false;
}

function prefersReducedMotion(): boolean {
  return matches('(prefers-reduced-motion: reduce)');
}

function cardsPerView(): number {
  if (matches(DESKTOP_QUERY)) return 4;
  if (matches(TABLET_QUERY)) return 2;
  return 1;
}

// in the editor every item row carries the item model; outside it we fall back to the cell shape
function isCardRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === ITEM_MODEL;
  return row.children.length >= 2 || !!row.querySelector('picture, img');
}

function getField(root: Element, property: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-aue-prop="${property}"]`);
}

// walks past the wrapper divs to the element that directly holds the authored content
function resolveField(row: HTMLElement): HTMLElement {
  let field = row;
  while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
    field = field.firstElementChild as HTMLElement;
  }
  return field;
}

function hasText(element: Element | undefined): boolean {
  return !!element?.textContent?.trim();
}

function decorateIntro(eyebrowRow?: HTMLElement, titleRow?: HTMLElement, descriptionRow?: HTMLElement): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'featured-highlights-intro';

  const editing = isUniversalEditor();

  if (eyebrowRow && (hasText(eyebrowRow) || editing)) {
    eyebrowRow.classList.add('featured-highlights-eyebrow');
    intro.append(eyebrowRow);
  } else {
    eyebrowRow?.classList.add(HIDDEN_CLASS);
  }

  if (titleRow) {
    titleRow.classList.add('featured-highlights-title');
    const field = resolveField(titleRow);
    if (!field.querySelector('h1, h2, h3, h4, h5, h6')) {
      field.setAttribute('role', 'heading');
      field.setAttribute('aria-level', '2');
    }
    intro.append(titleRow);
  }

  if (descriptionRow) {
    descriptionRow.classList.add('featured-highlights-description');
    intro.append(descriptionRow);
  }

  return intro;
}

// cells are identified by what they hold, since a field left empty may drop its cell entirely
function decorateCard(row: HTMLElement): void {
  row.classList.add('featured-highlights-card');
  row.setAttribute('role', 'listitem');

  const cells = [...row.children] as HTMLElement[];
  let media = cells.find((cell) => cell.querySelector('picture, img'));
  const texts = cells.filter((cell) => cell !== media);

  const pick = (property: string, fallback: HTMLElement | undefined): HTMLElement | undefined =>
    texts.find((cell) => cell.matches(`[data-aue-prop="${property}"]`) || getField(cell, property)) || fallback;

  const title = pick('cardTitle', texts[0]);
  const description = pick(
    'cardDescription',
    texts.find((cell) => cell !== title),
  );

  // an image-less card still reserves the 4:5 frame so the row keeps its rhythm
  if (!media) {
    media = document.createElement('div');
    row.prepend(media);
  }
  media.classList.add('featured-highlights-card-media');

  if (title) {
    title.classList.add('featured-highlights-card-title');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '3');
  }
  description?.classList.add('featured-highlights-card-description');

  // keep the authored order regardless of which cells were present
  row.append(...[title, description].filter((cell): cell is HTMLElement => !!cell));
}

/**
 * Scroll-triggered entrance: intro first, then each card's clip reveal with its copy fading in
 * just before the image settles. Plays once per page load and never resets on scroll back.
 * The hidden start state only exists under `.is-animated`, so content stays visible without JS.
 */
function setupReveal(block: HTMLElement, intro: HTMLElement, cards: HTMLElement[]): void {
  if (prefersReducedMotion() || isUniversalEditor() || !('IntersectionObserver' in window)) return;

  block.classList.add('is-animated');

  const pending = new Set<HTMLElement>([intro, ...cards]);
  let introRevealedAt = 0;
  let scrollFrame = 0;

  const introObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) reveal(intro);
    },
    { threshold: INTRO_THRESHOLD },
  );

  const cardObserver = new IntersectionObserver(
    (entries) => {
      const entering = entries
        .filter((entry) => entry.isIntersecting && pending.has(entry.target as HTMLElement))
        .map((entry) => entry.target as HTMLElement)
        .sort((a, b) => cards.indexOf(a) - cards.indexOf(b));
      if (!entering.length) return;

      if (pending.has(intro)) reveal(intro);
      const lead = Math.max(0, introRevealedAt + INTRO_LEAD_MS - performance.now());
      // the stagger only spans the cards entering together, so a late card never inherits a long delay
      entering.forEach((card, index) => reveal(card, lead + index * CARD_STAGGER_MS));
    },
    { threshold: matches(DESKTOP_QUERY) ? DESKTOP_CARD_THRESHOLD : MOBILE_CARD_THRESHOLD },
  );

  function cleanup(): void {
    introObserver.disconnect();
    cardObserver.disconnect();
    window.removeEventListener('scroll', onScroll);
    window.cancelAnimationFrame(scrollFrame);
  }

  function reveal(element: HTMLElement, delay = 0): void {
    if (!pending.delete(element)) return;
    if (element === intro) {
      introRevealedAt = performance.now();
      introObserver.unobserve(element);
    } else {
      cardObserver.unobserve(element);
    }
    element.style.setProperty('--featured-highlights-delay', `${Math.round(delay)}ms`);
    element.classList.add('is-revealed');
    if (!pending.size) cleanup();
  }

  // a fast jump can carry an element past the viewport between two observer samples; anything
  // already above the fold is revealed so it is never left hidden
  function onScroll(): void {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      [...pending]
        .filter((element) => element.getBoundingClientRect().bottom < 0)
        .forEach((element) => reveal(element));
    });
  }

  introObserver.observe(intro);
  cards.forEach((card) => cardObserver.observe(card));
  window.addEventListener('scroll', onScroll, { passive: true });
}

// Swiper-like slide tuning (the slide speed lives in the stylesheet): the drag distance (fraction of a card) or flick
// velocity that commits a step, the rubber-band factor past either end, and the movement that
// decides whether a gesture is a horizontal drag or a vertical page scroll
const DRAG_COMMIT_RATIO = 0.2;
const FLICK_VELOCITY = 0.35;
const FLICK_MIN_PX = 12;
const EDGE_RESISTANCE = 0.3;
const AXIS_LOCK_PX = 6;

// Mousewheel (Swiper `forceToAxis`): horizontal wheel/trackpad input moves the track 1:1, trackpad momentum
// included, and the track settles on a card once the wheel falls silent; vertical input stays with the page
const WHEEL_COMMIT_RATIO = 0.1;
const WHEEL_SETTLE_MS = 150;
const WHEEL_LINE_PX = 16;
// a notched mouse wheel opens with one large delta; trackpads start with small ones
const WHEEL_NOTCH_PX = 50;

// cards a gesture of `distance` px commits to; 0 springs back to the current card
function commitSteps(distance: number, stepWidth: number, ratio: number): number {
  return distance > stepWidth * ratio ? Math.max(1, Math.round(distance / stepWidth)) : 0;
}

interface Carousel {
  index(): number;
  pageCount(): number;
  isScrollable(): boolean;
  isRtl(): boolean;
  stepWidth(): number;
  visualTranslate(): number;
  follow(from: number, offset: number, clamp?: boolean): number;
  settle(offset: number, steps: number): void;
  goTo(requested: number, animate?: boolean): void;
  pause(reason: string): void;
  resume(reason: string): void;
  renderDots(): void;
  schedule(): void;
}

/**
 * The slider state: 1 / 2 / 4 cards per view, one card per step, dots that mirror the active
 * card, and an autoplay that rewinds to the first card after the last. With four cards or fewer
 * on desktop nothing overflows, so the interactions below switch off and the row sits left-aligned.
 */
function createCarousel(viewport: HTMLElement, track: HTMLElement, cards: HTMLElement[], dots: HTMLElement): Carousel {
  const canAutoplay = !prefersReducedMotion() && !isUniversalEditor();
  const pauses = new Set<string>();
  let index = 0;
  let timer = 0;
  let translate = 0;

  const pageCount = (): number => Math.max(1, cards.length - cardsPerView() + 1);
  const isScrollable = (): boolean => pageCount() > 1;
  const isRtl = (): boolean => getComputedStyle(track).direction === 'rtl';

  // translateX that brings a card to the leading edge; offsetLeft already mirrors in RTL
  const positionOf = (cardIndex: number): number => {
    const first = cards[0];
    const card = cards[cardIndex];
    return first && card ? first.offsetLeft - card.offsetLeft : 0;
  };

  const stepWidth = (): number => Math.abs(positionOf(1)) || viewport.clientWidth;

  function applyTranslate(value: number, animate: boolean): void {
    translate = value;
    track.style.transition = animate && !prefersReducedMotion() ? '' : 'none';
    track.style.transform = value ? `translate3d(${value}px, 0, 0)` : '';
  }

  // grabbing mid-slide continues from where the track visibly is, not from its destination
  function visualTranslate(): number {
    if (typeof DOMMatrixReadOnly !== 'function') return translate;
    const current = new DOMMatrixReadOnly(getComputedStyle(track).transform).m41;
    return Number.isFinite(current) ? current : translate;
  }

  // tracks a drag or wheel gesture past either end with Swiper's rubber band, or stops dead there when clamped
  function follow(from: number, offset: number, clamp = false): number {
    const end = positionOf(pageCount() - 1);
    const lower = Math.min(0, end);
    const upper = Math.max(0, end);
    const resist = clamp ? 0 : EDGE_RESISTANCE;
    let next = from + offset;
    if (next > upper) next = upper + (next - upper) * resist;
    if (next < lower) next = lower + (next - lower) * resist;
    applyTranslate(next, false);
    return next;
  }

  function setActive(next: number): void {
    index = next;
    [...dots.children].forEach((dot, dotIndex) => {
      dot.setAttribute('aria-current', String(dotIndex === index));
      (dot as HTMLElement).tabIndex = dotIndex === index ? 0 : -1;
    });
  }

  function schedule(): void {
    window.clearTimeout(timer);
    if (!canAutoplay || pauses.size || !isScrollable()) return;
    timer = window.setTimeout(() => goTo((index + 1) % pageCount()), AUTOPLAY_MS);
  }

  function goTo(requested: number, animate = true): void {
    const next = Math.min(Math.max(requested, 0), pageCount() - 1);
    applyTranslate(positionOf(next), animate);
    setActive(next);
    schedule();
  }

  function settle(offset: number, steps: number): void {
    // moving the track towards the start edge (left in LTR) shows the next card
    const forward = isRtl() ? offset > 0 : offset < 0;
    goTo(index + (forward ? steps : -steps));
  }

  function pause(reason: string): void {
    pauses.add(reason);
    window.clearTimeout(timer);
  }

  function resume(reason: string): void {
    pauses.delete(reason);
    schedule();
  }

  function renderDots(): void {
    const count = pageCount();
    dots.hidden = count < 2;
    viewport.classList.toggle('is-draggable', count > 1 && !isUniversalEditor());
    if (dots.children.length !== count) {
      dots.replaceChildren(
        ...Array.from({ length: count }, (_, dotIndex) => {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'featured-highlights-dot';
          dot.dataset.testid = 'featured-highlights-dot';
          dot.setAttribute('aria-label', `Show highlight ${dotIndex + 1} of ${count}`);
          return dot;
        }),
      );
    }
    setActive(Math.min(index, count - 1));
  }

  return {
    index: () => index,
    pageCount,
    isScrollable,
    isRtl,
    stepWidth,
    visualTranslate,
    follow,
    settle,
    goTo,
    pause,
    resume,
    renderDots,
    schedule,
  };
}

function bindDots(dots: HTMLElement, carousel: Carousel): void {
  dots.addEventListener('click', (event) => {
    const dot = (event.target as Element).closest('.featured-highlights-dot');
    if (dot) carousel.goTo([...dots.children].indexOf(dot));
  });

  dots.addEventListener('keydown', (event) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity };
    const key = keys[event.key];
    if (key === undefined) return;
    event.preventDefault();
    const step = Math.abs(key) === 1 && carousel.isRtl() ? -key : key;
    const next = Math.min(Math.max(carousel.index() + step, 0), carousel.pageCount() - 1);
    carousel.goTo(next);
    (dots.children[next] as HTMLElement | undefined)?.focus();
  });
}

/**
 * Mouse and touch drag that follows the pointer with edge resistance and flick to advance, like
 * Swiper. Vertical gestures stay with the page (`touch-action: pan-y`).
 */
function bindDrag(viewport: HTMLElement, carousel: Carousel): void {
  let drag: {
    id: number;
    x: number;
    y: number;
    from: number;
    axis: 'x' | 'y' | null;
    samples: { x: number; t: number }[];
  } | null = null;
  let suppressClick = false;

  viewport.addEventListener('pointerdown', (event) => {
    if (!carousel.isScrollable() || isUniversalEditor() || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: carousel.visualTranslate(),
      axis: null,
      samples: [{ x: event.clientX, t: event.timeStamp }],
    };
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;

    if (!drag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.axis === 'y') {
        drag = null;
        return;
      }
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
      carousel.pause('drag');
    }

    event.preventDefault();
    carousel.follow(drag.from, dx);

    drag.samples.push({ x: event.clientX, t: event.timeStamp });
    if (drag.samples.length > 5) drag.samples.shift();
  });

  const endDrag = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.id) return;
    const { axis, x, samples } = drag;
    drag = null;
    if (axis !== 'x') return;

    viewport.classList.remove('is-dragging');
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    carousel.resume('drag');

    const dx = event.clientX - x;
    const first = samples[0]!;
    const velocity = (event.clientX - first.x) / Math.max(1, event.timeStamp - first.t);
    const distance = Math.abs(dx);
    const flicked = Math.abs(velocity) > FLICK_VELOCITY && distance > FLICK_MIN_PX;
    carousel.settle(dx, commitSteps(distance, carousel.stepWidth(), DRAG_COMMIT_RATIO) || (flicked ? 1 : 0));

    // the click that ends a drag must not act on whatever sits under the pointer
    if (distance > AXIS_LOCK_PX) {
      suppressClick = true;
      window.setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
  };

  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener(
    'click',
    (event) => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  // stops the browser's native image drag from hijacking a mouse swipe
  viewport.addEventListener('dragstart', (event) => event.preventDefault());
}

// Horizontal wheel distance in px, or 0 when the gesture is vertical (that one belongs to the page).
function horizontalWheelDelta(event: WheelEvent, pagePx: number): number {
  let unit = 1;
  if (event.deltaMode === 1) unit = WHEEL_LINE_PX;
  else if (event.deltaMode === 2) unit = pagePx;
  // Shift + vertical wheel is the mouse convention for scrolling sideways
  const shifted = event.shiftKey && !event.deltaX;
  const dx = shifted ? event.deltaY : event.deltaX;
  const dy = shifted ? 0 : event.deltaY;
  return Math.abs(dx) > Math.abs(dy) ? dx * unit : 0;
}

function bindWheel(viewport: HTMLElement, carousel: Carousel): void {
  let gesture: { from: number; offset: number } | null = null;
  let silence = 0;

  const finish = (): void => {
    if (!gesture) return;
    const { offset } = gesture;
    gesture = null;
    carousel.resume('wheel');
    carousel.settle(offset, commitSteps(Math.abs(offset), carousel.stepWidth(), WHEEL_COMMIT_RATIO));
  };

  const onWheel = (event: WheelEvent): void => {
    if (!carousel.isScrollable() || isUniversalEditor()) return;
    const dx = horizontalWheelDelta(event, viewport.clientWidth);
    if (!dx) return;
    // also at either end, so a sideways swipe never turns into the browser's back/forward gesture
    event.preventDefault();

    // a notch would jump the track in one frame, so it slides one card with the eased transition instead
    if (!gesture && (event.deltaMode !== 0 || Math.abs(dx) >= WHEEL_NOTCH_PX)) {
      carousel.settle(-dx, 1);
      return;
    }

    if (!gesture) {
      gesture = { from: carousel.visualTranslate(), offset: 0 };
      carousel.pause('wheel');
    }
    // scrolling right moves the content left; the wheel never overshoots the first or last card, and the
    // offset is kept at the edge so reversing responds at once
    gesture.offset = carousel.follow(gesture.from, gesture.offset - dx, true) - gesture.from;

    window.clearTimeout(silence);
    silence = window.setTimeout(finish, WHEEL_SETTLE_MS);
  };

  viewport.addEventListener('wheel', onWheel, { passive: false });
}

function bindAutoplayPauses(block: HTMLElement, viewport: HTMLElement, carousel: Carousel): void {
  block.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') carousel.pause('hover');
  });
  block.addEventListener('pointerleave', () => carousel.resume('hover'));
  // only keyboard focus pauses; a tapped or clicked dot keeps focus but the visitor has moved on
  block.addEventListener('focusin', (event) => {
    if ((event.target as Element).matches?.(':focus-visible')) carousel.pause('focus');
  });
  block.addEventListener('focusout', (event) => {
    if (!block.contains(event.relatedTarget as Node | null)) carousel.resume('focus');
  });

  // never rotate while the visitor cannot see it
  if ('IntersectionObserver' in window) {
    carousel.pause('offscreen');
    new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) carousel.resume('offscreen');
      else carousel.pause('offscreen');
    }).observe(viewport);
  }
}

// card widths change with the viewport, so the offset is recomputed without animating
function bindRelayout(viewport: HTMLElement, carousel: Carousel): void {
  const relayout = (): void => {
    carousel.renderDots();
    carousel.goTo(carousel.index(), false);
  };
  if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(viewport);
  [DESKTOP_QUERY, TABLET_QUERY].forEach((query) => {
    window.matchMedia?.(query).addEventListener?.('change', relayout);
  });
}

// selecting a card in the editor rail, or editing it inline, slides it into view
function bindEditorReveal(block: HTMLElement, cards: HTMLElement[], carousel: Carousel): void {
  const revealFromEvent = (event: Event): void => {
    const card = (event.target as Element | null)?.closest?.('.featured-highlights-card');
    const cardIndex = card ? cards.indexOf(card as HTMLElement) : -1;
    if (cardIndex >= 0) carousel.goTo(cardIndex, false);
  };
  block.addEventListener('aue:ui-select', revealFromEvent);
  block.addEventListener('focusin', revealFromEvent);
}

function setupCarousel(
  block: HTMLElement,
  viewport: HTMLElement,
  track: HTMLElement,
  cards: HTMLElement[],
  dots: HTMLElement,
): void {
  const carousel = createCarousel(viewport, track, cards, dots);
  bindDots(dots, carousel);
  bindDrag(viewport, carousel);
  bindWheel(viewport, carousel);
  bindAutoplayPauses(block, viewport, carousel);
  bindRelayout(viewport, carousel);
  bindEditorReveal(block, cards, carousel);

  carousel.renderDots();
  carousel.schedule();
}

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(':scope > .featured-highlights-intro')) return;

  block.dataset.testid = 'featured-highlights';

  const rows = [...block.children] as HTMLElement[];
  const cardRows = rows.filter(isCardRow);
  const [eyebrowRow, titleRow, descriptionRow] = applyBlockIdentity(
    block,
    rows.filter((row) => !cardRows.includes(row)),
    { hiddenClass: HIDDEN_CLASS, contentRows: 3 },
  );

  const intro = decorateIntro(eyebrowRow, titleRow, descriptionRow);

  const track = document.createElement('div');
  track.className = 'featured-highlights-track';
  track.setAttribute('role', 'list');

  const cards = cardRows.slice(0, CARD_LIMIT);
  cards.forEach((row) => {
    decorateCard(row);
    track.append(row);
  });
  cardRows.slice(CARD_LIMIT).forEach((row) => row.classList.add(HIDDEN_CLASS));

  const dots = document.createElement('div');
  dots.className = 'featured-highlights-dots';
  dots.setAttribute('role', 'group');
  dots.setAttribute('aria-label', 'Highlights pagination');

  const viewport = document.createElement('div');
  viewport.className = 'featured-highlights-viewport';
  viewport.append(track);

  const carousel = document.createElement('div');
  carousel.className = 'featured-highlights-carousel';
  carousel.append(viewport, dots);

  block.append(intro, carousel);

  setupReveal(block, intro, cards);
  if (cards.length) setupCarousel(block, viewport, track, cards, dots);
}
