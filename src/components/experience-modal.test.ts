import { createExperienceModal } from './experience-modal';
import type { ExperienceCard } from '@/types/experience.js';

jest.mock('@/app/aem.js', () => ({ loadCSS: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/utils/env.js', () => ({
  resolveDAMUrl: (path: string) => path,
}));

const card = (modalDetails: ExperienceCard['modalDetails'] = {}): ExperienceCard => ({
  cardHeadline: 'Experience',
  cardLocationTag: ['capella-hotels:destination/singapore'],
  modalDetails: {
    modalFeatureImageAsset: { _path: '/feature.jpg' },
    modalDescription: { html: '<p>Details</p>' },
    ...modalDetails,
  },
});

beforeEach(() => {
  document.body.replaceChildren();
});

it.each(['square', 'wide'])('maps the optional internal CTA in the %s popup', async (variant) => {
  const modal = createExperienceModal({
    testIdPrefix: 'experience-events-grid',
    rootTestId: 'experience-events-grid-modal',
    showModalEyebrow: true,
    showModalCategoryTag: true,
  });
  await modal.open(
    card({
      modalImageAspectRatioVariant: variant,
      modalCtaLabel: 'Discover',
      modalCtaUrlInternal: {
        _path: '/content/capella-hotels/global.html',
        _publishUrl: 'https://publish.example.com/content/capella-hotels/global.html',
      },
      openInNewTab: true,
    }),
    'Culture',
    'Singapore',
  );
  const cta = document.querySelector<HTMLAnchorElement>('[data-testid="experience-events-grid-modal-cta"]')!;
  expect(cta.getAttribute('href')).toBe('/global');
  expect(cta.target).toBe('_blank');
  expect(cta.rel).toBe('noopener noreferrer');
  expect(document.querySelector('[data-testid="experience-events-grid-modal"]')).not.toBeNull();
});

it('does not resolve a CTA URL when its label is blank', async () => {
  const modal = createExperienceModal({ testIdPrefix: 'filters-grid', showModalCategoryTag: true });
  await modal.open(card({ modalCtaLabel: ' ', modalCtaUrlInternal: { _path: 'http://[' } }), '');
  expect(document.querySelector('.filters-grid-modal-cta')).toBeNull();
  expect(document.querySelector('.filters-grid-modal-no-cta')).not.toBeNull();
});

it.each(['square', 'wide'])('switches carousel slides and traps focus in the %s popup', async (variant) => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  const modal = createExperienceModal({
    testIdPrefix: 'experience-events-grid',
    rootTestId: 'experience-events-grid-modal',
    imageTestId: 'experience-events-grid-modal-image',
  });
  await modal.open(
    card({
      modalImageAspectRatioVariant: variant,
      carouselImages: [{ _path: '/first.jpg' }, { _path: '/second.jpg' }],
    }),
    '',
    '',
    false,
  );
  const dots = [...document.querySelectorAll<HTMLButtonElement>('.filters-grid-modal-pagination button')];
  expect(dots).toHaveLength(variant === 'wide' ? 3 : 2);
  expect(dots.every((dot) => dot.dataset.testid === 'experience-events-grid-modal-image')).toBe(true);
  dots[1]!.click();
  expect(dots[1]!.getAttribute('aria-pressed')).toBe('true');
  const active = document.querySelectorAll<HTMLImageElement>(
    '.filters-grid-modal-carousel img:not([hidden]), .filters-grid-modal-banner-slider img:not([hidden])',
  );
  expect(active).toHaveLength(1);
  const close = document.querySelector<HTMLButtonElement>('[data-testid="experience-events-grid-modal-close"]')!;
  close.focus();
  close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(dots[dots.length - 1]);
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(close);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(document.querySelector<HTMLElement>('[data-testid="experience-events-grid-modal"]')!.hidden).toBe(true);
  expect(document.activeElement).toBe(trigger);
});

it.each(['square', 'wide'])('cycles carousel images with the arrows in the %s popup', async (variant) => {
  const modal = createExperienceModal({ testIdPrefix: 'filters-grid', imageTestId: 'filters-grid-modal-image' });
  await modal.open(
    card({
      modalImageAspectRatioVariant: variant,
      carouselImages: [{ _path: '/first.jpg' }, { _path: '/second.jpg' }],
    }),
    '',
    '',
    false,
  );
  const pressed = () =>
    [...document.querySelectorAll('.filters-grid-modal-pagination button')].findIndex(
      (dot) => dot.getAttribute('aria-pressed') === 'true',
    );
  const last = document.querySelectorAll('.filters-grid-modal-pagination button').length - 1;
  document.querySelector<HTMLButtonElement>('[data-testid="filters-grid-modal-previous"]')!.click();
  expect(pressed()).toBe(last);
  document.querySelector<HTMLButtonElement>('[data-testid="filters-grid-modal-next"]')!.click();
  expect(pressed()).toBe(0);
  expect(
    document.querySelectorAll(
      '.filters-grid-modal-carousel img:not([hidden]), .filters-grid-modal-banner-slider img:not([hidden])',
    ),
  ).toHaveLength(1);
});

it('strips unsafe markup and respects the independent popup overlay setting', async () => {
  const modal = createExperienceModal({ testIdPrefix: 'experience-events-grid', showModalEyebrow: true });
  await modal.open(
    card({
      modalFeatureImageDarkImageOverlay: false,
      modalDescription: { html: '<p onclick="alert(1)">Details <a href="javascript:alert(1)">link</a></p>' },
    }),
    '',
    'Singapore',
    false,
  );
  const description = document.querySelector('.filters-grid-modal-description')!;
  expect(description.querySelector('[onclick], a[href]')).toBeNull();
  expect(description.textContent).toBe('Details link');
  expect(document.querySelector('.filters-grid-modal-no-overlay')).not.toBeNull();
});

it('keeps eyebrow and category visibility independently configurable', async () => {
  const modal = createExperienceModal({
    testIdPrefix: 'filters-grid',
    showModalEyebrow: false,
    showModalCategoryTag: true,
  });
  await modal.open(
    card({ modalCtaLabel: 'Discover', modalCtaUrlType: 'external', modalCtaUrlExternal: 'https://example.com' }),
    'Culture',
    'Singapore',
  );
  expect(document.querySelector('.filters-grid-modal-eyebrow')).toBeNull();
  expect(document.querySelector('.filters-grid-modal-category')?.textContent).toBe('Culture');
  expect(document.querySelector('[data-testid="filters-grid-modal-close"]')).not.toBeNull();
  expect(document.querySelector('[data-testid="filters-grid-modal-cta"]')).not.toBeNull();
});
jest.mock('@/utils/tag-title.js', () => ({ setTagTitle: jest.fn() }));

describe('anchored popup', () => {
  const anchorAt = (rect: { left: number; top: number; width: number; height?: number }) => {
    const anchor = document.createElement('div');
    anchor.getBoundingClientRect = () => rect as DOMRect;
    document.body.append(anchor);
    return anchor;
  };
  const panel = () => document.querySelector<HTMLElement>('.filters-grid-modal-panel')!;

  beforeEach(() => {
    jest.spyOn(window, 'scrollBy').mockImplementation(() => {});
  });

  afterEach(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    jest.restoreAllMocks();
  });

  it('positions the popup over its anchor', async () => {
    const modal = createExperienceModal({
      testIdPrefix: 'filters-grid',
      anchor: anchorAt({ left: 600, top: 100, width: 760 }),
    });
    await modal.open(card(), '');
    expect(document.querySelector('.filters-grid-modal')!.classList.contains('filters-grid-modal-anchored')).toBe(true);
    expect(panel().style.getPropertyValue('--filters-grid-modal-left')).toBe('600px');
    expect(panel().style.getPropertyValue('--filters-grid-modal-top')).toBe('100px');
    expect(panel().style.getPropertyValue('--filters-grid-modal-width')).toBe('760px');
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  it('scrolls an off-screen anchor to 24px from the top before opening', async () => {
    const modal = createExperienceModal({
      testIdPrefix: 'filters-grid',
      anchor: anchorAt({ left: 0, top: -200, width: 700 }),
    });
    await modal.open(card(), '');
    expect(window.scrollBy).toHaveBeenCalledWith({ top: -224 });
  });

  it('scrolls when the popup content would not fit below its anchor', async () => {
    const modal = createExperienceModal({
      testIdPrefix: 'filters-grid',
      anchor: anchorAt({ left: 0, top: 100, width: 700 }),
    });
    Object.defineProperty(panel(), 'scrollHeight', { value: 700 });
    await modal.open(card(), '');
    // Only as far as needed: the 700px popup ends 24px above the 768px viewport bottom.
    expect(window.scrollBy).toHaveBeenCalledWith({ top: 56 });
  });

  it('does not scroll or position below desktop', async () => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    const modal = createExperienceModal({
      testIdPrefix: 'filters-grid',
      anchor: anchorAt({ left: 0, top: -200, width: 700 }),
    });
    await modal.open(card(), '');
    window.dispatchEvent(new Event('resize'));
    expect(window.scrollBy).not.toHaveBeenCalled();
    expect(panel().style.getPropertyValue('--filters-grid-modal-top')).toBe('');
    delete (window as Partial<Window>).matchMedia;
  });

  it('measures the anchor after locking page scroll', async () => {
    const anchor = anchorAt({ left: 600, top: 100, width: 760 });
    const locked: boolean[] = [];
    anchor.getBoundingClientRect = () => {
      locked.push(document.body.classList.contains('filters-grid-modal-open'));
      return { left: 600, top: 100, width: 760 } as DOMRect;
    };
    const modal = createExperienceModal({ testIdPrefix: 'filters-grid', anchor });
    await modal.open(card(), '');
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.every(Boolean)).toBe(true);
  });

  it('follows the anchor on resize only while open', async () => {
    const rect = { left: 600, top: 100, width: 760 };
    const modal = createExperienceModal({ testIdPrefix: 'filters-grid', anchor: anchorAt(rect) });
    await modal.open(card(), '');
    await modal.open(card(), '');
    Object.assign(rect, { left: 464, width: 656 });
    window.dispatchEvent(new Event('resize'));
    expect(panel().style.getPropertyValue('--filters-grid-modal-width')).toBe('656px');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    Object.assign(rect, { width: 500 });
    window.dispatchEvent(new Event('resize'));
    expect(panel().style.getPropertyValue('--filters-grid-modal-width')).toBe('656px');
  });

  it('leaves popups without an anchor unpositioned', async () => {
    const modal = createExperienceModal({ testIdPrefix: 'experience-events-grid' });
    await modal.open(card(), '');
    expect(document.querySelector('.filters-grid-modal-anchored')).toBeNull();
    expect(panel().getAttribute('style')).toBeNull();
  });

  describe('open and close animation', () => {
    const overlay = () => document.querySelector<HTMLElement>('.filters-grid-modal')!;
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
    });

    it('adds the open state after showing the anchored popup', async () => {
      const modal = createExperienceModal({
        testIdPrefix: 'filters-grid',
        anchor: anchorAt({ left: 600, top: 100, width: 760 }),
      });
      await modal.open(card(), '');
      expect(overlay().hidden).toBe(false);
      expect(overlay().classList.contains('is-open')).toBe(true);
    });

    it('animates the anchored popup out before hiding it', async () => {
      const modal = createExperienceModal({
        testIdPrefix: 'filters-grid',
        anchor: anchorAt({ left: 600, top: 100, width: 760 }),
      });
      await modal.open(card(), '');
      escape();
      expect(overlay().classList.contains('is-open')).toBe(false);
      expect(overlay().hidden).toBe(false);
      expect(document.body.classList.contains('filters-grid-modal-open')).toBe(true);
      jest.advanceTimersByTime(550);
      expect(overlay().hidden).toBe(true);
      expect(document.body.classList.contains('filters-grid-modal-open')).toBe(false);
    });

    it('keeps the popup open when reopened during the close animation', async () => {
      const modal = createExperienceModal({
        testIdPrefix: 'filters-grid',
        anchor: anchorAt({ left: 600, top: 100, width: 760 }),
      });
      await modal.open(card(), '');
      escape();
      jest.advanceTimersByTime(200);
      await modal.open(card(), '');
      jest.advanceTimersByTime(550);
      expect(overlay().hidden).toBe(false);
      expect(overlay().classList.contains('is-open')).toBe(true);
      expect(panel().querySelector('.filters-grid-modal-content')).not.toBeNull();
    });

    it('returns focus to the card reopened during the close animation', async () => {
      const first = document.createElement('button');
      const second = document.createElement('button');
      document.body.append(first, second);
      const modal = createExperienceModal({
        testIdPrefix: 'filters-grid',
        anchor: anchorAt({ left: 600, top: 100, width: 760 }),
      });
      first.focus();
      await modal.open(card(), '');
      escape();
      second.focus();
      await modal.open(card(), '');
      escape();
      jest.advanceTimersByTime(550);
      expect(document.activeElement).toBe(second);
    });

    it('covers the anchor while open', async () => {
      const anchor = anchorAt({ left: 600, top: 100, width: 760 });
      const modal = createExperienceModal({ testIdPrefix: 'filters-grid', anchor });
      await modal.open(card(), '');
      expect(anchor.classList.contains('filters-grid-modal-anchor-covered')).toBe(true);
      escape();
      expect(anchor.classList.contains('filters-grid-modal-anchor-covered')).toBe(false);
    });

    it('exposes the anchor height', async () => {
      const modal = createExperienceModal({
        testIdPrefix: 'filters-grid',
        anchor: anchorAt({ left: 600, top: 100, width: 760, height: 568 }),
      });
      await modal.open(card(), '');
      expect(panel().style.getPropertyValue('--filters-grid-modal-anchor-height')).toBe('568px');
    });
  });

  describe('covering card rows', () => {
    // Four rows of three cards: tops 100, 400, 700, 1000; each card 280px tall.
    const listWithRows = () => {
      const anchor = anchorAt({ left: 600, top: 100, width: 760, height: 1180 });
      const items = Array.from({ length: 12 }, (_, index) => {
        const item = document.createElement('li');
        const top = 100 + Math.floor(index / 3) * 300;
        item.getBoundingClientRect = () => ({ top, bottom: top + 280, height: 280 }) as DOMRect;
        item.append(document.createElement('button'));
        return item;
      });
      anchor.append(...items);
      return { anchor, items };
    };

    it('covers only the first two rows when opened without a trigger', async () => {
      const { anchor } = listWithRows();
      const modal = createExperienceModal({ testIdPrefix: 'filters-grid', anchor });
      await modal.open(card(), '');
      expect(panel().style.getPropertyValue('--filters-grid-modal-top')).toBe('100px');
      expect(panel().style.getPropertyValue('--filters-grid-modal-anchor-height')).toBe('580px');
    });

    const withCta = () =>
      card({ modalCtaLabel: 'Discover', modalCtaUrlType: 'external', modalCtaUrlExternal: 'https://example.com' });

    it('centres the popup on the clicked row, kept inside the list', async () => {
      const { anchor, items } = listWithRows();
      const modal = createExperienceModal({ testIdPrefix: 'filters-grid', anchor });
      // Last row (1000-1280): centring would overflow the list, so the 600px popup aligns to the list bottom.
      await modal.open(withCta(), '', '', undefined, items[10]!.querySelector('button')!);
      expect(window.scrollBy).toHaveBeenCalledWith({ top: 536 });
      expect(panel().style.getPropertyValue('--filters-grid-modal-top')).toBe('680px');
      expect(panel().style.getPropertyValue('--filters-grid-modal-anchor-height')).toBe('580px');
    });

    it('centres on a middle row and scrolls only as far as needed', async () => {
      const anchor = anchorAt({ left: 600, top: -200, width: 760, height: 1252 });
      // Row tops -200, 124, 448, 772 (280px cards, 44px gaps): the first row is scrolled off-screen.
      const items = Array.from({ length: 12 }, (_, index) => {
        const item = document.createElement('li');
        const top = -200 + Math.floor(index / 3) * 324;
        item.getBoundingClientRect = () => ({ top, bottom: top + 280, height: 280 }) as DOMRect;
        item.append(document.createElement('button'));
        return item;
      });
      anchor.append(...items);
      const modal = createExperienceModal({ testIdPrefix: 'filters-grid', anchor });
      // Two rows are 604px tall; centring on row 3 (448-728) puts the top at 286.
      await modal.open(withCta(), '', '', undefined, items[7]!.querySelector('button')!);
      expect(window.scrollBy).toHaveBeenCalledWith({ top: 146 });
      expect(panel().style.getPropertyValue('--filters-grid-modal-top')).toBe('286px');
    });

    it('keeps clear of a fixed header when it has to scroll', async () => {
      const header = document.createElement('header');
      header.style.position = 'fixed';
      Object.defineProperty(header, 'offsetHeight', { value: 104 });
      document.body.prepend(header);
      const modal = createExperienceModal({
        testIdPrefix: 'filters-grid',
        anchor: anchorAt({ left: 600, top: -200, width: 760 }),
      });
      await modal.open(card(), '');
      expect(window.scrollBy).toHaveBeenCalledWith({ top: -328 });
    });
  });
});
