import { isUniversalEditor } from '@/utils/env';

// Per-frame movement (prototype value) that counts as a scroll direction, so jitter and trackpad noise are ignored.
const DIRECTION_THRESHOLD = 2;
// The header stays put until this share of the hero has scrolled by, as in the design prototype.
const HIDE_AFTER_HERO_RATIO = 0.6;
// Without a hero, the header turns solid after scrolling this share of the viewport height.
const FALLBACK_VIEWPORT_RATIO = 0.45;
const DEFAULT_BASE_HEIGHT = 137;
// Only a hero at the top of the page decides the solid state; one further down the page must not keep the bar transparent.
const HERO_SELECTOR = 'main > .section:first-child .block[class^="hero"]';

export function cssPx(element: HTMLElement, property: string, fallback: number): number {
  const value = parseFloat(getComputedStyle(element).getPropertyValue(property));
  return Number.isNaN(value) ? fallback : value;
}

// The full-height (transparent) bar, read from CSS so the threshold never follows the animating height.
function baseHeight(header: HTMLElement): number {
  return cssPx(header, '--site-header-base-height', DEFAULT_BASE_HEIGHT);
}

function shouldBeSolid(header: HTMLElement): boolean {
  const hero = document.querySelector<HTMLElement>(HERO_SELECTOR);
  if (hero) return hero.getBoundingClientRect().bottom <= baseHeight(header);
  return window.scrollY > window.innerHeight * FALLBACK_VIEWPORT_RATIO;
}

function hideThreshold(header: HTMLElement): number {
  const hero = document.querySelector<HTMLElement>(HERO_SELECTOR);
  return hero ? hero.offsetHeight * HIDE_AFTER_HERO_RATIO : baseHeight(header);
}

function isLocked(header: HTMLElement, keyboardFocus: boolean): boolean {
  return (
    isUniversalEditor() ||
    (keyboardFocus && header.contains(document.activeElement)) ||
    !!header.querySelector('.header-menu-panel.is-open, .header-lang-dropdown.is-open')
  );
}

// Solid state (`is-scrolled`) follows the hero; `is-hidden` slides the header away while scrolling down past
// most of the hero and brings it back on the first scroll up.
export function watchHeaderScroll(header: HTMLElement): void {
  let frame = 0;
  let lastY = Math.max(0, window.scrollY);
  // Mouse clicks leave focus on header controls; only keyboard focus should pin the header.
  let keyboardFocus = false;

  const show = (y: number): void => {
    header.classList.remove('is-hidden');
    lastY = y;
  };

  const update = (): void => {
    frame = 0;
    header.classList.toggle('is-scrolled', shouldBeSolid(header));

    const y = Math.max(0, window.scrollY);
    const threshold = hideThreshold(header);
    let hidden = header.classList.contains('is-hidden');
    if (y > lastY + DIRECTION_THRESHOLD && y > threshold) hidden = true;
    if (y < lastY - DIRECTION_THRESHOLD || y <= threshold) hidden = false;
    if (isLocked(header, keyboardFocus)) hidden = false;
    header.classList.toggle('is-hidden', hidden);
    lastY = y;
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('keydown', () => (keyboardFocus = true), true);
  window.addEventListener('pointerdown', () => (keyboardFocus = false), true);
  header.addEventListener('focusin', () => show(Math.max(0, window.scrollY)));
  update();
}
