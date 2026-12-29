import { createCardCarousel } from './card-carousel';

function cards(count: number): HTMLElement[] {
  return Array.from({ length: count }, () => document.createElement('div'));
}

describe('createCardCarousel', () => {
  it('moves the cards into a labelled list with block-prefixed arrows', () => {
    const items = cards(2);
    const root = createCardCarousel(items, { testId: 'menu-v2', label: 'Menus' });

    expect(root.className).toBe('card-carousel');
    expect(root.getAttribute('aria-label')).toBe('Menus');
    const track = root.querySelector('.card-carousel-track');
    expect([...track!.children]).toEqual(items);
    expect(items.every((item) => item.getAttribute('role') === 'listitem')).toBe(true);
    expect(root.querySelector('[data-testid="menu-v2-previous"]')?.classList).toContain('card-carousel-arrow-previous');
    expect(root.querySelector('[data-testid="menu-v2-next"]')?.classList).toContain('card-carousel-arrow-next');
  });

  it('adds no arrows when there are no cards', () => {
    const root = createCardCarousel([], { testId: 'menu-v2' });

    expect(root.querySelector('.card-carousel-track')).not.toBeNull();
    expect(root.querySelector('.card-carousel-arrow')).toBeNull();
  });
});
