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

  describe('mousewheel control', () => {
    function wheel(block: HTMLElement, init: WheelEventInit): WheelEvent {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
      block.querySelector('.featured-highlights-viewport')!.dispatchEvent(event);
      return event;
    }

    function activeDot(block: HTMLElement): number {
      return [...block.querySelectorAll('.featured-highlights-dot')].findIndex(
        (dot) => dot.getAttribute('aria-current') === 'true',
      );
    }

    function mobileCarousel(rtl = false): HTMLElement {
      const block = createBlock(4);
      decorate(block);
      // jsdom has no layout: give the cards a 300px pitch (mirrored in RTL)
      block.querySelectorAll<HTMLElement>('.featured-highlights-card').forEach((card, index) => {
        Object.defineProperty(card, 'offsetLeft', { configurable: true, value: (rtl ? -index : index) * 300 });
      });
      if (rtl) block.querySelector<HTMLElement>('.featured-highlights-track')!.style.direction = 'rtl';
      return block;
    }

    function translateX(block: HTMLElement): number {
      const transform = block.querySelector<HTMLElement>('.featured-highlights-track')!.style.transform;
      return Number(/translate3d\((-?[\d.]+)px/.exec(transform)?.[1] ?? 0);
    }

    const settle = (): void => {
      jest.advanceTimersByTime(200);
    };

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('follows a horizontal swipe 1:1, then snaps to the next card once the wheel falls silent', () => {
      const block = mobileCarousel();
      const events = [20, 20, 20].map((deltaX) => wheel(block, { deltaX }));

      expect(events.every((event) => event.defaultPrevented)).toBe(true);
      expect(translateX(block)).toBe(-60);
      expect(block.querySelector<HTMLElement>('.featured-highlights-track')!.style.transition).toBe('none');
      expect(activeDot(block)).toBe(0);

      settle();
      expect(activeDot(block)).toBe(1);
      expect(translateX(block)).toBe(-300);
    });

    it('leaves vertical scrolling to the page', () => {
      const block = mobileCarousel();
      const event = wheel(block, { deltaY: 120 });
      settle();

      expect(event.defaultPrevented).toBe(false);
      expect(translateX(block)).toBe(0);
      expect(activeDot(block)).toBe(0);
    });

    it('treats Shift + vertical wheel as horizontal', () => {
      const block = mobileCarousel();
      [20, 20, 20].forEach((deltaY) => wheel(block, { deltaY, shiftKey: true }));
      settle();

      expect(activeDot(block)).toBe(1);
    });

    it('springs back when the swipe is too short to commit', () => {
      const block = mobileCarousel();
      wheel(block, { deltaX: 20 });
      expect(translateX(block)).toBe(-20);

      settle();
      expect(activeDot(block)).toBe(0);
      expect(translateX(block)).toBe(0);
    });

    it('keeps gliding through trackpad momentum and a follow-up swipe instead of swallowing them', () => {
      const block = mobileCarousel();
      [30, 60, 90, 60, 30].forEach((deltaX) => wheel(block, { deltaX }));
      jest.advanceTimersByTime(50);
      [20, 15, 10].forEach((deltaX) => wheel(block, { deltaX }));
      jest.advanceTimersByTime(50);
      [60, 90, 90, 60].forEach((deltaX) => wheel(block, { deltaX }));
      expect(translateX(block)).toBe(-615);

      settle();
      expect(activeDot(block)).toBe(2);
      expect(translateX(block)).toBe(-600);
    });

    it('stops at the first card instead of overshooting, and responds at once when reversed', () => {
      const block = mobileCarousel();
      const events = [-40, -40, -20].map((deltaX) => wheel(block, { deltaX }));

      expect(events.every((event) => event.defaultPrevented)).toBe(true);
      expect(translateX(block)).toBe(0);

      wheel(block, { deltaX: 20 });
      expect(translateX(block)).toBe(-20);

      settle();
      expect(activeDot(block)).toBe(0);
      expect(translateX(block)).toBe(0);
    });

    it('stops at the last card instead of overshooting', () => {
      const block = mobileCarousel();
      [40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40].forEach(
        (deltaX) => wheel(block, { deltaX }),
      );
      expect(translateX(block)).toBe(-900);

      settle();
      expect(activeDot(block)).toBe(3);
      expect(translateX(block)).toBe(-900);
    });

    it('slides one card per notch of a line-based mouse wheel', () => {
      const block = mobileCarousel();
      wheel(block, { deltaX: 3, deltaMode: 1 });
      expect(activeDot(block)).toBe(1);
      expect(translateX(block)).toBe(-300);
      expect(block.querySelector<HTMLElement>('.featured-highlights-track')!.style.transition).toBe('');

      wheel(block, { deltaX: 3, deltaMode: 1 });
      expect(activeDot(block)).toBe(2);
    });

    it('slides one card per large pixel notch instead of jumping the track', () => {
      const block = mobileCarousel();
      wheel(block, { deltaY: 120, shiftKey: true });

      expect(activeDot(block)).toBe(1);
      expect(translateX(block)).toBe(-300);
    });

    it('reverses the direction in RTL', () => {
      const block = mobileCarousel(true);
      [-20, -20, -20].forEach((deltaX) => wheel(block, { deltaX }));
      expect(translateX(block)).toBe(60);

      settle();
      expect(activeDot(block)).toBe(1);
      expect(translateX(block)).toBe(300);
    });

    it('does nothing when every card already fits', () => {
      media.desktop = true;
      const block = createBlock(4);
      decorate(block);
      const event = wheel(block, { deltaX: 60 });

      expect(event.defaultPrevented).toBe(false);
    });
  });
});
