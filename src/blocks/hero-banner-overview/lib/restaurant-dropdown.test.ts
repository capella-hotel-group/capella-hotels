import { buildRestaurantDropdown } from './restaurant-dropdown';
import type { Restaurant } from './restaurant-dropdown';

const LABEL = 'Restaurants and bars';
const scrollIntoView = jest.fn();
let frames: FrameRequestCallback[] = [];

const restaurants = (count: number): Restaurant[] =>
  Array.from({ length: count }, (_, index) => ({
    image: `/media/restaurant-${index + 1}.jpg`,
    alt: `Room ${index + 1}`,
    name: `Restaurant ${index + 1}`,
    cuisine: `Cuisine ${index + 1}`,
  }));

function setup(list: Restaurant[] = restaurants(4)) {
  const onSelect = jest.fn();
  const dropdown = buildRestaurantDropdown(list, LABEL, onSelect);
  document.body.append(dropdown.root);
  const trigger = dropdown.root.querySelector('button') as HTMLButtonElement;
  const label = trigger.querySelector('.booking-controls-label') as HTMLElement;
  const panel = dropdown.root.querySelector('.booking-controls-panel') as HTMLElement;
  const options = [...dropdown.root.querySelectorAll<HTMLElement>('[role="option"]')];
  return { dropdown, onSelect, trigger, label, panel, options };
}

const flush = (): void => {
  frames.splice(0).forEach((frame) => frame(0));
};

const press = (target: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

const selectedStates = (options: HTMLElement[]): (string | null)[] =>
  options.map((option) => option.getAttribute('aria-selected'));

describe('buildRestaurantDropdown', () => {
  beforeAll(() => {
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
  });

  beforeEach(() => {
    frames = [];
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    document.body.innerHTML = '';
  });

  it.each([1, 4, 9])('renders every restaurant (%i)', (count) => {
    const { trigger, label, panel, options } = setup(restaurants(count));

    expect(label.textContent).toBe(LABEL);
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.dataset.testid).toBe('hero-banner-overview-restaurant');
    expect(panel.hidden).toBe(true);
    expect(panel.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe(LABEL);
    expect(options).toHaveLength(count);
    const last = options[count - 1] as HTMLElement;
    expect(last.textContent).toBe(`Restaurant ${count}Cuisine ${count}`);
    expect(last.querySelector('img')?.getAttribute('src')).toBe(`/media/restaurant-${count}.jpg`);
    expect(last.querySelector('img')?.alt).toBe(`Room ${count}`);
  });

  it('renders no broken image or empty cuisine element when missing', () => {
    const { options } = setup([{ name: 'Bare' }, { name: 'Empty', image: '', cuisine: '' }]);

    options.forEach((option) => {
      expect(option.querySelector('img')).toBeNull();
      expect(option.querySelectorAll('.hero-banner-overview-restaurant-cuisine')).toHaveLength(0);
    });
    expect(options.map((option) => option.textContent)).toEqual(['Bare', 'Empty']);
  });

  it.each(['click', 'Enter', ' '])('click, Enter and Space select (%j)', (action) => {
    const list = restaurants(4);
    const { dropdown, onSelect, trigger, options } = setup(list);
    trigger.click();
    const option = options[2] as HTMLElement;

    if (action === 'click') option.click();
    else {
      option.focus();
      expect(press(option, action).defaultPrevented).toBe(true);
    }

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(list[2]);
    expect(dropdown.selected).toBe(list[2]);
  });

  it('selecting closes, focuses the trigger, shows the full name and sets title', () => {
    const name = 'The Very Long Restaurant Name That Will Not Fit In The Selector';
    const { trigger, label, panel, options } = setup([{ name }]);
    trigger.click();
    expect(panel.hidden).toBe(false);

    options[0]?.click();

    expect(panel.hidden).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(label.textContent).toBe(name);
    expect(label.title).toBe(name);
    expect(trigger.getAttribute('aria-label')).toBe(`${LABEL}: ${name}`);
  });

  it('closes when the open trigger is clicked', () => {
    const { trigger, panel } = setup();
    trigger.click();
    trigger.click();

    expect(panel.hidden).toBe(true);
  });

  it('ArrowDown on the trigger opens and focuses the selected or first option', () => {
    const { trigger, panel, options } = setup();

    expect(press(trigger, 'ArrowDown').defaultPrevented).toBe(true);
    expect(panel.hidden).toBe(false);
    expect(document.activeElement).toBe(options[0]);

    options[2]?.click();
    press(trigger, 'ArrowDown');

    expect(document.activeElement).toBe(options[2]);
  });

  it('arrows, Home and End move focus and stop at the ends', () => {
    const { trigger, options } = setup();
    press(trigger, 'ArrowDown');
    const move = (key: string): Element | null => {
      expect(press(document.activeElement as Element, key).defaultPrevented).toBe(true);
      return document.activeElement;
    };

    expect(move('ArrowUp')).toBe(options[0]);
    expect(move('ArrowDown')).toBe(options[1]);
    expect(move('End')).toBe(options[3]);
    expect(move('ArrowDown')).toBe(options[3]);
    expect(move('ArrowUp')).toBe(options[2]);
    expect(move('Home')).toBe(options[0]);
  });

  it('Escape closes without changing the selection', () => {
    const list = restaurants(4);
    const { dropdown, onSelect, trigger, label, panel, options } = setup(list);
    trigger.click();
    options[1]?.click();
    onSelect.mockClear();

    press(trigger, 'ArrowDown');
    press(options[1] as HTMLElement, 'ArrowDown');
    press(options[2] as HTMLElement, 'Escape');

    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
    expect(onSelect).not.toHaveBeenCalled();
    expect(dropdown.selected).toBe(list[1]);
    expect(label.textContent).toBe('Restaurant 2');
  });

  it('reopening sets aria-selected on the choice and scrolls it into view', () => {
    const { trigger, options } = setup(restaurants(9));
    trigger.click();
    flush();
    expect(scrollIntoView).not.toHaveBeenCalled();
    options[7]?.click();

    trigger.click();
    expect(selectedStates(options)).toEqual(options.map((_, index) => String(index === 7)));
    // Only after the flyout has been placed and its height capped.
    expect(scrollIntoView).not.toHaveBeenCalled();
    flush();

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts).toContain(options[7]);
  });

  it('choosing another restaurant replaces the first', () => {
    const list = restaurants(4);
    const { dropdown, onSelect, trigger, label, options } = setup(list);
    trigger.click();
    options[0]?.click();
    trigger.click();
    options[3]?.click();

    expect(onSelect).toHaveBeenLastCalledWith(list[3]);
    expect(dropdown.selected).toBe(list[3]);
    expect(label.textContent).toBe('Restaurant 4');
    expect(label.title).toBe('Restaurant 4');
    expect(selectedStates(options)).toEqual(['false', 'false', 'false', 'true']);
  });
});
