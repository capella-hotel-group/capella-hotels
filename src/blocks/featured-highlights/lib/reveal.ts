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
 * just before the image settles. The intro plays once. Sliding a card back into view replays its entrance.
 * The hidden start state only exists under `.is-animated`, so content stays visible without JS.
 */
export function setupReveal(
  block: HTMLElement,
  intro: HTMLElement,
  viewport: HTMLElement,
  cards: HTMLElement[],
  twins: Map<HTMLElement, HTMLElement[]> = new Map(),
): ((slides: HTMLElement[]) => void) | undefined {
  if (prefersReducedMotion() || isUniversalEditor() || !('IntersectionObserver' in window)) return;

  block.classList.add('is-animated');

  const pending = new Set<HTMLElement>([intro, ...cards]);
  // a loop clone entering the viewport reveals its real card, and the other way round
  const sourceOf = new Map<HTMLElement, HTMLElement>();
  twins.forEach((clones, card) => clones.forEach((clone) => sourceOf.set(clone, card)));
  const resolve = (element: HTMLElement): HTMLElement => sourceOf.get(element) ?? element;
  const copies = (card: HTMLElement) => [card, ...(twins.get(card) ?? [])];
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
      revealFirst(entering);
    },
    { threshold: matches(DESKTOP_QUERY) ? DESKTOP_CARD_THRESHOLD : MOBILE_CARD_THRESHOLD },
  );

  function cleanup(): void {
    introObserver.disconnect();
    cardObserver.disconnect();
    window.removeEventListener('scroll', onScroll);
    window.cancelAnimationFrame(scrollFrame);
  }

  // A card's first entrance always waits for the intro, however the card came into view.
  function revealFirst(entering: HTMLElement[]): void {
    if (!entering.length) return;
    if (pending.has(intro)) reveal(intro);
    const lead = Math.max(0, introRevealedAt + INTRO_LEAD_MS - performance.now());
    // the stagger only spans the cards entering together, so a late card never inherits a long delay
    entering.forEach((card, index) => reveal(card, lead + index * CARD_STAGGER_MS));
  }

  function reveal(element: HTMLElement, delay = 0): void {
    const firstReveal = pending.delete(element);
    if (element === intro) {
      introRevealedAt = performance.now();
      introObserver.unobserve(element);
    }
    // twins start in the same frame with the same delay, so swapping one for the other never shows
    copies(element).forEach((target) => {
      if (firstReveal && target !== intro) cardObserver.unobserve(target);
      target.style.setProperty('--featured-highlights-delay', `${Math.round(delay)}ms`);
      target.classList.add('is-revealed');
    });
    if (firstReveal && !pending.size) cleanup();
  }

  const overlaps = (card: HTMLElement, bounds: DOMRect) =>
    copies(card).some((copy) => {
      const rect = copy.getBoundingClientRect();
      return rect.right > bounds.left && rect.left < bounds.right;
    });

  // a fast jump can carry an element past the viewport between two observer samples; anything
  // already above the fold is revealed so it is never left hidden
  function onScroll(): void {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      if (pending.has(intro) && intro.getBoundingClientRect().bottom < 0) reveal(intro);
      const bounds = viewport.getBoundingClientRect();
      if (bounds.bottom >= 0) return;
      cards.filter((card) => pending.has(card) && overlaps(card, bounds)).forEach((card) => reveal(card));
      window.removeEventListener('scroll', onScroll);
    });
  }

  introObserver.observe(intro);
  cards.forEach((card) => copies(card).forEach((target) => cardObserver.observe(target)));
  window.addEventListener('scroll', onScroll, { passive: true });

  // Composited transforms can delay intersection notifications until the slide ends.
  // Start entrances with the track. A drag or a quick reversal may already have
  // exposed a copy of the destination card, so never reset a visible copy.
  return (slides) => {
    const bounds = viewport.getBoundingClientRect();
    const entering = slides.map(resolve).filter((card) => !overlaps(card, bounds));
    const replay = entering.filter((card) => !pending.has(card));
    replay.forEach((card) => copies(card).forEach((copy) => copy.classList.remove('is-revealed', 'is-hover-ready')));
    // Commit all resets in one layout pass before restoring the transition.
    if (replay.length) void viewport.offsetWidth;
    replay.forEach((card) => reveal(card));
    revealFirst(entering.filter((card) => pending.has(card)));
  };
}
