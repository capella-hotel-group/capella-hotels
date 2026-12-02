import { isUniversalEditor } from '@/utils/env';
import { matches, prefersReducedMotion, DESKTOP_QUERY } from './media';

// motion tokens (CAP-135); the durations themselves live in the stylesheet
const CARD_STAGGER_MS = 80;

// cards revealed together with the intro wait this long, so the intro always leads
const INTRO_LEAD_MS = 300;

const INTRO_THRESHOLD = 0.2;

const DESKTOP_CARD_THRESHOLD = 0.15;

const MOBILE_CARD_THRESHOLD = 0.2;

/**
 * Scroll-triggered entrance: intro first, then each card's clip reveal with its copy fading in
 * just before the image settles. Plays once per page load and never resets on scroll back.
 * The hidden start state only exists under `.is-animated`, so content stays visible without JS.
 */
export function setupReveal(
  block: HTMLElement,
  intro: HTMLElement,
  cards: HTMLElement[],
  twins: Map<HTMLElement, HTMLElement[]> = new Map(),
): void {
  if (prefersReducedMotion() || isUniversalEditor() || !('IntersectionObserver' in window)) return;

  block.classList.add('is-animated');

  const pending = new Set<HTMLElement>([intro, ...cards]);
  // a loop clone entering the viewport reveals its real card, and the other way round
  const sourceOf = new Map<HTMLElement, HTMLElement>();
  twins.forEach((clones, card) => clones.forEach((clone) => sourceOf.set(clone, card)));
  const resolve = (element: HTMLElement): HTMLElement => sourceOf.get(element) ?? element;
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
        .filter((entry) => entry.isIntersecting)
        .map((entry) => resolve(entry.target as HTMLElement))
        .filter((card, index, list) => pending.has(card) && list.indexOf(card) === index)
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
    }
    // twins start in the same frame with the same delay, so swapping one for the other never shows
    [element, ...(twins.get(element) ?? [])].forEach((target) => {
      if (target !== intro) cardObserver.unobserve(target);
      target.style.setProperty('--featured-highlights-delay', `${Math.round(delay)}ms`);
      target.classList.add('is-revealed');
    });
    if (!pending.size) cleanup();
  }

  // a fast jump can carry an element past the viewport between two observer samples; anything
  // already above the fold is revealed so it is never left hidden
  function onScroll(): void {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      [...pending]
        .filter((element) =>
          [element, ...(twins.get(element) ?? [])].some((target) => target.getBoundingClientRect().bottom < 0),
        )
        .forEach((element) => reveal(element));
    });
  }

  introObserver.observe(intro);
  cards.forEach((card) => [card, ...(twins.get(card) ?? [])].forEach((target) => cardObserver.observe(target)));
  window.addEventListener('scroll', onScroll, { passive: true });
}
