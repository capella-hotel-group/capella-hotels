import type { FloatingBar } from './accommodation-bar';
import { getHidePoint, resolveBarState, watchBar } from './sticky';
import { isUniversalEditor } from '@/utils/env';

jest.mock('@/utils/env', () => ({ isUniversalEditor: jest.fn(() => false) }));

const VIEWPORT = 800;

describe('resolveBarState', () => {
  it.each([
    [1, 3000, false, 'hero'],
    [1500, 3000, false, 'hero'],
    [0, 3000, false, 'stuck'],
    [-100, 801, false, 'stuck'],
    [-100, 800, false, 'hidden'],
    [-100, 500, true, 'stuck'],
    [1, 500, false, 'hero'],
  ])('slot %i, hide point %i, keyboard focus %s: %s', (slotBottom, hidePoint, keyboardFocus, expected) => {
    expect(resolveBarState({ slotBottom, hidePoint, keyboardFocus, viewportHeight: VIEWPORT })).toBe(expected);
  });
});

describe('watchBar', () => {
  let section: HTMLElement;
  let slot: HTMLElement;
  let root: HTMLElement;
  let button: HTMLButtonElement;
  let bar: FloatingBar;
  let flyouts: { closeAll: jest.Mock; open: jest.Mock; reposition: jest.Mock; destroy: jest.Mock };
  let observed: Element[];
  let resized: () => void;
  let disconnect: jest.Mock;
  let slotBottom: number;
  let mainBottom: number;
  let cleanups: Array<() => void>;

  const rect = (bottom: number): DOMRect => ({ bottom }) as DOMRect;
  const frame = (): void => {
    jest.advanceTimersByTime(20);
  };
  const scroll = (slotAt: number, mainAt = 3000): void => {
    slotBottom = slotAt;
    mainBottom = mainAt;
    window.dispatchEvent(new Event('scroll'));
    frame();
  };
  const watch = (): (() => void) => {
    const cleanup = watchBar(slot, bar);
    cleanups.push(cleanup);
    return cleanup;
  };
  const state = (): string => {
    if (root.classList.contains('is-stuck')) return 'stuck';
    return root.classList.contains('is-hidden') ? 'hidden' : 'hero';
  };
  const focusByKeyboard = (focusVisible = true): void => {
    jest.spyOn(button, 'matches').mockImplementation((selector) => selector === ':focus-visible' && focusVisible);
    button.focus();
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(isUniversalEditor).mockReturnValue(false);
    document.body.innerHTML = '<main><div class="section"><div class="slot"></div></div></main>';
    section = document.querySelector('.section') as HTMLElement;
    slot = document.querySelector('.slot') as HTMLElement;
    root = document.createElement('div');
    button = document.createElement('button');
    root.append(button);
    slot.append(root);
    flyouts = { closeAll: jest.fn(), open: jest.fn(), reposition: jest.fn(), destroy: jest.fn() };
    bar = { root, flyouts };
    observed = [];
    disconnect = jest.fn();
    global.ResizeObserver = class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe(el: Element): void {
        observed.push(el);
      }
      unobserve(): void {}
      disconnect = disconnect;
    } as unknown as typeof ResizeObserver;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: VIEWPORT });
    slotBottom = 1000;
    mainBottom = 3000;
    jest.spyOn(slot, 'getBoundingClientRect').mockImplementation(() => rect(slotBottom));
    const main = document.querySelector('main') as HTMLElement;
    jest.spyOn(main, 'getBoundingClientRect').mockImplementation(() => rect(mainBottom));
    cleanups = [];
  });

  afterEach(() => {
    cleanups.forEach((cleanup) => cleanup());
    document.documentElement.classList.remove('adobe-ue-edit');
    document.body.classList.remove('adobe-ue-edit');
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('takes the hide point from the bottom of main', () => {
    mainBottom = 640;
    expect(getHidePoint()).toBe(640);
  });

  it('sets the state immediately without a scroll event', () => {
    slotBottom = -10;
    watch();
    expect(state()).toBe('stuck');
  });

  it('keeps the same bar element and selection across states', () => {
    button.textContent = '3 GUESTS';
    watch();
    for (const [slotAt, mainAt] of [
      [-10, 3000],
      [-10, 500],
      [100, 3000],
    ] as const) {
      scroll(slotAt, mainAt);
      expect(slot.firstElementChild).toBe(root);
      expect(root.firstElementChild).toBe(button);
      expect(button.textContent).toBe('3 GUESTS');
    }
  });

  it('hidden is inert and closes panels, stuck and hero are not inert', () => {
    watch();
    expect(root.hasAttribute('inert')).toBe(false);
    scroll(-10);
    expect(state()).toBe('stuck');
    expect(root.hasAttribute('inert')).toBe(false);
    expect(flyouts.closeAll).not.toHaveBeenCalled();
    scroll(-10, 500);
    expect(state()).toBe('hidden');
    expect(root.hasAttribute('inert')).toBe(true);
    expect(flyouts.closeAll).toHaveBeenCalledTimes(1);
    scroll(100);
    expect(state()).toBe('hero');
    expect(root.hasAttribute('inert')).toBe(false);
  });

  it('stays visible while keyboard focus is inside, and re-evaluates when focus leaves the bar', () => {
    watch();
    focusByKeyboard();
    scroll(-10, 500);
    expect(state()).toBe('stuck');

    button.blur();
    frame();
    expect(state()).toBe('hidden');
  });

  it('keeps holding the bar for a mouse press inside, until focus leaves it', () => {
    const other = document.createElement('button');
    root.append(other);
    watch();
    focusByKeyboard();
    scroll(-10, 500);
    other.matches = () => false;
    other.focus();
    scroll(-10, 500);
    expect(state()).toBe('stuck');

    other.blur();
    frame();
    expect(state()).toBe('hidden');
  });

  it('keeps the bar where :focus-visible is not supported', () => {
    watch();
    jest.spyOn(button, 'matches').mockImplementation(() => {
      throw new SyntaxError(':focus-visible');
    });
    button.focus();
    scroll(-10, 500);
    expect(state()).toBe('stuck');
  });

  it('repositions when the header finishes sliding, until cleanup', () => {
    const header = document.createElement('header');
    const logo = document.createElement('span');
    header.append(logo);
    document.body.prepend(header);
    const slid = (target: Element, propertyName: string): void => {
      target.dispatchEvent(Object.assign(new Event('transitionend', { bubbles: true }), { propertyName }));
    };
    const cleanup = watch();
    flyouts.reposition.mockClear();

    slid(header, 'transform');
    slid(header, 'height');
    expect(flyouts.reposition).toHaveBeenCalledTimes(2);
    slid(header, 'background-color');
    slid(logo, 'transform');
    expect(flyouts.reposition).toHaveBeenCalledTimes(2);

    cleanup();
    slid(header, 'transform');
    expect(flyouts.reposition).toHaveBeenCalledTimes(2);
  });

  it('hides despite focus that is not from the keyboard', () => {
    watch();
    focusByKeyboard(false);
    scroll(-10, 500);
    expect(state()).toBe('hidden');
  });

  it('re-evaluates on resize and when main changes height, at most once per frame', () => {
    watch();
    expect(observed).toContain(document.querySelector('main'));
    const measure = jest.mocked(slot.getBoundingClientRect);
    measure.mockClear();

    slotBottom = -10;
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('scroll'));
    resized();
    frame();
    expect(measure).toHaveBeenCalledTimes(1);
    expect(state()).toBe('stuck');

    mainBottom = 500;
    resized();
    frame();
    expect(state()).toBe('hidden');
  });

  it('repositions an open panel on state change', () => {
    watch();
    flyouts.reposition.mockClear();
    scroll(-10);
    expect(flyouts.reposition).toHaveBeenCalledTimes(1);
    scroll(-20);
    expect(flyouts.reposition).toHaveBeenCalledTimes(1);
    scroll(100);
    expect(flyouts.reposition).toHaveBeenCalledTimes(2);
  });

  it('repositions again once the bar has slid in, ignoring animations inside it', () => {
    watch();
    scroll(-10);
    flyouts.reposition.mockClear();
    button.dispatchEvent(new Event('animationend', { bubbles: true }));
    expect(flyouts.reposition).not.toHaveBeenCalled();
    root.dispatchEvent(new Event('animationend', { bubbles: true }));
    expect(flyouts.reposition).toHaveBeenCalledTimes(1);
  });

  it('fades out only a bar that was on screen', () => {
    const finish = jest.fn();
    root.getAnimations = () => [{ finish } as unknown as Animation];
    slotBottom = -10;
    mainBottom = 500;
    watch();
    expect(finish).toHaveBeenCalledTimes(1);

    scroll(-10, 3000);
    scroll(-10, 500);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('raises the section only while stuck', () => {
    watch();
    const raised = (): boolean => section.classList.contains('has-stuck-bar');
    expect(raised()).toBe(false);
    scroll(-10);
    expect(raised()).toBe(true);
    scroll(-10, 500);
    expect(raised()).toBe(false);
    scroll(-10);
    scroll(100);
    expect(raised()).toBe(false);
  });

  it.each(['isUniversalEditor', 'html class', 'body class'])('does nothing in the Universal Editor (%s)', (by) => {
    if (by === 'isUniversalEditor') jest.mocked(isUniversalEditor).mockReturnValue(true);
    else (by === 'html class' ? document.documentElement : document.body).classList.add('adobe-ue-edit');
    slotBottom = -10;
    const cleanup = watch();
    scroll(-10);

    expect(state()).toBe('hero');
    expect(observed).toHaveLength(0);
    expect(section.classList.contains('has-stuck-bar')).toBe(false);
    cleanup();
    expect(flyouts.destroy).toHaveBeenCalled();
  });

  it('removes listeners on cleanup', () => {
    const cleanup = watch();
    cleanup();
    expect(disconnect).toHaveBeenCalled();
    expect(flyouts.destroy).toHaveBeenCalledTimes(1);

    scroll(-10);
    root.dispatchEvent(new Event('focusout', { bubbles: true }));
    frame();
    expect(state()).toBe('hero');
  });

  it('removes listeners by itself once the slot is disconnected', () => {
    watch();
    slot.remove();
    scroll(-10);

    expect(state()).toBe('hero');
    expect(disconnect).toHaveBeenCalled();
    expect(flyouts.destroy).toHaveBeenCalledTimes(1);
    scroll(-10);
    expect(flyouts.destroy).toHaveBeenCalledTimes(1);
  });
});
