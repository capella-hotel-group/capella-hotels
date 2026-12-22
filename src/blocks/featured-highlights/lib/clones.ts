import { moveInstrumentation } from '@/app/scripts';

export const CLONE_CLASS = 'featured-highlights-card-clone';

// a visual copy for the loop: hidden from assistive tech and stripped of editor instrumentation
function cloneCard(card: HTMLElement): HTMLElement {
  const clone = card.cloneNode(true) as HTMLElement;
  clone.classList.add(CLONE_CLASS);
  clone.setAttribute('aria-hidden', 'true');
  clone.removeAttribute('role');
  [clone, ...clone.querySelectorAll('*')].forEach((element) => {
    moveInstrumentation(element, null);
    element.removeAttribute('data-testid');
    if (element instanceof HTMLElement && element.tabIndex >= 0) element.tabIndex = -1;
  });
  return clone;
}

/**
 * Surrounds the real cards with a full copy of the set on each side, so the track can always
 * slide forward or back and then swap a clone for its identical real card without a visible jump.
 * Returns each real card's twins, which must share its reveal and hover state.
 */
export function createLoopClones(track: HTMLElement, cards: HTMLElement[]): Map<HTMLElement, HTMLElement[]> {
  const twins = new Map<HTMLElement, HTMLElement[]>();
  const before = cards.map(cloneCard);
  const after = cards.map(cloneCard);
  cards.forEach((card, index) => twins.set(card, [before[index]!, after[index]!]));
  track.prepend(...before);
  track.append(...after);
  return twins;
}
