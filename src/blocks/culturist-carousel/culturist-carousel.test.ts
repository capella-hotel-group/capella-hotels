jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: () => {} }));
jest.mock('@/utils/env.js', () => ({
  getPublishBaseUrl: () => 'https://publish.example',
  isUniversalEditor: () => false,
}));

import decorate from './culturist-carousel';

const NO_OVERLAY = 'culturist-carousel-carousel-col--no-overlay';

function buildBlock(items: string[][]): HTMLElement {
  const block = document.createElement('div');
  block.className = 'culturist-carousel';
  block.innerHTML =
    '<div><div>Prefix</div></div><div><div>Suffix</div></div>' +
    items.map((cells) => `<div>${cells.map((cell) => `<div>${cell}</div>`).join('')}</div>`).join('');
  document.body.append(block);
  return block;
}

const cfItem = {
  name: 'Culturist',
  cardContentReference: [{ title: 'Card', image: { _path: '/content/dam/a.jpg' } }],
};

describe('culturist-carousel overlay toggle', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });
    Element.prototype.scrollIntoView = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { culturistTabDetailsByPath: { item: cfItem } } }),
    }) as jest.Mock;
  });

  const mockObserver = () => {
    const original = window.IntersectionObserver;
    const disconnect = jest.fn();
    const observer = { observe: jest.fn(), disconnect } as unknown as IntersectionObserver;
    let notify: IntersectionObserverCallback | undefined;
    window.IntersectionObserver = jest.fn((callback) => {
      notify = callback;
      return observer;
    }) as unknown as typeof IntersectionObserver;
    return {
      disconnect,
      intersect: (isIntersecting: boolean, top: number, height = 500) =>
        notify!([{ isIntersecting, boundingClientRect: { top, height } } as IntersectionObserverEntry], observer),
      restore: () => {
        if (original) window.IntersectionObserver = original;
        else Reflect.deleteProperty(window, 'IntersectionObserver');
      },
    };
  };

  // Places the block in main's first section, after another block when `after` is given.
  const inFirstSection = (block: HTMLElement, after?: string): void => {
    const main = document.createElement('main');
    const section = document.createElement('div');
    section.className = 'section';
    if (after) {
      const other = document.createElement('div');
      other.className = `${after} block`;
      section.append(other);
    }
    block.classList.add('block');
    section.append(block);
    main.append(section);
    document.body.append(main);
  };

  it('shares one tab request and defers DAM images until the carousel approaches the viewport', async () => {
    const io = mockObserver();
    try {
      const block = buildBlock([['Tab', '/cf/a']]);
      inFirstSection(block, 'hero-video');
      await decorate(block);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const img = block.querySelector<HTMLImageElement>('.culturist-carousel-card-slot-img')!;
      io.intersect(false, 0, 0);
      io.intersect(false, 1820);
      expect(img.hasAttribute('src')).toBe(false);
      io.intersect(true, 1200);
      expect(img.getAttribute('src')).toBe('https://publish.example/content/dam/a.jpg');
      expect(img.fetchPriority).not.toBe('high');
      expect(io.disconnect).toHaveBeenCalled();
    } finally {
      io.restore();
    }
  });

  it('loads the first card image at once with high priority when the carousel is the first block', async () => {
    const io = mockObserver();
    try {
      const block = buildBlock([['Tab', '/cf/a']]);
      inFirstSection(block);
      await decorate(block);
      const img = block.querySelector<HTMLImageElement>('.culturist-carousel-card-slot-img')!;
      expect(img.getAttribute('src')).toBe('https://publish.example/content/dam/a.jpg');
      expect(img.fetchPriority).toBe('high');
    } finally {
      io.restore();
    }
  });

  it('gives the first card image high priority when a later carousel is on screen at load', async () => {
    const io = mockObserver();
    try {
      const block = buildBlock([['Tab', '/cf/a']]);
      inFirstSection(block, 'awards-list');
      await decorate(block);
      const img = block.querySelector<HTMLImageElement>('.culturist-carousel-card-slot-img')!;
      // The browser first reports the still-hidden section: an empty rect that does not intersect.
      io.intersect(false, 0, 0);
      expect(img.hasAttribute('src')).toBe(false);
      io.intersect(true, 192);
      expect(img.getAttribute('src')).toBe('https://publish.example/content/dam/a.jpg');
      expect(img.fetchPriority).toBe('high');
    } finally {
      io.restore();
    }
  });

  it.each([
    [['Tab', '/cf/a'], false],
    [['Tab', '/cf/a', 'true'], false],
    [['Tab', '/cf/a', ''], false],
    [['Tab', '/cf/a', 'false'], true],
  ])('item %j -> no-overlay class %s on initial load', async (cells, hasClass) => {
    const block = buildBlock([cells]);
    await decorate(block);
    const col = block.querySelector('.culturist-carousel-carousel-col');
    expect(col?.classList.contains(NO_OVERLAY)).toBe(hasClass);
    expect(block.querySelectorAll('.culturist-carousel-carousel-card')).toHaveLength(1);
  });

  it.each([
    ['plain string', 'Tea ceremony in Gion'],
    ['rich text html', { html: '<p>Tea ceremony in <b>Gion</b></p>' }],
    ['rich text plaintext', { plaintext: 'Tea ceremony in Gion' }],
  ])('renders a %s card description inside the text overlay', async (_label, description) => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: { ...cfItem, cardContentReference: [{ title: 'Card', description, image: { _path: '/a.jpg' } }] },
          },
        },
      }),
    }) as jest.Mock;
    const block = buildBlock([['Tab', '/cf/a']]);
    await decorate(block);
    const content = block.querySelector('.culturist-carousel-card-content');
    const text = content?.querySelector('.culturist-carousel-card-text');
    expect(text?.querySelector('.culturist-carousel-card-title')?.textContent).toBe('Card');
    expect(text?.querySelector('.culturist-carousel-card-description')?.textContent).toBe('Tea ceremony in Gion');
    expect(content?.classList.contains('culturist-carousel-card-content--has-description')).toBe(true);
  });

  it('renders the location eyebrow above the title', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: { ...cfItem, cardContentReference: [{ title: 'Card', eyebrowLocation: ' Gion, Kyoto ' }] },
          },
        },
      }),
    }) as jest.Mock;
    const block = buildBlock([['Tab', '/cf/a']]);
    await decorate(block);
    const text = block.querySelector('.culturist-carousel-card-text');
    expect(text?.firstElementChild?.className).toBe('culturist-carousel-card-location');
    expect(text?.firstElementChild?.textContent).toBe('Gion, Kyoto');
  });

  it('omits the description element when the card has none', async () => {
    const block = buildBlock([['Tab', '/cf/a']]);
    await decorate(block);
    expect(block.querySelector('.culturist-carousel-card-location')).toBeNull();
    expect(block.querySelector('.culturist-carousel-card-description')).toBeNull();
    expect(block.querySelector('.culturist-carousel-card-content--has-description')).toBeNull();
  });

  it('maps internal Content Fragment links and keeps external destinations unchanged', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: {
              ...cfItem,
              ctaLabel: 'Discover',
              ctaLink: { _path: '/content/capella-hotels/global' },
              ctaExternalLink: 'https://external.example.com/cta',
              ctaOpenInNewTab: true,
              cardContentReference: [
                {
                  title: 'Internal',
                  image: { _path: '/content/dam/internal.jpg' },
                  cardLink: { _path: '/content/capella-hotels/global' },
                },
                {
                  title: 'External',
                  image: { _path: '/content/dam/external.jpg' },
                  cardExternalLink: 'https://external.example.com/card',
                },
              ],
            },
          },
        },
      }),
    }) as jest.Mock;

    const block = buildBlock([['Tab', '/cf/link-resolution']]);
    await decorate(block);

    const cta = block.querySelector<HTMLAnchorElement>('.culturist-carousel-cta-link');
    expect(cta?.getAttribute('href')).toBe('/global');
    expect(cta?.target).toBe('_blank');
    expect(cta?.rel).toBe('noopener noreferrer');
    expect(
      [...block.querySelectorAll<HTMLAnchorElement>(':not([data-clone]) > .culturist-carousel-card-content')].map(
        (link) => link.getAttribute('href'),
      ),
    ).toEqual(['/global', 'https://external.example.com/card']);
  });

  it('marks the leftmost card active so mobile shows its description by default', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: { ...cfItem, cardContentReference: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] },
          },
        },
      }),
    }) as jest.Mock;
    const block = buildBlock([['Tab', '/cf/a']]);
    block.classList.add('noloop');
    await decorate(block);
    const cards = [...block.querySelectorAll('.culturist-carousel-carousel-card')];
    expect(cards.map((card) => card.classList.contains('is-active'))).toEqual([true, false, false]);
  });

  it('hides both arrows when a destination has a single card', async () => {
    const block = buildBlock([['Tab', '/cf/a']]);
    await decorate(block);
    expect(block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-prev')?.hidden).toBe(true);
    expect(block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-next')?.hidden).toBe(true);
    expect(block.querySelector('.culturist-carousel-carousel-card')?.classList.contains('is-active')).toBe(true);
  });

  it('shows the empty state without cards when a destination has none', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { culturistTabDetailsByPath: { item: { ...cfItem, cardContentReference: [null] } } },
      }),
    }) as jest.Mock;
    const block = buildBlock([['Tab', '/cf/a']]);
    await decorate(block);
    const col = block.querySelector('.culturist-carousel-carousel-col');
    expect(col?.classList.contains('culturist-carousel-carousel--empty')).toBe(true);
    expect(block.querySelectorAll('.culturist-carousel-carousel-card')).toHaveLength(0);
  });

  it('disables prev on the first card and next on the last card when looping is turned off', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: { ...cfItem, cardContentReference: [{ title: 'A' }, { title: 'B' }] },
          },
        },
      }),
    }) as jest.Mock;
    const block = buildBlock([['Tab', '/cf/a']]);
    block.classList.add('noloop');
    await decorate(block);
    const track = block.querySelector('.culturist-carousel-carousel-track')!;
    const prev = block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-prev')!;
    const next = block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-next')!;
    const activeIndex = () => [...track.children].findIndex((card) => card.classList.contains('is-active'));
    expect(next.hidden).toBe(false);
    expect([prev.disabled, next.disabled]).toEqual([true, false]);

    next.click();
    expect(activeIndex()).toBe(1);
    expect([prev.disabled, next.disabled]).toEqual([false, true]);

    next.click();
    expect(activeIndex()).toBe(1);

    prev.click();
    expect(activeIndex()).toBe(0);
    expect([prev.disabled, next.disabled]).toEqual([true, false]);
  });

  describe('loop', () => {
    const mockCards = (titles: string[]) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            culturistTabDetailsByPath: {
              item: { ...cfItem, cardContentReference: titles.map((title) => ({ title, cardExternalLink: '/x' })) },
            },
          },
        }),
      }) as jest.Mock;
    };
    const activeTitle = (block: HTMLElement) =>
      block.querySelector('.culturist-carousel-carousel-card.is-active .culturist-carousel-card-title')?.textContent;

    it('adds no clones and hides the arrows for a single card', async () => {
      mockCards(['A']);
      const block = buildBlock([['Tab', '/cf/a']]);
      block.classList.add('loop');
      await decorate(block);
      expect(block.querySelectorAll('.culturist-carousel-carousel-card')).toHaveLength(1);
      expect(block.querySelector('[data-clone]')).toBeNull();
      expect(block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-next')?.hidden).toBe(true);
    });

    it.each([[['A', 'B']], [['A', 'B', 'C']], [['A', 'B', 'C', 'D']]])(
      'surrounds %j with hidden, untabbable whole-set clones',
      async (titles) => {
        mockCards(titles);
        const block = buildBlock([['Tab', '/cf/a']]);
        block.classList.add('loop');
        await decorate(block);
        const track = block.querySelector('.culturist-carousel-carousel-track')!;
        const all = [...track.querySelectorAll<HTMLElement>('.culturist-carousel-carousel-card')];
        const real = all.filter((card) => !card.hasAttribute('data-clone'));
        const perSide = (all.length - real.length) / 2;
        expect(real.map((card) => card.textContent)).toEqual(titles);
        expect(perSide % titles.length).toBe(0);
        expect(all.slice(0, perSide).every((card) => card.hasAttribute('data-clone'))).toBe(true);
        expect(all.slice(-perSide).every((card) => card.hasAttribute('data-clone'))).toBe(true);
        expect(all.map((card) => card.textContent)).toEqual(
          all.map((_, i) => titles[(i - perSide + 99 * titles.length) % titles.length]),
        );
        track.querySelectorAll('[data-clone]').forEach((clone) => {
          expect(clone.getAttribute('aria-hidden')).toBe('true');
          expect(clone.querySelector('a')?.getAttribute('tabindex')).toBe('-1');
        });
        expect(real[0]!.classList.contains('is-active')).toBe(true);
        expect(track.classList.contains('is-looping')).toBe(true);
      },
    );

    it('keeps both arrows enabled and steps through the clones in order', async () => {
      mockCards(['A', 'B', 'C']);
      const block = buildBlock([['Tab', '/cf/a']]);
      block.classList.add('loop');
      await decorate(block);
      const prev = block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-prev')!;
      const next = block.querySelector<HTMLButtonElement>('.culturist-carousel-carousel-next')!;
      const seen: (string | null | undefined)[] = [];
      for (let i = 0; i < 4; i += 1) {
        next.click();
        seen.push(activeTitle(block));
        expect([prev.disabled, next.disabled]).toEqual([false, false]);
      }
      expect(seen).toEqual(['B', 'C', 'A', 'B']);
      seen.length = 0;
      for (let i = 0; i < 5; i += 1) {
        prev.click();
        seen.push(activeTitle(block));
      }
      expect(seen).toEqual(['A', 'C', 'B', 'A', 'C']);
    });
  });

  describe('defaults', () => {
    const mockCards = (titles: string[]) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            culturistTabDetailsByPath: {
              item: { ...cfItem, cardContentReference: titles.map((title) => ({ title })) },
            },
          },
        }),
      }) as jest.Mock;
    };
    const activeTitle = (block: HTMLElement) =>
      block.querySelector('.culturist-carousel-carousel-card.is-active .culturist-carousel-card-title')?.textContent;

    beforeEach(() => {
      jest.useFakeTimers();
      window.matchMedia = jest.fn().mockReturnValue({ matches: false });
      mockCards(['A', 'B', 'C']);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('loops and autoplays after a 3 second rest without a play/pause button when nothing is authored', async () => {
      const block = buildBlock([['Tab', '/cf/a']]);
      await decorate(block);
      expect(block.querySelector('[data-clone]')).not.toBeNull();
      expect(block.querySelector('.culturist-carousel-carousel-autoplay')).toBeNull();
      expect(activeTitle(block)).toBe('A');

      await jest.advanceTimersByTimeAsync(2900);
      expect(activeTitle(block)).toBe('A');
      await jest.advanceTimersByTimeAsync(200);
      expect(activeTitle(block)).toBe('B');
    });

    it('rests for the delay after a slide has finished before advancing again', async () => {
      const block = buildBlock([['Tab', '/cf/a']]);
      await decorate(block);

      await jest.advanceTimersByTimeAsync(3100);
      expect(activeTitle(block)).toBe('B');
      // 2.6s sliding + 3s resting
      await jest.advanceTimersByTimeAsync(5400);
      expect(activeTitle(block)).toBe('B');
      await jest.advanceTimersByTimeAsync(200);
      expect(activeTitle(block)).toBe('C');
    });

    it('lets authors turn looping and autoplay off', async () => {
      const block = buildBlock([['Tab', '/cf/a']]);
      block.classList.add('noloop', 'autoplay-off');
      await decorate(block);
      expect(block.querySelector('[data-clone]')).toBeNull();

      await jest.advanceTimersByTimeAsync(10000);
      expect(activeTitle(block)).toBe('A');
    });

    it('keeps an authored autoplay interval', async () => {
      const block = buildBlock([['Tab', '/cf/a']]);
      block.classList.add('autoplay-8s');
      await decorate(block);

      await jest.advanceTimersByTimeAsync(4100);
      expect(activeTitle(block)).toBe('A');
      await jest.advanceTimersByTimeAsync(4000);
      expect(activeTitle(block)).toBe('B');
    });
  });

  it('updates the class when switching tabs', async () => {
    jest.useFakeTimers();
    const block = buildBlock([
      ['One', '/cf/a', 'true'],
      ['Two', '/cf/b', 'false'],
    ]);
    await decorate(block);
    const col = block.querySelector('.culturist-carousel-carousel-col')!;
    const options = block.querySelectorAll<HTMLElement>('.culturist-carousel-destination-option');
    expect(col.classList.contains(NO_OVERLAY)).toBe(false);

    options[1].click();
    await jest.advanceTimersByTimeAsync(500);
    expect(col.classList.contains(NO_OVERLAY)).toBe(true);

    options[0].click();
    await jest.advanceTimersByTimeAsync(500);
    expect(col.classList.contains(NO_OVERLAY)).toBe(false);
    jest.useRealTimers();
  });

  describe('SEO heading', () => {
    const DYNAMIC_HEADING = 'Meet Your Kyoto Culturist';
    // Field rows after prefix/suffix as delivered; older blocks omit rows for fields they never stored
    const ITEMS =
      '<div><div>Kyoto</div><div>/cf/a</div><div>true</div></div>' +
      '<div><div>Singapore</div><div>/cf/b</div><div>false</div></div>';
    const buildWithFieldRows = (fieldCells: string[], legacyImage = false) => {
      const block = document.createElement('div');
      block.className = 'culturist-carousel';
      block.innerHTML =
        (legacyImage ? '<div><div><picture><img src="/a.jpg" alt=""></picture></div></div>' : '') +
        '<div><div>Meet Your</div></div><div><div>Culturist</div></div>' +
        fieldCells.map((cell) => `<div><div>${cell}</div></div>`).join('') +
        ITEMS;
      document.body.append(block);
      return block;
    };

    it('mirrors the title and follows the selected destination', async () => {
      jest.useFakeTimers();
      const block = buildWithFieldRows(['culturists']);
      await decorate(block);
      const heading = block.querySelector('h2.culturist-carousel-seo-heading');
      expect(block.firstElementChild).toBe(heading);
      expect(heading?.textContent).toBe(DYNAMIC_HEADING);

      block.querySelectorAll<HTMLElement>('.culturist-carousel-destination-option')[1]!.click();
      await jest.advanceTimersByTimeAsync(500);
      expect(heading?.textContent).toBe('Meet Your Singapore Culturist');
      expect(block.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(1);
      jest.useRealTimers();
    });

    it('skips an empty suffix', async () => {
      const block = document.createElement('div');
      block.className = 'culturist-carousel';
      block.innerHTML =
        '<div><div>Meet Your</div></div><div><div></div></div><div><div>Kyoto</div><div>/cf/a</div></div>';
      document.body.append(block);
      await decorate(block);
      expect(block.querySelector('.culturist-carousel-seo-heading')?.textContent).toBe('Meet Your Kyoto');
    });

    // Legacy rows from the removed seoHeading field must not override the heading or become destinations
    it.each([
      ['no field rows', [], ''],
      ['empty id only', [''], ''],
      ['id only', ['culturists'], 'culturists'],
      ['legacy h2 only (no id row)', ['<h2>Meet our Culturists</h2>'], ''],
      ['legacy plain-text heading only (no id row)', ['Meet our Culturists'], ''],
      ['legacy single-word heading only (no id row)', ['Culturists'], ''],
      ['legacy type-only "h2" (no id row)', ['h2'], ''],
      ['empty id + legacy h2', ['', '<h2>Meet our Culturists</h2>'], ''],
      ['id + legacy h2', ['culturists', '<h2>Meet our Culturists</h2>'], 'culturists'],
      ['id + legacy plain-text heading', ['culturists', 'Meet our Culturists'], 'culturists'],
      ['id + legacy empty heading', ['culturists', ''], 'culturists'],
      ['id + legacy type-only "h2"', ['culturists', 'h2'], 'culturists'],
    ])('%s -> keeps the id, dynamic heading and destinations', async (_label, cells, id) => {
      const block = buildWithFieldRows(cells as string[]);
      await decorate(block);
      expect(block.id).toBe(id);
      const headings = block.querySelectorAll('h1, h2, h3, h4, h5, h6');
      expect(headings).toHaveLength(1);
      expect(headings[0]?.className).toBe('culturist-carousel-seo-heading');
      expect(headings[0]?.textContent).toBe(DYNAMIC_HEADING);
      expect(block.firstElementChild).toBe(headings[0]);
      const options = [...block.querySelectorAll('.culturist-carousel-destination-option')];
      expect(options.map((option) => option.textContent)).toEqual(['Kyoto', 'Singapore']);
      expect(block.querySelector('.culturist-carousel-title-top')?.textContent).toBe('Meet Your');
      expect(block.querySelector('.culturist-carousel-title-bottom')?.textContent).toBe('Culturist');
    });

    it('still skips the legacy image row before the title fields', async () => {
      const block = buildWithFieldRows(['culturists', '<h2>Meet our Culturists</h2>'], true);
      await decorate(block);
      expect(block.id).toBe('culturists');
      expect(block.querySelector('.culturist-carousel-seo-heading')?.textContent).toBe(DYNAMIC_HEADING);
      expect(block.querySelectorAll('.culturist-carousel-destination-option')).toHaveLength(2);
    });

    it('uses Universal Editor instrumentation to tell the field rows apart', async () => {
      const block = buildWithFieldRows([]);
      const items = block.querySelectorAll(':scope > div')[2]!;
      items.insertAdjacentHTML(
        'beforebegin',
        '<div><div data-aue-prop="seoHeading"><h2>Meet our Culturists</h2></div></div>',
      );
      await decorate(block);
      expect(block.id).toBe('');
      expect(block.querySelector('.culturist-carousel-seo-heading')?.textContent).toBe(DYNAMIC_HEADING);
      expect(block.querySelectorAll('.culturist-carousel-destination-option')).toHaveLength(2);
    });
  });
});
