import decorate from './destination-cards';

jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: () => {} }));
jest.mock('@/utils/env.js', () => ({ isUniversalEditor: () => false }));

type ObserverRecord = {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  disconnected: boolean;
};

let observers: ObserverRecord[] = [];
let media: { desktop: boolean; tablet: boolean; reducedMotion: boolean };

class MockIntersectionObserver {
  private readonly record: ObserverRecord;

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.record = { callback, options, disconnected: false };
    observers.push(this.record);
  }

  observe(): void {}

  disconnect(): void {
    this.record.disconnected = true;
  }
}

function fire(record: ObserverRecord, isIntersecting: boolean, bottom = 100): void {
  const entry = { isIntersecting, boundingClientRect: { bottom } } as IntersectionObserverEntry;
  record.callback([entry], {} as IntersectionObserver);
}

function createBlock(cardCount: number): HTMLElement {
  const cards = Array.from(
    { length: cardCount },
    (_, index) => `
      <div>
        <div><p>Place ${index}</p></div>
        <div><p>Title ${index}</p></div>
        <div><picture><img src="/card-${index}.jpg" alt=""></picture></div>
        <div></div>
        <div><p>Discover ${index}</p></div>
        <div><p><a href="/place-${index}">/place-${index}</a></p></div>
        <div><p>false</p></div>
        <div><p>true</p></div>
      </div>`,
  ).join('');
  const block = document.createElement('div');
  block.className = 'destination-cards';
  block.innerHTML = `<div><div><h2>Follow your curiosity</h2></div></div>${cards}`;
  document.body.append(block);
  return block;
}

const slots = (block: HTMLElement): string[] =>
  [...block.querySelectorAll<HTMLElement>('.destination-cards-item')].map((item) => item.dataset.entranceSlot ?? '-');

const cardObserver = (): ObserverRecord => observers.find((record) => record.options?.threshold === 0)!;
const introObserver = (): ObserverRecord => observers.find((record) => record.options?.threshold === 0.2)!;

describe('destination-cards entrance', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    observers = [];
    media = { desktop: true, tablet: true, reducedMotion: false };
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: MockIntersectionObserver,
    });
    Object.defineProperty(window, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: class {
        observe(): void {}
      },
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: jest.fn((query: string) => ({
        matches:
          (query.includes('1200px') && media.desktop) ||
          (query.includes('width < 768px') && !media.tablet) ||
          (query.includes('reduced-motion') && media.reducedMotion),
      })),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    document.body.replaceChildren();
  });

  it.each([
    { viewport: 'desktop', desktop: true, tablet: true },
    { viewport: 'tablet', desktop: false, tablet: true },
  ])('triggers the $viewport entrance once the cards reach 85% of the viewport', ({ desktop, tablet }) => {
    media.desktop = desktop;
    media.tablet = tablet;
    const block = decorate(createBlock(4));

    expect(cardObserver().options?.rootMargin).toBe('0px 0px -15% 0px');
    expect(block.classList.contains('destination-cards-animate')).toBe(true);
    expect(slots(block)).toEqual(['left', 'center', 'right', '-']);
  });

  it('keeps the mobile trigger and slots unchanged', () => {
    media.desktop = false;
    media.tablet = false;
    const block = decorate(createBlock(4));

    expect(cardObserver().options?.rootMargin).toBe('0px 0px -5% 0px');
    expect(slots(block)).toEqual(['center', 'center', '-', '-']);
  });

  it('plays once, then settles every card into its final position', () => {
    const block = decorate(createBlock(3));
    const items = [...block.querySelectorAll<HTMLElement>('.destination-cards-item')];

    fire(cardObserver(), true);
    expect(cardObserver().disconnected).toBe(true);
    jest.advanceTimersByTime(16);
    expect(items.every((item) => item.classList.contains('is-entering'))).toBe(true);

    jest.advanceTimersByTime(1750);
    expect(slots(block)).toEqual(['-', '-', '-']);
    expect(items.some((item) => item.classList.contains('is-entering'))).toBe(false);
    expect(block.classList.contains('destination-cards-animate')).toBe(false);
  });

  it('shows the final state immediately when the section was already scrolled past', () => {
    const block = decorate(createBlock(3));

    fire(cardObserver(), false, -10);

    expect(slots(block)).toEqual(['-', '-', '-']);
    expect(block.classList.contains('destination-cards-animate')).toBe(false);
  });

  it.each([
    { viewport: 'desktop', desktop: true, tablet: true },
    { viewport: 'mobile', desktop: false, tablet: false },
  ])('reveals the intro once when it scrolls into view on $viewport', ({ desktop, tablet }) => {
    media.desktop = desktop;
    media.tablet = tablet;
    const block = decorate(createBlock(3));
    const intro = block.querySelector('.destination-cards-intro')!;

    expect(block.classList.contains('destination-cards-intro-animate')).toBe(true);
    expect(intro.classList.contains('is-revealed')).toBe(false);

    fire(introObserver(), true);

    expect(intro.classList.contains('is-revealed')).toBe(true);
    expect(introObserver().disconnected).toBe(true);
  });

  it('shows the intro without animating when it was already scrolled past', () => {
    const block = decorate(createBlock(3));

    fire(introObserver(), false, -10);

    expect(block.classList.contains('destination-cards-intro-animate')).toBe(false);
    expect(introObserver().disconnected).toBe(true);
  });

  it('skips the entrance when reduced motion is preferred', () => {
    media.reducedMotion = true;
    const block = decorate(createBlock(3));

    expect(observers).toHaveLength(0);
    expect(block.classList.contains('destination-cards-animate')).toBe(false);
    expect(block.classList.contains('destination-cards-intro-animate')).toBe(false);
  });
});
