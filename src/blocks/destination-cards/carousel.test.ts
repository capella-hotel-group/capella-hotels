import { createCarouselControls } from './carousel';

const ITEM = 360;
const GAP = 20;
const MAX = 3 * (ITEM + GAP);

let reducedMotion = false;

function setup(dir: 'ltr' | 'rtl' = 'ltr'): { track: HTMLElement; prev: HTMLButtonElement; next: HTMLButtonElement } {
  const track = document.createElement('ul');
  track.dir = dir;
  track.style.direction = dir;
  track.style.columnGap = `${GAP}px`;
  track.innerHTML = '<li class="item"></li>'.repeat(6);
  track.querySelectorAll('.item').forEach((item) => {
    item.getBoundingClientRect = () => ({ width: ITEM }) as DOMRect;
  });
  Object.defineProperty(track, 'clientWidth', { configurable: true, value: 2 * ITEM + GAP });
  Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 2 * ITEM + GAP + MAX });
  track.setPointerCapture = () => {};
  track.releasePointerCapture = () => {};
  track.hasPointerCapture = () => true;
  document.body.append(track);

  const controls = createCarouselControls({
    track,
    itemSelector: '.item',
    classNames: { controls: 'controls', control: 'control', controlPrev: 'prev', controlNext: 'next' },
    labels: { track: 'Cards', previous: 'Previous', next: 'Next' },
  });
  document.body.append(controls);
  return {
    track,
    prev: controls.querySelector<HTMLButtonElement>('.prev')!,
    next: controls.querySelector<HTMLButtonElement>('.next')!,
  };
}

function wheel(track: HTMLElement, init: WheelEventInit): WheelEvent {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  track.dispatchEvent(event);
  return event;
}

/** A pointer event (jsdom has no PointerEvent) at [clientX, timeStamp]. */
function pointer(track: HTMLElement, type: string, [x, t]: [number, number], pointerType = 'mouse'): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 });
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    pointerId: { value: 1 },
    timeStamp: { value: t },
  });
  track.dispatchEvent(event);
}

/** Mouse drag as pointer events: [clientX, timeStamp] per step. */
function drag(track: HTMLElement, steps: [number, number][], pointerType = 'mouse'): void {
  const send = (type: string, step: [number, number]): void => pointer(track, type, step, pointerType);
  send('pointerdown', steps[0]);
  steps.slice(1).forEach((step) => send('pointermove', step));
  send('pointerup', steps.at(-1)!);
}

describe('carousel controls', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reducedMotion = false;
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
      value: jest.fn((query: string) => ({ matches: query.includes('reduced-motion') && reducedMotion })),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    document.body.replaceChildren();
  });

  it('eases to the next card over 800ms with snapping paused meanwhile', () => {
    const { track, next } = setup();

    next.click();
    jest.advanceTimersByTime(400);
    expect(track.scrollLeft).toBeGreaterThan(ITEM / 2);
    expect(track.scrollLeft).toBeLessThan(ITEM + GAP);
    expect(track.style.scrollSnapType).toBe('none');

    jest.advanceTimersByTime(450);
    expect(track.scrollLeft).toBe(ITEM + GAP);
    expect(track.style.scrollSnapType).toBe('');
  });

  it('chains rapid clicks from the pending target and stops at the end', () => {
    const { track, next } = setup();

    next.click();
    jest.advanceTimersByTime(100);
    next.click();
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(2 * (ITEM + GAP));

    next.click();
    next.click();
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(MAX);
  });

  it('scrolls toward negative offsets in RTL', () => {
    const { track, next } = setup('rtl');

    next.click();
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(-(ITEM + GAP));
  });

  it('jumps straight to the card under reduced motion', () => {
    reducedMotion = true;
    const { track, next } = setup();

    next.click();
    expect(track.scrollLeft).toBe(ITEM + GAP);
  });

  it('grabs a slide in flight on trackpad wheel input and follows the fingers 1:1', () => {
    const { track, next } = setup();

    next.click();
    jest.advanceTimersByTime(200);
    const grabbedAt = track.scrollLeft;
    const event = wheel(track, { deltaX: 5 });

    expect(event.defaultPrevented).toBe(true);
    expect(track.scrollLeft).toBe(grabbedAt + 5);
    expect(track.style.scrollSnapType).toBe('none');
    wheel(track, { deltaX: 7 });
    expect(track.scrollLeft).toBe(grabbedAt + 12);
  });

  it('settles a trackpad swipe on the next card past 10% of a card, else springs back', () => {
    const { track } = setup();

    [20, 20, 20].forEach((deltaX) => {
      wheel(track, { deltaX });
      jest.advanceTimersByTime(16);
    });
    expect(track.scrollLeft).toBe(60);
    jest.advanceTimersByTime(1500);
    expect(track.scrollLeft).toBe(ITEM + GAP);
    expect(track.style.scrollSnapType).toBe('');

    track.scrollLeft = 0;
    [10, 10, 10].forEach((deltaX) => {
      wheel(track, { deltaX });
      jest.advanceTimersByTime(16);
    });
    jest.advanceTimersByTime(1500);
    expect(track.scrollLeft).toBe(0);
  });

  it.each([
    { input: 'a line-based notch', init: { deltaX: 3, deltaMode: 1 } },
    { input: 'Shift + a vertical notch', init: { deltaY: 120, shiftKey: true } },
  ])('slides one card for $input', ({ init }) => {
    const { track } = setup();

    const event = wheel(track, init);
    jest.advanceTimersByTime(1000);

    expect(event.defaultPrevented).toBe(true);
    expect(track.scrollLeft).toBe(ITEM + GAP);
  });

  it('slides one card per notch of a steady wheel, but one card for a decaying trackpad flick', () => {
    const { track } = setup();

    [0, 1, 2].forEach(() => {
      wheel(track, { deltaX: 100 });
      jest.advanceTimersByTime(100);
    });
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(MAX);

    track.scrollLeft = 0;
    [90, 80, 70, 60, 55, 50].forEach((deltaX) => {
      const event = wheel(track, { deltaX });
      expect(event.defaultPrevented).toBe(true);
      jest.advanceTimersByTime(16);
    });
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(ITEM + GAP);
  });

  it('leaves vertical wheel input to the page', () => {
    const { track } = setup();

    const event = wheel(track, { deltaY: 120 });
    jest.advanceTimersByTime(1000);

    expect(event.defaultPrevented).toBe(false);
    expect(track.scrollLeft).toBe(0);
  });

  it('shows a grab cursor hook only while there is something to scroll', () => {
    const { track } = setup();

    expect(track.classList.contains('is-draggable')).toBe(true);
  });

  it('follows a mouse drag, then eases on to the next card past 20% of a card', () => {
    const { track } = setup();

    drag(track, [
      [500, 0],
      [460, 100],
      [430, 200],
      [400, 300],
    ]);
    expect(track.scrollLeft).toBe(100);
    expect(track.classList.contains('is-dragging')).toBe(false);
    // the click that ends the drag must not open the card under the pointer
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    track.querySelector('.item')!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);

    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(ITEM + GAP);
  });

  it('springs back after a short slow drag but commits on a flick', () => {
    const { track } = setup();

    drag(track, [
      [500, 0],
      [490, 100],
      [480, 200],
    ]);
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(0);

    drag(track, [
      [500, 1000],
      [490, 1010],
      [480, 1020],
    ]);
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(ITEM + GAP);
  });

  it('lets a slide finish when the mouse is pressed and released without dragging', () => {
    const { track, next } = setup();

    next.click();
    jest.advanceTimersByTime(200);
    pointer(track, 'pointerdown', [500, 200]);
    pointer(track, 'pointerup', [500, 260]);
    expect(track.style.scrollSnapType).toBe('none');

    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(ITEM + GAP);
  });

  it('picks a mid-slide drag up from where the track visibly is', () => {
    const { track, next } = setup();

    next.click();
    jest.advanceTimersByTime(200);
    pointer(track, 'pointerdown', [500, 200]);
    jest.advanceTimersByTime(100);
    const grabbedAt = track.scrollLeft;
    pointer(track, 'pointermove', [490, 300]);
    expect(track.scrollLeft).toBe(grabbedAt);
    pointer(track, 'pointermove', [470, 320]);
    expect(track.scrollLeft).toBe(grabbedAt + 20);
    jest.advanceTimersByTime(1000);
    expect(track.scrollLeft).toBe(grabbedAt + 20);
  });

  it('leaves touch drags to native scrolling', () => {
    const { track } = setup();

    drag(
      track,
      [
        [500, 0],
        [400, 100],
      ],
      'touch',
    );

    expect(track.scrollLeft).toBe(0);
  });
});
