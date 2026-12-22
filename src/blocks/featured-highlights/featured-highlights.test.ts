import decorate from './featured-highlights';

jest.mock(
  '@/app/scripts',
  () => ({
    moveInstrumentation: (source: HTMLElement, target: HTMLElement | null) => {
      [...source.attributes]
        .filter(({ name }) => name.startsWith('data-aue-'))
        .forEach(({ name, value }) => {
          target?.setAttribute(name, value);
          source.removeAttribute(name);
        });
    },
  }),
  { virtual: true },
);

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

const REAL_CARD = '.featured-highlights-card:not(.featured-highlights-card-clone)';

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
    <div><div>guest-privileges</div></div>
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

    expect(block.id).toBe('guest-privileges');
    expect(block.dataset.testid).toBe('featured-highlights');
    expect(block.querySelectorAll('.featured-highlights-intro')).toHaveLength(1);
    expect(block.querySelector('.featured-highlights-eyebrow')).toBeNull();
    expect(block.querySelector('.featured-highlights-title h2')).not.toBeNull();
    expect(block.querySelectorAll(`.featured-highlights-track > ${REAL_CARD}`)).toHaveLength(10);
    // a full set of loop clones on each side, hidden from assistive tech and the test hooks
    const clones = block.querySelectorAll<HTMLElement>('.featured-highlights-card-clone');
    expect(clones).toHaveLength(20);
    expect([...clones].every((clone) => clone.getAttribute('aria-hidden') === 'true' && !clone.dataset.testid)).toBe(
      true,
    );
    const extras = [...block.querySelectorAll(':scope > .featured-highlights-hidden')].filter((row) =>
      row.querySelector('picture'),
    );
    expect(extras).toHaveLength(2);
    expect(block.querySelector('.featured-highlights-card-title')?.getAttribute('aria-level')).toBe('3');
  });

  it('keeps the intro aligned on pages with a legacy Data Test ID row', () => {
    const block = createBlock(4);
    block.firstElementChild!.insertAdjacentHTML('afterend', '<div><div>legacy-id</div></div>');
    decorate(block);

    expect(block.dataset.testid).toBe('featured-highlights');
    expect(block.querySelector('.featured-highlights-eyebrow')?.textContent).toBe('Guest privileges');
  });

  it('turns a paragraph title into an h2 with one block line per paragraph', () => {
    const block = createBlock(4);
    const field = block.querySelector('h2')!.parentElement!;
    field.innerHTML = '<p>WHAT EVERY</p><p>STAY INCLUDES</p>';
    decorate(block);

    const heading = block.querySelector('.featured-highlights-title h2.featured-highlights-title-text');
    expect(heading).not.toBeNull();
    expect(heading?.querySelector('p')).toBeNull();
    expect([...(heading?.children ?? [])].map((line) => [line.tagName, line.className, line.textContent])).toEqual([
      ['SPAN', 'featured-highlights-title-line', 'WHAT EVERY'],
      ['SPAN', 'featured-highlights-title-line', 'STAY INCLUDES'],
    ]);
    expect(block.querySelector('.featured-highlights-title [role="heading"]')).toBeNull();
  });

  it.each([
    { viewport: 'mobile', desktop: false, tablet: false, cards: 4, dots: 4 },
    { viewport: 'tablet', desktop: false, tablet: true, cards: 4, dots: 4 },
    { viewport: 'desktop', desktop: true, tablet: false, cards: 4, dots: 0 },
    { viewport: 'desktop', desktop: true, tablet: false, cards: 3, dots: 0 },
    { viewport: 'desktop', desktop: true, tablet: false, cards: 7, dots: 7 },
  ])('renders navigation on $viewport with $cards cards', ({ desktop, tablet, cards, dots }) => {
    media.desktop = desktop;
    media.tablet = tablet;
    const block = createBlock(cards);
    decorate(block);

    const pagination = block.querySelector<HTMLElement>('.featured-highlights-dots')!;
    expect(block.querySelector<HTMLElement>('.featured-highlights-arrows')!.hidden).toBe(dots < 2);
    expect(pagination.hidden).toBe(dots < 2);
    if (dots > 1) {
      expect(pagination.querySelectorAll('.featured-highlights-dot')).toHaveLength(dots);
      expect(pagination.firstElementChild?.getAttribute('aria-current')).toBe('true');
    }
  });

  it.each([5, 7])('takes the shorter route between dots with %i cards', (count) => {
    media.desktop = true;
    const block = createBlock(count);
    decorate(block);
    block.querySelectorAll<HTMLElement>('.featured-highlights-card').forEach((card, index) => {
      Object.defineProperty(card, 'offsetLeft', { value: index * 300 });
    });
    const dots = block.querySelectorAll<HTMLButtonElement>('.featured-highlights-dot');
    const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
    const jump = (index: number, slide: number) => {
      dots[index]!.click();
      expect(dots[index]!.getAttribute('aria-current')).toBe('true');
      expect(track.style.transform).toBe(`translate3d(-${slide * 300}px, 0, 0)`);
      track.dispatchEvent(Object.assign(new Event('transitionend'), { propertyName: 'transform' }));
    };

    jump(count - 1, count - 1);
    jump(0, count * 2);
    jump(2, count + 2);
    jump(0, count);
    jump(count - 2, count - 2);
  });

  it.each([4, 5])('advances one card and wraps both ways on tablet with %i cards', (count) => {
    media.tablet = true;
    media.reducedMotion = true;
    const block = createBlock(count);
    decorate(block);
    block.querySelectorAll<HTMLElement>('.featured-highlights-card').forEach((card, index) => {
      Object.defineProperty(card, 'offsetLeft', { value: index * 300 });
    });
    const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
    const click = (name: string): void =>
      block.querySelector<HTMLButtonElement>(`[data-testid="featured-highlights-${name}"]`)!.click();
    click('next');
    expect(track.style.transform).toContain(`${-(count + 1) * 300}px`);
    click('previous');
    click('previous');
    expect(block.querySelector('.featured-highlights-dot:last-child')?.getAttribute('aria-current')).toBe('true');
    click('next');
    expect(track.style.transform).toContain(`${-count * 300}px`);
  });

  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
  ])('keeps focused tablet card %i visible on page %i', (cardIndex, pageIndex) => {
    media.tablet = true;
    const block = createBlock(5);
    const link = document.createElement('a');
    link.href = '#details';
    block.querySelectorAll('picture')[cardIndex]!.parentElement!.append(link);
    decorate(block);
    block.querySelectorAll<HTMLElement>('.featured-highlights-card').forEach((card, index) => {
      Object.defineProperty(card, 'offsetLeft', { value: index * 300 });
    });
    expect(block.querySelector('.featured-highlights-card-clone a[tabindex="-1"]')).not.toBeNull();
    link.focus();

    const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
    expect(track.style.transform).toBe(`translate3d(-${(5 + pageIndex) * 300}px, 0, 0)`);
    expect(block.querySelectorAll('.featured-highlights-dot')[pageIndex]?.getAttribute('aria-current')).toBe('true');
  });

  it('keeps the tablet track in view when rapid clicks cross the loop twice before paint', () => {
    media.tablet = true;
    const block = createBlock(5);
    decorate(block);
    block.querySelectorAll<HTMLElement>('.featured-highlights-card').forEach((card, index) => {
      Object.defineProperty(card, 'offsetLeft', { value: index * 300 });
    });
    const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
    const next = block.querySelector<HTMLButtonElement>('.featured-highlights-next')!;
    const frames: string[] = [];
    const measure = track.getBoundingClientRect.bind(track);
    track.getBoundingClientRect = () => {
      frames.push(track.style.transform);
      return measure();
    };
    // No paint between clicks. The computed transform stays on the last committed frame.
    const original = Object.getOwnPropertyDescriptor(window, 'DOMMatrixReadOnly');
    Object.defineProperty(window, 'DOMMatrixReadOnly', {
      configurable: true,
      value: class {
        m41 = frames.length ? 0 : -1500;
      },
    });
    try {
      for (let i = 0; i < 12; i += 1) next.click();
      expect(frames).toEqual(['', '']);
      expect(track.style.transform).toBe('translate3d(-2100px, 0, 0)');
    } finally {
      if (original) Object.defineProperty(window, 'DOMMatrixReadOnly', original);
      else Reflect.deleteProperty(window, 'DOMMatrixReadOnly');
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

    const cards = [...block.querySelectorAll<HTMLElement>(REAL_CARD)];
    const clones = [...block.querySelectorAll<HTMLElement>('.featured-highlights-card-clone')];
    jest.spyOn(performance, 'now').mockReturnValue(1000);
    // the trailing clone of card 1 entering reveals card 1 itself
    intersect(cardObserver!, [clones[5]!, cards[0]!]);

    expect(block.querySelector('.featured-highlights-intro')?.classList.contains('is-revealed')).toBe(true);
    expect(cards[0]!.style.getPropertyValue('--featured-highlights-delay')).toBe('300ms');
    expect(cards[1]!.style.getPropertyValue('--featured-highlights-delay')).toBe('380ms');
    // twins reveal in the same frame with the same delay, so a loop swap is invisible
    expect(clones[1]!.classList.contains('is-revealed')).toBe(true);
    expect(clones[1]!.style.getPropertyValue('--featured-highlights-delay')).toBe('380ms');

    // a card arriving later (e.g. the next mobile slide) starts without an inherited delay
    jest.spyOn(performance, 'now').mockReturnValue(5000);
    intersect(cardObserver!, [cards[2]!]);
    expect(cards[2]!.style.getPropertyValue('--featured-highlights-delay')).toBe('0ms');
    expect(cards[3]!.classList.contains('is-revealed')).toBe(false);
  });

  it('starts the incoming card entrance on Next and autoplay before intersection is reported', () => {
    jest.useFakeTimers();
    try {
      media.tablet = true;
      const block = createBlock(3);
      decorate(block);
      const cards = [...block.querySelectorAll<HTMLElement>(REAL_CARD)];
      intersect(observers[1]!, cards.slice(0, 2));
      intersect(observers[2]!, [block.querySelector('.featured-highlights-viewport')!]);
      block.querySelector<HTMLButtonElement>('.featured-highlights-next')!.click();
      expect(cards[2]!.classList.contains('is-revealed')).toBe(true);
      const reset = jest.spyOn(cards[0]!.classList, 'remove');
      jest.advanceTimersByTime(5000);
      expect(reset).toHaveBeenCalledWith('is-revealed', 'is-hover-ready');
      expect(cards[0]!.classList.contains('is-revealed')).toBe(true);
      expect(block.querySelector('.featured-highlights-card-clone')!.classList.contains('is-revealed')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the intro first when the track brings in a card that has not been revealed yet', () => {
    media.tablet = true;
    const block = createBlock(3);
    decorate(block);
    const intro = block.querySelector<HTMLElement>('.featured-highlights-intro')!;
    const incoming = block.querySelectorAll<HTMLElement>(REAL_CARD)[2]!;
    block.querySelector<HTMLButtonElement>('.featured-highlights-next')!.click();
    expect(intro.classList.contains('is-revealed')).toBe(true);
    expect(incoming.classList.contains('is-revealed')).toBe(true);
    expect(incoming.style.getPropertyValue('--featured-highlights-delay')).toBe('300ms');
  });

  it('replays previously seen intermediate cards in travel order on a dot jump', () => {
    const block = createBlock(7);
    decorate(block);
    const cards = [...block.querySelectorAll<HTMLElement>(REAL_CARD)];
    const dots = block.querySelectorAll<HTMLButtonElement>('.featured-highlights-dot');
    intersect(observers[1]!, cards);
    const resets: number[] = [];
    cards.forEach((card, index) => {
      const remove = card.classList.remove.bind(card.classList);
      jest.spyOn(card.classList, 'remove').mockImplementation((...tokens) => {
        if (tokens.includes('is-revealed')) resets.push(index);
        remove(...tokens);
      });
    });

    dots[3]!.click();
    expect(resets).toEqual([1, 2, 3]);
    dots[0]!.click();
    expect(resets).toEqual([1, 2, 3, 2, 1, 0]);
    dots[6]!.click();
    expect(resets).toEqual([1, 2, 3, 2, 1, 0, 6]);
  });

  it('keeps an exposed loop copy visible when reversing before the slide settles', () => {
    const block = createBlock(3);
    decorate(block);
    const first = block.querySelector<HTMLElement>(REAL_CARD)!;
    const twin = block.querySelectorAll<HTMLElement>('.featured-highlights-card-clone')[3]!;
    const viewport = block.querySelector<HTMLElement>('.featured-highlights-viewport')!;
    jest.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ left: 24, right: 369 } as DOMRect);
    jest.spyOn(twin, 'getBoundingClientRect').mockReturnValue({ left: -200, right: 145 } as DOMRect);
    intersect(observers[1]!, [twin]);
    const reset = jest.spyOn(first.classList, 'remove');
    block.querySelector<HTMLButtonElement>('.featured-highlights-next')!.click();
    block.querySelector<HTMLButtonElement>('.featured-highlights-previous')!.click();
    expect(reset).not.toHaveBeenCalled();
    expect(twin.classList.contains('is-revealed')).toBe(true);
  });

  it('leaves every element visible when reduced motion is requested', () => {
    media.reducedMotion = true;
    const block = createBlock(4);
    decorate(block);

    expect(block.classList.contains('is-animated')).toBe(false);
  });

  describe('card hover', () => {
    function pointer(card: Element, type: string, pointerType: string): void {
      const event = new Event(type);
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      card.dispatchEvent(event);
    }

    function finishScale(image: Element): void {
      const event = new Event('transitionend', { bubbles: true });
      Object.defineProperty(event, 'propertyName', { value: 'scale' });
      image.dispatchEvent(event);
    }

    it('waits for each image entrance to finish before enabling its independent hover layer', () => {
      const block = createBlock(2);
      const image = block.querySelector('img')!;
      image.dataset.aueProp = 'image';
      decorate(block);
      const cards = [...block.querySelectorAll(REAL_CARD)];
      pointer(cards[0]!, 'pointerenter', 'mouse');
      expect(cards[0]!.classList.contains('is-hovered')).toBe(true);
      expect(cards[0]!.classList.contains('is-hover-ready')).toBe(false);

      intersect(observers[1]!, [cards[0]!]);
      finishScale(image);
      expect(cards[0]!.classList.contains('is-hover-ready')).toBe(true);
      expect(cards[1]!.classList.contains('is-hover-ready')).toBe(false);
      expect(cards[0]!.querySelector('.featured-highlights-card-zoom img')).toBe(image);
      expect(image.dataset.aueProp).toBe('image');
      pointer(cards[0]!, 'pointerleave', 'mouse');
      expect(cards[0]!.classList.contains('is-hovered')).toBe(false);
    });

    it('ignores touch hover and enables mouse hover when there is no entrance animation', () => {
      delete (window as Partial<Window>).IntersectionObserver;
      const block = createBlock(1);
      decorate(block);
      const card = block.querySelector(REAL_CARD)!;
      expect(card.classList.contains('is-hover-ready')).toBe(true);
      pointer(card, 'pointerenter', 'touch');
      expect(card.classList.contains('is-hovered')).toBe(false);
      pointer(card, 'pointerenter', 'mouse');
      expect(card.classList.contains('is-hovered')).toBe(true);
    });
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
      const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
      if (rtl) track.style.direction = 'rtl';
      // re-measure now that the cards have a layout
      track.dispatchEvent(Object.assign(new Event('transitionend'), { propertyName: 'transform' }));
      block.querySelector<HTMLElement>('.featured-highlights-dot')!.click();
      return block;
    }

    // track offset relative to the first real card, which sits after four leading clones
    function translateX(block: HTMLElement): number {
      const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
      const raw = Number(/translate3d\((-?[\d.]+)px/.exec(track.style.transform)?.[1] ?? 0);
      return raw + (track.style.direction === 'rtl' ? -1200 : 1200);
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

    it('replays a seen card as it crosses the edge, before the wheel settles', () => {
      const block = mobileCarousel();
      const viewport = block.querySelector<HTMLElement>('.featured-highlights-viewport')!;
      const incoming = block.querySelectorAll<HTMLElement>(REAL_CARD)[1]!;
      intersect(observers[1]!, [incoming]);
      const reset = jest.spyOn(incoming.classList, 'remove');
      jest.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 276 } as DOMRect);
      jest.spyOn(incoming, 'getBoundingClientRect').mockImplementation(() => {
        const left = 300 + translateX(block);
        return { left, right: left + 276 } as DOMRect;
      });

      wheel(block, { deltaX: 20 });
      expect(reset).not.toHaveBeenCalled();
      wheel(block, { deltaX: 20 });
      expect(reset).toHaveBeenCalledTimes(1);
      expect(activeDot(block)).toBe(0);
      wheel(block, { deltaX: 20 });
      settle();
      expect(activeDot(block)).toBe(1);
      expect(reset).toHaveBeenCalledTimes(1);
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

    it('scales the slide duration with the distance, so a small settle does not crawl', () => {
      const scale = (block: HTMLElement): number =>
        Number(
          block
            .querySelector<HTMLElement>('.featured-highlights-track')!
            .style.getPropertyValue('--featured-highlights-slide-scale'),
        );

      const block = mobileCarousel();
      wheel(block, { deltaX: 120 });
      expect(scale(block)).toBe(1);

      wheel(block, { deltaX: 20 });
      settle();
      expect(scale(block)).toBeCloseTo(0.4);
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

    const landOnTwin = (block: HTMLElement): void => {
      const track = block.querySelector<HTMLElement>('.featured-highlights-track')!;
      track.dispatchEvent(Object.assign(new Event('transitionend'), { propertyName: 'transform' }));
    };

    it('glides back past the first card onto the last, then swaps the clone for the real card', () => {
      const block = mobileCarousel();
      [-40, -40, -20].forEach((deltaX) => wheel(block, { deltaX }));
      expect(translateX(block)).toBe(100);

      settle();
      expect(activeDot(block)).toBe(3);
      expect(translateX(block)).toBe(300);

      landOnTwin(block);
      expect(translateX(block)).toBe(-900);
      expect(block.querySelector<HTMLElement>('.featured-highlights-track')!.style.transition).toBe('none');
      expect(activeDot(block)).toBe(3);
    });

    it('keeps going forward past the last card instead of stopping', () => {
      const block = mobileCarousel();
      Array.from({ length: 40 }, () => 40).forEach((deltaX) => wheel(block, { deltaX }));
      expect(translateX(block)).toBe(-1600);

      settle();
      expect(activeDot(block)).toBe(1);
      expect(translateX(block)).toBe(-1500);

      landOnTwin(block);
      expect(translateX(block)).toBe(-300);
    });

    it('autoplays forward from the last card onto the first instead of rewinding', () => {
      const block = mobileCarousel();
      intersect(observers[2]!, [block.querySelector('.featured-highlights-viewport')!]);
      jest.advanceTimersByTime(5000 * 3);
      expect(activeDot(block)).toBe(3);
      expect(translateX(block)).toBe(-900);

      jest.advanceTimersByTime(5000);
      expect(activeDot(block)).toBe(0);
      expect(translateX(block)).toBe(-1200);

      landOnTwin(block);
      expect(translateX(block)).toBe(0);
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
