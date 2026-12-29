jest.mock('@/app/scripts', () => ({ decorateMain: jest.fn() }));
jest.mock('@/app/aem', () => ({ loadSections: jest.fn() }));

import { initSoftNav } from './soft-nav';
import { TOGGLE_INDICATOR_SHIFT } from './types';

function buildToggle(activeMode: 'destinations' | 'experiences'): {
  inner: HTMLElement;
  dest: HTMLAnchorElement;
  exp: HTMLAnchorElement;
  indicator: HTMLElement;
} {
  document.body.innerHTML = `
    <main><div class="hero-video-toggle">
      <div class="mode-toggle-inner" data-destination-href="/en/" data-experience-href="/en/experience/" data-active-mode="${activeMode}">
        <a class="mode-toggle-btn mode-toggle-btn--dest" href="/en/">Destinations</a>
        <div class="mode-toggle-track"><div class="mode-toggle-indicator"></div></div>
        <a class="mode-toggle-btn mode-toggle-btn--exp" href="/en/experience/">Experiences</a>
      </div>
    </div></main>`;
  const inner = document.querySelector<HTMLElement>('.mode-toggle-inner')!;
  return {
    inner,
    dest: inner.querySelector<HTMLAnchorElement>('.mode-toggle-btn--dest')!,
    exp: inner.querySelector<HTMLAnchorElement>('.mode-toggle-btn--exp')!,
    indicator: inner.querySelector<HTMLElement>('.mode-toggle-indicator')!,
  };
}

describe('mode-toggle soft-nav', () => {
  beforeEach(() => {
    // The incoming page never arrives, so only the immediate feedback is observed
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });
  });

  it('moves the indicator and active state as soon as a side is clicked', () => {
    const { dest, exp, indicator } = buildToggle('destinations');
    initSoftNav([dest, exp]);

    exp.click();

    expect(exp.classList.contains('mode-toggle-btn--active')).toBe(true);
    expect(exp.getAttribute('aria-current')).toBe('page');
    expect(dest.classList.contains('mode-toggle-btn--active')).toBe(false);
    expect(dest.hasAttribute('aria-current')).toBe(false);
    expect(indicator.style.getPropertyValue('--toggle-indicator-x')).toBe(TOGGLE_INDICATOR_SHIFT);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('moves back to destinations immediately', () => {
    const { dest, exp, indicator } = buildToggle('experiences');
    initSoftNav([dest, exp]);

    dest.click();

    expect(dest.classList.contains('mode-toggle-btn--active')).toBe(true);
    expect(dest.getAttribute('aria-current')).toBe('page');
    expect(exp.classList.contains('mode-toggle-btn--active')).toBe(false);
    expect(indicator.style.getPropertyValue('--toggle-indicator-x')).toBe('0px');
  });

  it('leaves the toggle alone for modified clicks that open a new tab', () => {
    const { dest, exp } = buildToggle('destinations');
    initSoftNav([dest, exp]);

    exp.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));

    expect(exp.classList.contains('mode-toggle-btn--active')).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
