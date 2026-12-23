import { buildField } from './field';
import { createFlyouts } from './flyouts';
import type { FlyoutOptions } from './flyouts';

const VIEWPORT = 800;
const disconnect = jest.fn();

/** A field whose anchor starts at `top` (50px tall) and whose panel is `height` tall. */
function setup(top: number, height: number, options?: FlyoutOptions) {
  const root = document.createElement('div');
  const field = buildField('dates', 'Dates', 'Dates', 'test');
  root.append(field.root);
  document.body.append(root);
  field.root.getBoundingClientRect = () => ({ top, bottom: top + 50 }) as DOMRect;
  field.panel.getBoundingClientRect = () =>
    ({ top: top + 50, bottom: top + 50 + height, left: 0, right: 0, height }) as DOMRect;
  const flyouts = createFlyouts(root, [field], options);
  return { root, field, flyouts };
}

describe('createFlyouts', () => {
  const scrollIntoView = jest.fn();

  beforeAll(() => {
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect = disconnect;
    };
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
  });

  beforeEach(() => {
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 0;
    });
    window.innerHeight = VIEWPORT;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('opens below by default and flips above when only above fits', () => {
    const fits = setup(100, 300);
    fits.flyouts.open(fits.field);
    expect(fits.field.panel.classList.contains('is-above')).toBe(false);

    const low = setup(600, 300);
    low.flyouts.open(low.field);
    expect(low.field.panel.classList.contains('is-above')).toBe(true);
  });

  it('prefers above when asked and flips below when only below fits', () => {
    const fits = setup(400, 300, { prefer: 'above' });
    fits.flyouts.open(fits.field);
    expect(fits.field.panel.classList.contains('is-above')).toBe(true);

    const high = setup(100, 300, { prefer: 'above' });
    high.flyouts.open(high.field);
    expect(high.field.panel.classList.contains('is-above')).toBe(false);
  });

  it('limits panel height when fitViewport is set and neither side fits', () => {
    // 800 - 350 - 8 = 442 below, 300 - 8 = 292 above.
    const { field, flyouts } = setup(300, 700, { prefer: 'above', fitViewport: true });
    flyouts.open(field);

    expect(field.panel.classList.contains('is-above')).toBe(false);
    expect(field.panel.style.maxHeight).toBe('442px');
    expect(field.panel.style.overflowY).toBe('auto');
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('leaves height alone without fitViewport', () => {
    const { field, flyouts } = setup(300, 700);
    flyouts.open(field);

    expect(field.panel.style.maxHeight).toBe('');
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('takes topInset off the room above', () => {
    // 800 - 550 - 8 = 192 below, 500 - 8 = 492 above, of which 140 are covered.
    const { field, flyouts } = setup(500, 400, { fitViewport: true, topInset: () => 140 });
    flyouts.open(field);

    expect(field.panel.classList.contains('is-above')).toBe(true);
    expect(field.panel.style.maxHeight).toBe('352px');
  });

  it('keeps the panel scroll position when placing it again', () => {
    const { field, flyouts } = setup(300, 700, { fitViewport: true });
    flyouts.open(field);
    const scrolled = jest.fn();
    Object.defineProperty(field.panel, 'scrollTop', { configurable: true, get: () => 90, set: scrolled });

    flyouts.reposition();

    expect(scrolled).toHaveBeenCalledWith(90);
  });

  it('removes document and window listeners on destroy', () => {
    const removeFromDocument = jest.spyOn(document, 'removeEventListener');
    const removeFromWindow = jest.spyOn(window, 'removeEventListener');
    const { field, flyouts } = setup(100, 300);
    flyouts.open(field);

    flyouts.destroy();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(field.panel.hidden).toBe(false);
    expect(removeFromDocument).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    expect(removeFromWindow).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(disconnect).toHaveBeenCalled();
  });

  it('destroys itself on the next event once root is disconnected', () => {
    const { root, field, flyouts } = setup(100, 300);
    flyouts.open(field);
    root.remove();
    expect(disconnect).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('resize'));

    expect(disconnect).toHaveBeenCalled();
  });

  it('survives events that arrive before root is attached', () => {
    const root = document.createElement('div');
    createFlyouts(root, []);

    window.dispatchEvent(new Event('resize'));

    expect(disconnect).not.toHaveBeenCalled();
  });
});
