import decorate from './featured-highlights';

jest.mock('@/utils/env', () => ({
  isUniversalEditor: () => false,
}));

type ObserverRecord = { callback: IntersectionObserverCallback; options?: IntersectionObserverInit };

let observers: ObserverRecord[] = [];
let media: { desktop: boolean; tablet: boolean; reducedMotion: boolean };

class MockIntersectionObserver {
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    observers.push({ callback, options });
  }

  observe(): void {}

  unobserve(): void {}

  disconnect(): void {}
}

function intersect(record: ObserverRecord, targets: Element[]): void {
  const entries = targets.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry);
  record.callback(entries, {} as IntersectionObserver);
}

function createBlock(cardCount: number, eyebrow = 'Guest privileges'): HTMLElement {
  const cards = Array.from(
    { length: cardCount },
    (_, index) => `
      <div>
        <div><picture><img src="/card-${index}.jpg" alt="Card ${index}"></picture></div>
        <div><p>Card ${index}</p></div>
        <div><p>Description ${index}</p></div>
      </div>`,
  ).join('');
  const block = document.createElement('div');
  block.className = 'featured-highlights';
  block.innerHTML = `
    <div><div></div></div>
    <div><div></div></div>
    <div><div><p>${eyebrow}</p></div></div>
    <div><div><h2>What every<br>stay includes</h2></div></div>
    <div><div><p>Every stay comes with a Culturist.</p></div></div>
    ${cards}`;
  document.body.append(block);
  return block;
}

describe('featured-highlights', () => {
  beforeEach(() => {
    observers = [];
    media = { desktop: false, tablet: false, reducedMotion: false };
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: MockIntersectionObserver,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: jest.fn((query: string) => ({
        matches:
          (query.includes('1200px') && media.desktop) ||
          (query.includes('768px') && (media.tablet || media.desktop)) ||
          (query.includes('reduced-motion') && media.reducedMotion),
        addEventListener: jest.fn(),
      })),
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('builds the intro and caps the cards at ten, keeping extras in the DOM', () => {
    const block = createBlock(12, '');
    decorate(block);
    decorate(block);

    expect(block.querySelectorAll('.featured-highlights-intro')).toHaveLength(1);
    expect(block.querySelector('.featured-highlights-eyebrow')).toBeNull();
    expect(block.querySelector('.featured-highlights-title h2')).not.toBeNull();
    expect(block.querySelectorAll('.featured-highlights-track > .featured-highlights-card')).toHaveLength(10);
    const extras = [...block.querySelectorAll(':scope > .featured-highlights-hidden')].filter((row) =>
      row.querySelector('picture'),
    );
    expect(extras).toHaveLength(2);
    expect(block.querySelector('.featured-highlights-card-title')?.getAttribute('aria-level')).toBe('3');
  });

  it.each([
    { viewport: 'mobile', desktop: false, tablet: false, cards: 4, dots: 4 },
    { viewport: 'tablet', desktop: false, tablet: true, cards: 4, dots: 3 },
    { viewport: 'desktop', desktop: true, tablet: false, cards: 4, dots: 0 },
    { viewport: 'desktop', desktop: true, tablet: false, cards: 3, dots: 0 },
    { viewport: 'desktop', desktop: true, tablet: false, cards: 7, dots: 4 },
  ])('steps one card at a time on $viewport with $cards cards', ({ desktop, tablet, cards, dots }) => {
    media.desktop = desktop;
    media.tablet = tablet;
    const block = createBlock(cards);
    decorate(block);

    const pagination = block.querySelector<HTMLElement>('.featured-highlights-dots')!;
    expect(pagination.hidden).toBe(dots < 2);
    if (dots > 1) {
      expect(pagination.querySelectorAll('.featured-highlights-dot')).toHaveLength(dots);
      expect(pagination.firstElementChild?.getAttribute('aria-current')).toBe('true');
    }
  });

  it('reveals the intro first and staggers only the cards entering together', () => {
    media.desktop = true;
    const block = createBlock(4);
    decorate(block);

    expect(block.classList.contains('is-animated')).toBe(true);
    const [introObserver, cardObserver] = observers;
    expect(introObserver!.options?.threshold).toBe(0.2);
    expect(cardObserver!.options?.threshold).toBe(0.15);

    const cards = [...block.querySelectorAll<HTMLElement>('.featured-highlights-card')];
    jest.spyOn(performance, 'now').mockReturnValue(1000);
    intersect(cardObserver!, [cards[1]!, cards[0]!]);

    expect(block.querySelector('.featured-highlights-intro')?.classList.contains('is-revealed')).toBe(true);
    expect(cards[0]!.style.getPropertyValue('--featured-highlights-delay')).toBe('300ms');
    expect(cards[1]!.style.getPropertyValue('--featured-highlights-delay')).toBe('380ms');

    // a card arriving later (e.g. the next mobile slide) starts without an inherited delay
    jest.spyOn(performance, 'now').mockReturnValue(5000);
    intersect(cardObserver!, [cards[2]!]);
    expect(cards[2]!.style.getPropertyValue('--featured-highlights-delay')).toBe('0ms');
    expect(cards[3]!.classList.contains('is-revealed')).toBe(false);
  });

  it('leaves every element visible when reduced motion is requested', () => {
    media.reducedMotion = true;
    const block = createBlock(4);
    decorate(block);

    expect(block.classList.contains('is-animated')).toBe(false);
  });
});
