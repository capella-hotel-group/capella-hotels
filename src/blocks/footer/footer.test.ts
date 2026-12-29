import { getMetadata } from '@/app/aem.js';
import { loadFragment } from '@/blocks/fragment/fragment.js';
import decorate, { initFooterReveal } from './footer';

jest.mock('@/app/aem.js', () => ({
  getMetadata: jest.fn(() => '/footer'),
}));

jest.mock('@/blocks/fragment/fragment.js', () => ({
  loadFragment: jest.fn(),
}));

jest.mock('@/app/scripts.js', () => ({
  moveInstrumentation: jest.fn(),
  SUPPORTED_SITES: ['global', 'singapore'],
  DEFAULT_SITE_SEGMENT: 'global',
  LANG_MAP: { en: 'English' },
  VALID_LANG_PRIMARIES: new Set(['en']),
}));

const mockLoadFragment = jest.mocked(loadFragment);

function createFragment(withSeparators: boolean, visibleInPublish = false, omit: string[] = []): HTMLElement {
  const fragment = document.createElement('main');
  const pieces = [
    '<div class="footer"><div><div>clean-white</div></div></div>',
    '<div class="footer-contact-info">Contact details</div>',
    '<div class="footer-social">Social links</div>',
    '<div class="footer-nav-columns">Navigation links</div>',
    '<div class="newsletter-form">Newsletter signup</div>',
    '<div class="footer-legal">Legal links</div>',
  ].filter((piece) => !omit.some((name) => piece.includes(`class="${name}"`)));
  fragment.innerHTML = pieces
    .map(
      (piece) =>
        `<div class="section">${piece}${
          withSeparators
            ? `<div class="separator-wrapper"><div class="separator block${
                visibleInPublish ? '' : ' separator--publish-hidden'
              } separator--with-line" data-aue-model="separator">
              <div><div>100px</div></div><div><div>80px</div></div>
              <div><div>${visibleInPublish}</div></div><div><div>true</div></div>
            </div></div>`
            : ''
        }</div>`,
    )
    .join('');
  return fragment;
}

async function buildFooter(fragment: HTMLElement): Promise<HTMLElement> {
  const landmark = document.createElement('footer');
  const block = document.createElement('div');
  block.className = 'footer block';
  landmark.append(block);
  document.body.append(landmark);
  mockLoadFragment.mockResolvedValueOnce(fragment);
  await decorate(block);
  return block;
}

function layout(footer: HTMLElement): string[] {
  return [...footer.querySelector('.footer-inner')!.children].map((el) =>
    el.classList.contains('footer-divider') ? `divider:${(el as HTMLElement).dataset.after}` : el.className,
  );
}

describe('footer divider order', () => {
  afterEach(() => {
    document.body.replaceChildren();
    jest.clearAllMocks();
  });

  it('puts dividers after contact block, nav and newsletter in DOM order', async () => {
    expect(layout(await buildFooter(createFragment(false)))).toEqual([
      'footer-contact',
      'footer-social',
      'divider:social',
      'footer-nav-columns',
      'divider:nav',
      'footer-newsletter',
      'divider:newsletter',
      'footer-legal',
    ]);
  });

  it.each([
    [
      ['footer-social'],
      [
        'footer-contact',
        'divider:contact',
        'footer-nav-columns',
        'divider:nav',
        'footer-newsletter',
        'divider:newsletter',
        'footer-legal',
      ],
    ],
    [
      ['newsletter-form'],
      ['footer-contact', 'footer-social', 'divider:social', 'footer-nav-columns', 'divider:nav', 'footer-legal'],
    ],
    [
      ['footer-contact-info'],
      [
        'footer-social',
        'divider:social',
        'footer-nav-columns',
        'divider:nav',
        'footer-newsletter',
        'divider:newsletter',
        'footer-legal',
      ],
    ],
    [['footer-contact-info', 'footer-social', 'footer-nav-columns', 'newsletter-form'], ['footer-legal']],
  ])('skips dividers for omitted groups %p', async (omit, expected) => {
    expect(layout(await buildFooter(createFragment(false, false, omit)))).toEqual(expected);
  });
});

describe('footer separators', () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.classList.remove('adobe-ue-edit');
    jest.clearAllMocks();
  });

  it.each([false, true])(
    'keeps the assembled footer unchanged with separators (visibleInPublish=%s)',
    async (visibleInPublish) => {
      const baseline = await buildFooter(createFragment(false));
      const fragment = createFragment(true, visibleInPublish);
      const footer = await buildFooter(fragment);

      expect(footer.innerHTML).toBe(baseline.innerHTML);
      expect(footer.querySelector('.separator, .separator-wrapper')).toBeNull();
      expect(footer.querySelectorAll('.footer-divider')).toHaveLength(3);
      expect(fragment.querySelectorAll('[data-aue-model="separator"]')).toHaveLength(6);
    },
  );

  it('does not pull authoring separators into the assembled footer in UE', async () => {
    document.documentElement.classList.add('adobe-ue-edit');
    const fragment = createFragment(true);

    const footer = await buildFooter(fragment);

    expect(footer.querySelector('.separator')).toBeNull();
    expect(footer.querySelector('.footer-contact-info')?.textContent).toBe('Contact details');
    expect(fragment.querySelectorAll('[data-aue-model="separator"]')).toHaveLength(6);
  });

  it('ignores component matches inside separators while assembling the DOM', async () => {
    const baseline = await buildFooter(createFragment(false));
    const fragment = createFragment(true, true);
    const separator = document.createElement('div');
    separator.className = 'separator';
    separator.innerHTML = createFragment(false).innerHTML;
    fragment.prepend(separator);
    const originalSeparator = separator.innerHTML;

    const footer = await buildFooter(fragment);

    expect(footer.innerHTML).toBe(baseline.innerHTML);
    expect(footer.querySelector('.separator, .separator-wrapper')).toBeNull();
    expect(separator.innerHTML).toBe(originalSeparator);
    expect(fragment.contains(separator)).toBe(true);
  });

  it('leaves the authored footer page unchanged outside the footer landmark', async () => {
    const fragment = createFragment(true);
    document.body.append(fragment);
    const block = fragment.querySelector<HTMLElement>('.footer')!;
    const original = fragment.innerHTML;

    await decorate(block);

    expect(fragment.innerHTML).toBe(original);
    expect(loadFragment).not.toHaveBeenCalled();
    expect(getMetadata).not.toHaveBeenCalled();
  });
});

describe('initFooterReveal', () => {
  let footer: HTMLElement;
  let main: HTMLElement;
  let link: HTMLAnchorElement;

  function setHeight(el: HTMLElement, prop: 'offsetHeight' | 'offsetTop', value: number): void {
    Object.defineProperty(el, prop, { configurable: true, value });
  }

  function setRect(el: Element, rect: Partial<DOMRect>): void {
    el.getBoundingClientRect = () => ({ top: 0, bottom: 0, ...rect }) as DOMRect;
  }

  beforeEach(() => {
    const header = document.createElement('header');
    main = document.createElement('main');
    footer = document.createElement('footer');
    link = document.createElement('a');
    link.href = '#';
    footer.append(link);
    document.body.append(header, main, footer);
    setHeight(header, 'offsetHeight', 100);
    setHeight(main, 'offsetTop', 0);
    setHeight(main, 'offsetHeight', 3000);
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 4000 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
    window.scrollTo = jest.fn();
  });

  afterEach(() => {
    document.body.replaceChildren();
    document.body.classList.remove('adobe-ue-edit');
    document.documentElement.classList.remove('adobe-ue-edit');
  });

  it('clamps --footer-stick so a tall footer sticks under the header', () => {
    setHeight(footer, 'offsetHeight', 1000);
    initFooterReveal(footer);
    expect(footer.style.getPropertyValue('--footer-stick')).toBe('-300px');
  });

  it('uses 0px when the footer fits in the viewport', () => {
    setHeight(footer, 'offsetHeight', 400);
    initFooterReveal(footer);
    expect(footer.style.getPropertyValue('--footer-stick')).toBe('0px');
  });

  it('recomputes on window resize', () => {
    setHeight(footer, 'offsetHeight', 1000);
    initFooterReveal(footer);
    window.innerHeight = 600;
    window.dispatchEvent(new Event('resize'));
    expect(footer.style.getPropertyValue('--footer-stick')).toBe('-500px');
  });

  it('scrolls a covered footer into view on focusin', () => {
    setHeight(footer, 'offsetHeight', 1000);
    setRect(main, { bottom: 700 });
    setRect(link, { top: 650 });
    initFooterReveal(footer);
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 2900, behavior: 'smooth' });
  });

  it('does not scroll when the focused element is already uncovered', () => {
    setHeight(footer, 'offsetHeight', 1000);
    setRect(main, { bottom: 500 });
    setRect(link, { top: 650 });
    initFooterReveal(footer);
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('does nothing in Universal Editor', () => {
    document.documentElement.classList.add('adobe-ue-edit');
    setHeight(footer, 'offsetHeight', 1000);
    initFooterReveal(footer);
    expect(footer.style.getPropertyValue('--footer-stick')).toBe('');
  });
});
