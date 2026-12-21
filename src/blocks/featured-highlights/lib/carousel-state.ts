import { isUniversalEditor } from '@/utils/env';
import { cardsPerView, prefersReducedMotion } from './media';

const AUTOPLAY_MS = 5000;

// the shortest slide, as a share of the full slide duration
const MIN_SLIDE_SCALE = 0.4;

const EDGE_RESISTANCE = 0.3;

export interface Carousel {
  index(): number;
  pageCount(): number;
  isScrollable(): boolean;
  isRtl(): boolean;
  step(steps: number): void;
  stepWidth(): number;
  visualTranslate(): number;
  follow(from: number, offset: number, clamp?: boolean): number;
  settle(offset: number, steps: number): void;
  goTo(requested: number, animate?: boolean): void;
  revealCard(cardIndex: number): void;
  pause(reason: string): void;
  resume(reason: string): void;
  renderDots(): void;
  schedule(): void;
}

/**
 * The slider state: 1 / 2 / 4 cards per view, paired steps on tablet, and dots that mirror the active
 * page. When loop clones surround the cards, autoplay, drag and wheel
 * keep moving the same way past the last card and the track then swaps the clone it landed on for
 * the identical real card, so the row never rewinds. With four cards or fewer on desktop nothing
 * overflows, so the interactions below switch off and the row sits left-aligned.
 */
export function createCarousel(
  viewport: HTMLElement,
  track: HTMLElement,
  cards: HTMLElement[],
  dots: HTMLElement,
  twins: Map<HTMLElement, HTMLElement[]> = new Map(),
): Carousel {
  const canAutoplay = !prefersReducedMotion() && !isUniversalEditor();
  const pauses = new Set<string>();
  const count = cards.length;
  const lead = twins.size ? count : 0;
  // real cards plus loop clones, in track order
  const slides = lead
    ? [...cards.map((card) => twins.get(card)![0]!), ...cards, ...cards.map((card) => twins.get(card)![1]!)]
    : cards;
  // slide the track is at, or animating towards
  let position = lead;
  let timer = 0;
  let translate = 0;

  const isScrollable = (): boolean => count > cardsPerView();
  const loops = (): boolean => lead > 0 && isScrollable();
  // The editor keeps single-card offsets so rail selection can target any real card.
  const stride = (): number => (loops() && cardsPerView() === 2 ? 2 : 1);
  const pageCount = (): number => (loops() ? Math.ceil(count / stride()) : Math.max(1, count - cardsPerView() + 1));
  const index = (): number => (((position - lead) % count) + count) % count;
  const pageForCard = (cardIndex: number): number => Math.min(Math.floor(cardIndex / stride()), pageCount() - 1);
  const page = (): number => pageForCard(index());
  const isRtl = (): boolean => getComputedStyle(track).direction === 'rtl';

  // translateX that brings a slide to the leading edge; offsetLeft already mirrors in RTL
  const positionOf = (slideIndex: number): number => {
    const first = slides[0];
    const slide = slides[slideIndex];
    return first && slide ? first.offsetLeft - slide.offsetLeft : 0;
  };

  const stepWidth = (): number => Math.abs(positionOf(lead + stride()) - positionOf(lead)) || viewport.clientWidth;

  function applyTranslate(value: number, animate: boolean): void {
    if (animate) {
      // a full card takes the whole slide; shorter moves take less, so a small settle doesn't crawl
      const share = Math.abs(value - visualTranslate()) / (stepWidth() || 1);
      track.style.setProperty(
        '--featured-highlights-slide-scale',
        String(Math.min(1, Math.max(MIN_SLIDE_SCALE, Math.sqrt(share)))),
      );
    }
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

  // Swaps the clone the track is on for its real twin, keeping any in-flight drag offset; the
  // picture doesn't change because twins share their content and reveal state
  function recenter(): void {
    const target = lead + index();
    if (!loops() || target === position) return;
    // the card under the pointer keeps its zoom across the swap instead of snapping back
    track.classList.add('is-recentering');
    for (let offset = -1; offset <= cardsPerView(); offset += 1) {
      const from = slides[position + offset];
      const to = slides[target + offset];
      to?.classList.toggle('is-hovered', !!from?.classList.contains('is-hovered'));
    }
    // Rapid clicks can queue another wrap before the previous transition has moved.
    // Keep the current frame if shifting a whole set would expose empty track.
    const current = visualTranslate();
    const shifted = current + positionOf(target) - positionOf(position);
    const end = positionOf(slides.length - cardsPerView());
    const fits = shifted >= Math.min(0, end) && shifted <= Math.max(0, end);
    applyTranslate(fits ? shifted : current, false);
    position = target;
    // commit the jump before any following slide animates from it
    track.getBoundingClientRect();
    track.classList.remove('is-recentering');
  }

  // the range of slides that can lead the row: the real cards, or every slide while looping
  const bounds = (): [number, number] => {
    const lastLead = loops() ? slides.length - cardsPerView() : lead + pageCount() - 1;
    return [loops() ? 0 : lead, lastLead];
  };

  // tracks a drag or wheel gesture past either end with Swiper's rubber band, or stops dead there when clamped
  function follow(from: number, offset: number, clamp = false): number {
    const [first, last] = bounds();
    const start = positionOf(first);
    const end = positionOf(last);
    const lower = Math.min(start, end);
    const upper = Math.max(start, end);
    const resist = clamp ? 0 : EDGE_RESISTANCE;
    let next = from + offset;
    if (next > upper) next = upper + (next - upper) * resist;
    if (next < lower) next = lower + (next - lower) * resist;
    applyTranslate(next, false);
    return next;
  }

  function setActive(): void {
    const active = page();
    [...dots.children].forEach((dot, dotIndex) => {
      dot.setAttribute('aria-current', String(dotIndex === active));
    });
  }

  function moveTo(slideIndex: number, animate: boolean): void {
    const [first, last] = bounds();
    position = Math.min(Math.max(slideIndex, first), last);
    applyTranslate(positionOf(position), animate);
    setActive();
    // nothing animates on an instant move, so land straight on the real card
    if (!animate || prefersReducedMotion()) recenter();
    schedule();
  }

  function step(steps: number): void {
    recenter();
    if (!loops()) {
      goTo(page() + steps);
      return;
    }
    const pages = pageCount();
    const requested = page() + steps;
    const target = ((requested % pages) + pages) % pages;
    // An odd tablet set wraps by one card from the last pair to the first.
    const cycle = Math.sign(requested - target) * count;
    moveTo(lead + target * stride() + cycle, true);
  }

  function schedule(): void {
    window.clearTimeout(timer);
    if (!canAutoplay || pauses.size || !isScrollable()) return;
    timer = window.setTimeout(() => step(1), AUTOPLAY_MS);
  }

  function goTo(requested: number, animate = true): void {
    recenter();
    moveTo(lead + stride() * Math.min(Math.max(requested, 0), pageCount() - 1), animate);
  }

  function settle(offset: number, steps: number): void {
    // moving the track towards the start edge (left in LTR) shows the next card
    const forward = isRtl() ? offset > 0 : offset < 0;
    step(forward ? steps : -steps);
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
    const pages = pageCount();
    dots.hidden = pages < 2;
    viewport.classList.toggle('is-draggable', pages > 1 && !isUniversalEditor());
    if (dots.children.length !== pages) {
      dots.replaceChildren(
        ...Array.from({ length: pages }, (_, dotIndex) => {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'featured-highlights-dot';
          dot.dataset.testid = 'featured-highlights-dot';
          dot.setAttribute('aria-label', `Show highlights page ${dotIndex + 1} of ${pages}`);
          return dot;
        }),
      );
    }
    setActive();
  }

  // a slide that ends on a clone hands over to the real card straight away
  track.addEventListener('transitionend', (event) => {
    if (event.target === track && event.propertyName === 'transform') recenter();
  });

  return {
    index: page,
    step,
    pageCount,
    isScrollable,
    isRtl,
    stepWidth,
    visualTranslate,
    follow,
    settle,
    goTo,
    revealCard: (cardIndex) => goTo(pageForCard(cardIndex), false),
    pause,
    resume,
    renderDots,
    schedule,
  };
}
