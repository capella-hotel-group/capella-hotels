import { isUniversalEditor } from '@/utils/env';
import { watchHeaderScroll } from './scroll-state';

jest.mock('@/utils/env', () => ({
  isUniversalEditor: jest.fn(() => false),
}));

const mockIsUniversalEditor = jest.mocked(isUniversalEditor);
const originalRequestAnimationFrame = window.requestAnimationFrame;

let animationFrames: FrameRequestCallback[];

function flushAnimationFrames(): void {
  animationFrames.splice(0).forEach((callback) => callback(0));
}

function setRect(element: HTMLElement, top: number, bottom: number): void {
  element.getBoundingClientRect = () =>
    ({ x: 0, y: top, top, bottom, left: 0, right: 0, width: 0, height: bottom - top, toJSON: () => {} }) as DOMRect;
}

function defineWindow(name: 'scrollY' | 'innerHeight', value: number): void {
  Object.defineProperty(window, name, { configurable: true, value });
}

function scrollTo(y: number): void {
  defineWindow('scrollY', y);
  window.dispatchEvent(new Event('scroll'));
  flushAnimationFrames();
}

function addHero(bottom: number, sectionIndex = 0): HTMLElement {
  let main = document.querySelector('main');
  if (!main) {
    main = document.createElement('main');
    document.body.append(main);
  }
  while (main.children.length <= sectionIndex) {
    const section = document.createElement('div');
    section.className = 'section';
    main.append(section);
  }
  const hero = document.createElement('div');
  hero.className = 'hero-banner block';
  setRect(hero, 0, bottom);
  Object.defineProperty(hero, 'offsetHeight', { configurable: true, value: bottom });
  main.children[sectionIndex].append(hero);
  return hero;
}

function buildHeader(): HTMLElement {
  const header = document.createElement('header');
  header.innerHTML = '<div class="header-inner"><button class="header-menu-toggle"></button></div>';
  setRect(header, 0, 90);
  document.body.append(header);
  return header;
}

function watch(): HTMLElement {
  const header = buildHeader();
  watchHeaderScroll(header);
  flushAnimationFrames();
  return header;
}

beforeEach(() => {
  animationFrames = [];
  mockIsUniversalEditor.mockReturnValue(false);
  defineWindow('scrollY', 0);
  defineWindow('innerHeight', 1000);
  Object.defineProperty(window, 'requestAnimationFrame', {
    configurable: true,
    value: (callback: FrameRequestCallback) => animationFrames.push(callback),
  });
});

afterEach(() => {
  document.body.replaceChildren();
  Object.defineProperty(window, 'requestAnimationFrame', {
    configurable: true,
    value: originalRequestAnimationFrame,
  });
});

describe('header solid state', () => {
  it('marks the header solid once the hero bottom reaches the resting header height', () => {
    const hero = addHero(138);
    const header = watch();
    expect(header.classList.contains('is-scrolled')).toBe(false);

    setRect(hero, 0, 137);
    scrollTo(10);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });

  it('reads the resting height from --site-header-base-height', () => {
    const hero = addHero(85);
    const header = buildHeader();
    header.style.setProperty('--site-header-base-height', '84px');
    watchHeaderScroll(header);
    flushAnimationFrames();
    expect(header.classList.contains('is-scrolled')).toBe(false);

    setRect(hero, 0, 84);
    scrollTo(10);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });

  it('does not depend on the animating bar height', () => {
    addHero(120);
    const header = watch();
    expect(header.classList.contains('is-scrolled')).toBe(true);

    setRect(header, 0, 104);
    scrollTo(11);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });

  it('falls back to 45% of the viewport when the page has no hero', () => {
    const header = watch();

    scrollTo(450);
    expect(header.classList.contains('is-scrolled')).toBe(false);
    scrollTo(451);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });

  it('picks up a hero that is decorated after the header', () => {
    const header = watch();
    scrollTo(451);
    expect(header.classList.contains('is-scrolled')).toBe(true);

    addHero(500);
    scrollTo(452);
    expect(header.classList.contains('is-scrolled')).toBe(false);
  });

  it('ignores a hero that is not in the first section', () => {
    addHero(5000, 1);
    const header = watch();

    scrollTo(451);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });

  it('recomputes the solid state on resize', () => {
    const hero = addHero(500);
    const header = watch();
    expect(header.classList.contains('is-scrolled')).toBe(false);

    setRect(hero, 0, 50);
    window.dispatchEvent(new Event('resize'));
    flushAnimationFrames();
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });
});

describe('header hide on scroll', () => {
  it('hides when scrolling down past the header height and shows when scrolling up', () => {
    const header = watch();
    expect(header.classList.contains('is-hidden')).toBe(false);

    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(true);
    scrollTo(190);
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('ignores movements of 2px or less', () => {
    const header = watch();
    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(true);

    scrollTo(198);
    scrollTo(196);
    expect(header.classList.contains('is-hidden')).toBe(true);
    scrollTo(193);
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('falls back to the resting header height without a hero', () => {
    const header = watch();
    scrollTo(130);
    expect(header.classList.contains('is-hidden')).toBe(false);
    scrollTo(140);
    expect(header.classList.contains('is-hidden')).toBe(true);
  });

  it('stays visible until 60% of the hero has scrolled by', () => {
    addHero(1000);
    const header = watch();

    scrollTo(300);
    scrollTo(600);
    expect(header.classList.contains('is-hidden')).toBe(false);
    scrollTo(610);
    expect(header.classList.contains('is-hidden')).toBe(true);
  });

  it('does not hide on a restored mid-page scroll position', () => {
    defineWindow('scrollY', 2000);
    const header = watch();
    expect(header.classList.contains('is-hidden')).toBe(false);

    window.dispatchEvent(new Event('scroll'));
    flushAnimationFrames();
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('ignores negative scroll positions from rubber-banding', () => {
    const header = watch();
    scrollTo(-30);
    expect(header.classList.contains('is-hidden')).toBe(false);

    scrollTo(200);
    scrollTo(-30);
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('never hides while the menu is open', () => {
    const header = watch();
    header.insertAdjacentHTML('beforeend', '<div class="header-menu-panel is-open"></div>');

    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('never hides while keyboard focus is inside the header', () => {
    const header = watch();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    header.querySelector<HTMLElement>('.header-menu-toggle')?.focus();

    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('still hides after a pointer left focus on a header control', () => {
    const header = watch();
    const toggle = header.querySelector<HTMLElement>('.header-menu-toggle');
    toggle?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    toggle?.focus();

    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(true);
  });

  it('never hides while the language dropdown is open', () => {
    const header = watch();
    header.insertAdjacentHTML('beforeend', '<div class="header-lang-dropdown is-open"></div>');

    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('reveals a hidden header when focus enters it', () => {
    const header = watch();
    scrollTo(200);
    expect(header.classList.contains('is-hidden')).toBe(true);

    header.dispatchEvent(new FocusEvent('focusin'));
    expect(header.classList.contains('is-hidden')).toBe(false);
  });

  it('never hides in the Universal Editor', () => {
    mockIsUniversalEditor.mockReturnValue(true);
    const header = watch();

    scrollTo(500);
    expect(header.classList.contains('is-hidden')).toBe(false);
    expect(header.classList.contains('is-scrolled')).toBe(true);
  });
});
