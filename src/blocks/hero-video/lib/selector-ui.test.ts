jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: () => {} }));

import { SelectorUI } from './selector-ui';
import type { HeroVideoItem } from './types';

const initialTop = Object.getOwnPropertyDescriptor(window, 'top');

function createItem(openInNewTab: boolean): HeroVideoItem {
  return {
    label: 'Ubud',
    videoUrl: '',
    posterUrl: '',
    posterAlt: '',
    videoAlt: '',
    link: '/destination',
    openInNewTab,
    focalDesktop: 'center',
    focalMobile: 'center',
    sourceRow: document.createElement('div'),
  };
}

function createUI(item: HeroVideoItem): { ui: SelectorUI; list: HTMLUListElement } {
  const list = document.createElement('ul');
  const ui = new SelectorUI(list, document.createElement('div'));
  ui.setIntroComplete(true);
  ui.renderItems([item], 0);
  // jsdom has no Element.animate
  jest.spyOn(ui, 'activateItem').mockImplementation(() => {});
  return { ui, list };
}

describe('hero-video item button', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    if (initialTop) Object.defineProperty(window, 'top', initialTop);
  });

  it('never navigates, even when clicking the active item', () => {
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const { list } = createUI(createItem(true));

    list.querySelector('button')?.click();

    expect(open).not.toHaveBeenCalled();
  });

  it('emits selection when clicked', () => {
    const { ui, list } = createUI(createItem(false));
    const onSelect = jest.fn();
    ui.onSelect(onSelect);

    list.querySelector('button')?.click();

    expect(onSelect).toHaveBeenCalledWith(0, 'pointer');
  });

  it('renders looping clones hidden from assistive tech, keeping originals in the middle cycle', () => {
    const list = document.createElement('ul');
    const ui = new SelectorUI(list, document.createElement('div'));
    ui.renderItems([createItem(false), createItem(false), createItem(false)], 1);

    const lis = [...list.children] as HTMLElement[];
    const originals = lis.filter((li) => li.getAttribute('aria-hidden') !== 'true');
    expect(lis).toHaveLength(21);
    expect(originals).toHaveLength(3);
    expect(originals.map((li) => li.dataset.slot)).toEqual(['9', '10', '11']);
    expect(originals[1]?.querySelector('button')?.getAttribute('aria-current')).toBe('true');
    expect(list.querySelectorAll('[role="option"], [aria-selected]')).toHaveLength(0);
    lis
      .filter((li) => li.getAttribute('aria-hidden') === 'true')
      .forEach((li) => {
        expect(li.hasAttribute('role')).toBe(false);
        expect(li.querySelector('button')?.tabIndex).toBe(-1);
      });
  });

  it('selects only after the scroll settles, not on programmatic moves', () => {
    jest.useFakeTimers();
    const list = document.createElement('ul');
    const viewport = document.createElement('div');
    viewport.append(list);
    const ui = new SelectorUI(list, viewport);
    ui.renderItems([createItem(false), createItem(false), createItem(false)], 0);
    ui.setIntroComplete(true);
    const onSelect = jest.fn();
    ui.onSelect(onSelect);

    ui.activateItem(2, true);
    jest.advanceTimersByTime(1000);
    expect(onSelect).not.toHaveBeenCalled();
    expect(list.querySelector('[data-slot="11"] button')?.getAttribute('aria-current')).toBe('true');

    list.querySelector<HTMLButtonElement>('[data-slot="10"] button')?.click();
    expect(onSelect).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(1, 'pointer');
    jest.useRealTimers();
  });

  describe('keyboard focus', () => {
    function createWheel(introComplete = true): { ui: SelectorUI; list: HTMLUListElement; onSelect: jest.Mock } {
      const list = document.createElement('ul');
      const viewport = document.createElement('div');
      viewport.append(list);
      document.body.append(viewport);
      const ui = new SelectorUI(list, viewport);
      ui.renderItems([createItem(false), createItem(false), createItem(false)], 0);
      ui.setIntroComplete(introComplete);
      const onSelect = jest.fn();
      ui.onSelect(onSelect);
      return { ui, list, onSelect };
    }

    const original = (list: HTMLElement, index: number): HTMLButtonElement =>
      list.querySelector<HTMLButtonElement>(
        `.hero-video-item:not([aria-hidden="true"])[data-index="${index}"] button`,
      )!;

    function focusWith(btn: HTMLButtonElement, keyboard: boolean): void {
      jest.spyOn(btn, 'matches').mockImplementation((sel) => keyboard && sel === ':focus-visible');
      btn.focus();
    }

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.useRealTimers();
      document.body.replaceChildren();
    });

    it('keeps items out of the tab order until the intro has finished', () => {
      const { ui, list } = createWheel(false);
      expect([0, 1, 2].map((i) => original(list, i).tabIndex)).toEqual([-1, -1, -1]);

      ui.setIntroComplete(true);

      expect([0, 1, 2].map((i) => original(list, i).tabIndex)).toEqual([0, 0, 0]);
      expect(list.querySelectorAll('[aria-hidden="true"] button[tabindex="0"]')).toHaveLength(0);
    });

    it('previews a tabbed item without choosing it', () => {
      const { ui, list, onSelect } = createWheel();
      const picker = (ui as unknown as { picker: { getPosition(): number } }).picker;

      focusWith(original(list, 2), true);
      jest.advanceTimersByTime(1000);

      expect(picker.getPosition()).toBe(11);
      expect(onSelect).not.toHaveBeenCalled();
      expect(list.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
      expect(list.querySelector('[aria-current="true"]')).toBe(original(list, 0));
      expect(ui.isUserInteracting()).toBe(true);
    });

    it('chooses the previewed item on Enter/Space (click)', () => {
      const { list, onSelect } = createWheel();

      focusWith(original(list, 1), true);
      jest.advanceTimersByTime(1000);
      original(list, 1).click();
      jest.advanceTimersByTime(1000);

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(1, expect.any(String));
      expect(list.querySelector('[aria-current="true"]')).toBe(original(list, 1));
    });

    it('returns to the chosen item and signals the end when focus leaves the list', () => {
      const { ui, list, onSelect } = createWheel();
      const picker = (ui as unknown as { picker: { getPosition(): number } }).picker;
      const onFocusLeave = jest.fn();
      ui.onFocusLeave(onFocusLeave);

      focusWith(original(list, 2), true);
      jest.advanceTimersByTime(1000);
      original(list, 2).blur();
      jest.advanceTimersByTime(1000);

      expect(onFocusLeave).toHaveBeenCalledTimes(1);
      expect(picker.getPosition()).toBe(9);
      expect(list.querySelector('[aria-current="true"]')).toBe(original(list, 0));
      expect(ui.isUserInteracting()).toBe(false);
      expect(onSelect).not.toHaveBeenCalled();
    });

    it('keeps previewing while focus moves between items', () => {
      const { ui, list } = createWheel();
      const onFocusLeave = jest.fn();
      ui.onFocusLeave(onFocusLeave);

      focusWith(original(list, 1), true);
      focusWith(original(list, 2), true);
      jest.advanceTimersByTime(1000);

      expect(onFocusLeave).not.toHaveBeenCalled();
      expect(ui.isUserInteracting()).toBe(true);
    });

    it('does not preview on pointer focus', () => {
      const { ui, list } = createWheel();

      focusWith(original(list, 2), false);
      jest.advanceTimersByTime(1000);

      expect(ui.isUserInteracting()).toBe(false);
    });

    it('does not cancel an arrow-key move when it hands focus to the new item', () => {
      const { list, onSelect } = createWheel();

      focusWith(original(list, 0), true);
      jest.advanceTimersByTime(1000);
      original(list, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      jest.advanceTimersByTime(1000);

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(1, 'keyboard');
      expect(list.querySelector('[aria-current="true"]')).toBe(original(list, 1));
    });

    it('holds auto-advance while keyboard focus rests on the chosen item, and releases it on leave', () => {
      const { ui, list } = createWheel();
      const picker = (ui as unknown as { picker: { getPosition(): number } }).picker;
      const onFocusLeave = jest.fn();
      ui.onFocusLeave(onFocusLeave);

      focusWith(original(list, 0), true);
      jest.advanceTimersByTime(1000);
      expect(ui.isUserInteracting()).toBe(true);

      original(list, 0).blur();
      jest.advanceTimersByTime(1000);

      expect(ui.isUserInteracting()).toBe(false);
      expect(onFocusLeave).toHaveBeenCalledTimes(1);
      expect(picker.getPosition()).toBe(9);
    });

    it('keeps holding after Enter hands focus to the chosen item', () => {
      const { ui, list } = createWheel();

      focusWith(original(list, 0), true);
      original(list, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      jest.advanceTimersByTime(1000);

      expect(list.querySelector('[aria-current="true"]')).toBe(original(list, 1));
      expect(ui.isUserInteracting()).toBe(true);
    });

    it('stops holding once focus turns into pointer focus inside the list', () => {
      const { ui, list } = createWheel();

      focusWith(original(list, 0), true);
      focusWith(original(list, 1), false);
      jest.advanceTimersByTime(1000);

      expect(ui.isUserInteracting()).toBe(false);
    });

    it('does not hold for a mouse user who left focus on an item', () => {
      const { ui, list } = createWheel();

      focusWith(original(list, 0), false);
      jest.advanceTimersByTime(1000);

      expect(ui.isUserInteracting()).toBe(false);
    });

    it('lets a programmatic move (auto-advance) cancel a pending preview', () => {
      const { ui, list } = createWheel();

      const picker = (ui as unknown as { picker: { getPosition(): number } }).picker;

      focusWith(original(list, 2), true);
      ui.activateItem(1, false);
      original(list, 2).blur();
      jest.advanceTimersByTime(1000);

      // Leaving focus must not drag the wheel back to the item that was previewed before the move.
      expect(picker.getPosition()).toBe(10);
      expect(ui.isUserInteracting()).toBe(false);
      expect(list.querySelector('[aria-current="true"]')).toBe(original(list, 1));
    });
  });

  it('leaves item clicks to Universal Editor selection', () => {
    Object.defineProperty(window, 'top', { configurable: true, value: {} });
    const { ui, list } = createUI(createItem(false));
    const onSelect = jest.fn();
    ui.onSelect(onSelect);

    list.querySelector('button')?.click();

    expect(onSelect).not.toHaveBeenCalled();
  });
});
