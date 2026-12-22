import { createCarousel } from './carousel-state';
import type { Carousel } from './carousel-state';
import { bindDrag, bindWheel } from './gestures';
import { DESKTOP_QUERY, TABLET_QUERY } from './media';

function bindArrows(viewport: HTMLElement, carousel: Carousel): HTMLElement {
  const arrows = document.createElement('div');
  arrows.className = 'featured-highlights-arrows';
  for (const direction of ['previous', 'next']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `featured-highlights-arrow featured-highlights-${direction}`;
    button.dataset.testid = `featured-highlights-${direction}`;
    button.setAttribute('aria-label', direction === 'previous' ? 'Previous highlights' : 'Next highlights');
    button.addEventListener('click', () => carousel.step(direction === 'previous' ? -1 : 1));
    arrows.append(button);
  }
  viewport.after(arrows);
  return arrows;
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
function bindRelayout(viewport: HTMLElement, carousel: Carousel, arrows: HTMLElement): void {
  let width = 0;
  const relayout = (): void => {
    width = viewport.clientWidth;
    arrows.hidden = !carousel.isScrollable();
    carousel.renderDots();
    carousel.goTo(carousel.index(), false);
  };
  relayout();
  if ('ResizeObserver' in window) {
    // Font and caption height changes must not interrupt a slide in progress.
    new ResizeObserver(() => {
      if (viewport.clientWidth !== width) window.requestAnimationFrame(relayout);
    }).observe(viewport);
  }
  [DESKTOP_QUERY, TABLET_QUERY].forEach((query) => {
    window.matchMedia?.(query).addEventListener?.('change', relayout);
  });
}

// selecting a card in the editor rail, or editing it inline, slides it into view
function bindEditorReveal(block: HTMLElement, cards: HTMLElement[], carousel: Carousel): void {
  const revealFromEvent = (event: Event): void => {
    const card = (event.target as Element | null)?.closest?.('.featured-highlights-card');
    const cardIndex = card ? cards.indexOf(card as HTMLElement) : -1;
    if (cardIndex >= 0) carousel.revealCard(cardIndex);
  };
  block.addEventListener('aue:ui-select', revealFromEvent);
  block.addEventListener('focusin', revealFromEvent);
}

export function setupCarousel(
  block: HTMLElement,
  viewport: HTMLElement,
  track: HTMLElement,
  cards: HTMLElement[],
  dots: HTMLElement,
  twins?: Map<HTMLElement, HTMLElement[]>,
  onEnter?: (slides: HTMLElement[]) => void,
): void {
  const carousel = createCarousel(viewport, track, cards, dots, twins, onEnter);
  bindDots(dots, carousel);
  bindDrag(viewport, carousel);
  bindWheel(viewport, carousel);
  bindAutoplayPauses(block, viewport, carousel);
  const arrows = bindArrows(viewport, carousel);
  bindRelayout(viewport, carousel, arrows);
  bindEditorReveal(block, cards, carousel);
}
