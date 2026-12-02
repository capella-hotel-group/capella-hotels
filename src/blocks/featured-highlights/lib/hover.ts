export function setupHover(block: HTMLElement, cards: HTMLElement[]): void {
  cards.forEach((card) => {
    const image = card.querySelector('img');
    if (!block.classList.contains('is-animated') || !image) {
      card.classList.add('is-hover-ready');
    } else {
      const onEntranceEnd = (event: TransitionEvent): void => {
        // Image scale settles last, after the clipping mask and card text.
        if (event.target !== image || event.propertyName !== 'scale' || !card.classList.contains('is-revealed')) return;
        card.classList.add('is-hover-ready');
        image.removeEventListener('transitionend', onEntranceEnd);
      };
      image.addEventListener('transitionend', onEntranceEnd);
    }
    card.addEventListener('pointerenter', (event) => {
      card.classList.toggle('is-hovered', event.pointerType === 'mouse');
    });
    card.addEventListener('pointerleave', () => card.classList.remove('is-hovered'));
    card.addEventListener('pointercancel', () => card.classList.remove('is-hovered'));
  });
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', (event) => {
    if (event.matches) cards.forEach((card) => card.classList.add('is-hover-ready'));
  });
}
