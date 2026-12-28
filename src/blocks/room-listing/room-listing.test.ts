import decorate from './room-listing';

jest.mock(
  '@/app/scripts.js',
  () => ({
    moveInstrumentation: (source: HTMLElement, target: HTMLElement | null) => {
      [...source.attributes]
        .filter(({ name }) => name.startsWith('data-aue-'))
        .forEach(({ name, value }) => {
          target?.setAttribute(name, value);
          source.removeAttribute(name);
        });
    },
  }),
  { virtual: true },
);

jest.mock('@/utils/env.js', () => ({
  getBasePathBasedOnEnv: () => 'https://publish.example',
  isUniversalEditor: () => true,
  resolveDAMUrl: (src: string) => `https://publish.example${src}`,
}));

jest.mock('@/utils/tags.js', () => ({
  normalizeTag: (value: string) => {
    const tag = value.trim();
    if (!tag.startsWith('/content/cq:tags/')) return tag;
    const [namespace, ...segments] = tag.slice('/content/cq:tags/'.length).split('/');
    return `${namespace}:${segments.join('/')}`;
  },
  fetchTagChildren: jest.fn(
    async () =>
      new Map([
        ['capella-hotels:accomodation/suites', 'Suites'],
        ['capella-hotels:accomodation/rooms', 'Rooms'],
      ]),
  ),
}));

const ROOT = 'capella-hotels:accomodation';
const FOLDER = '/content/dam/capella-hotels/assets/fragments/listing-fragments/accomodation/en';
const FOLDER_CELL = `<a href="${FOLDER}">${FOLDER}</a>`;

// mirrors one item of the PageListing persisted query
function room(index: number, category: 'rooms' | 'suites', extra: Record<string, unknown> = {}) {
  return {
    _path: `${FOLDER}/room-${index}`,
    category: [`${ROOT}/${category}`],
    title: `Room ${index}`,
    description: { plaintext: `Description ${index}` },
    carouselImages: [
      { _path: `/content/dam/img/${index}.jpg`, _publishUrl: `https://publish.example/img/${index}.jpg` },
    ],
    carouselImageAltText: `Room ${index} alt`,
    specifications: { size: '77 m²', guests: '2 adults', view: 'Sea' },
    availabilityctalabel: 'Check availability',
    availabilityCtaExternalLink: 'https://booking.example/',
    availabilityCtaOpenInNewTab: false,
    detailsCtaLabel: 'Discover',
    detailsCtaInternalLink: { _path: `/content/capella-hotels/global/en/rooms/${index}` },
    detailsCtaExternalLink: 'https://ignored.example/',
    detailsCtaOpenInNewTab: true,
    ...extra,
  };
}

function createBlock(itemsPerPage = '3', moreLabel = '', fragmentCell = FOLDER_CELL): HTMLElement {
  const block = document.createElement('div');
  block.className = 'room-listing';
  block.innerHTML = `
    <div><div></div></div>
    <div><div></div></div>
    <div><div>Rooms and suites</div></div>
    <div><div><p>Unhurried<br>Private living</p></div></div>
    <div><div>true</div></div>
    <div><div>${ROOT}</div></div>
    <div><div>${fragmentCell}</div></div>
    <div><div>${itemsPerPage}</div></div>
    <div><div>${moreLabel}</div></div>`;
  (document.querySelector('.section') ?? document.body).append(block);
  return block;
}

async function render(
  items: unknown[],
  itemsPerPage?: string,
  moreLabel?: string,
  fragmentCell?: string,
): Promise<HTMLElement> {
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ data: { listContentList: { items } } }),
  })) as unknown as typeof fetch;
  const block = createBlock(itemsPerPage, moreLabel, fragmentCell);
  decorate(block);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return block;
}

const visibleCards = (block: HTMLElement) =>
  [...block.querySelectorAll<HTMLElement>('.room-listing-card')].filter((card) => !card.hidden);

describe('room-listing', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: jest.fn(() => ({ matches: true })),
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('renders the title as an h2 and splits soft breaks into one span per line', async () => {
    const block = await render([room(1, 'rooms')]);
    const title = block.querySelector('.room-listing-title')!;
    expect(title.tagName).toBe('H2');
    expect(title.hasAttribute('role')).toBe(false);
    expect(title.querySelector('p')).toBeNull();
    const lines = block.querySelectorAll('.room-listing-title > span');
    expect([...lines].map((line) => line.textContent)).toEqual(['Unhurried', 'Private living']);
  });

  it('pages on the client and falls back to the default Show more label', async () => {
    const block = await render(Array.from({ length: 7 }, (_, index) => room(index + 1, 'rooms')));
    const more = block.querySelector<HTMLButtonElement>('[data-testid="room-listing-show-more"]')!;

    expect(visibleCards(block)).toHaveLength(3);
    expect(more.textContent).toBe('Show more');

    more.click();
    expect(visibleCards(block)).toHaveLength(6);
    more.click();
    expect(visibleCards(block)).toHaveLength(7);
    expect(more.hidden).toBe(true);
  });

  it('orders room types by the data and resets paging when filtering', async () => {
    const items = [...Array.from({ length: 4 }, (_, i) => room(i + 1, 'rooms')), room(5, 'suites'), room(6, 'suites')];
    const block = await render(items, '3', 'Load more');
    const filters = [...block.querySelectorAll<HTMLButtonElement>('[data-testid="room-listing-filter"]')];

    expect(filters.map((button) => button.textContent)).toEqual(['All', 'Rooms', 'Suites']);
    block.querySelector<HTMLButtonElement>('.room-listing-more')!.click();
    filters[2]!.click();

    expect(visibleCards(block).map((card) => card.getAttribute('aria-label'))).toEqual(['Room 5', 'Room 6']);
    expect(filters[2]!.getAttribute('aria-pressed')).toBe('true');
    expect(block.querySelector<HTMLButtonElement>('.room-listing-more')!.hidden).toBe(true);
  });

  it('allows at most three rooms in the comparison', async () => {
    const block = await render(
      Array.from({ length: 5 }, (_, index) => room(index + 1, 'rooms')),
      '5',
    );
    const boxes = [...block.querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')];
    const open = block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!;

    boxes[0]!.click();
    expect(open.disabled).toBe(true);
    boxes[1]!.click();
    boxes[2]!.click();

    expect(open.textContent).toBe('Compare (3)');
    expect(open.disabled).toBe(false);
    expect(block.querySelectorAll('.room-listing-tray-slot')).toHaveLength(3);
    expect(boxes.slice(3).every((box) => box.disabled)).toBe(true);
  });

  it('reads specs from the "key || value" multifield and ignores the legacy JSON', async () => {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    const specs = [
      'size || 109 m² (1,173 sq ft)',
      'Guests ||  2 adults, 1 child ',
      'living space || Bedroom || lounge',
      'bed || King-size',
      'highlights ||',
      'unknown || ignored',
      'no separator',
    ];
    const block = await render([room(1, 'rooms', { specs }), room(2, 'rooms', { specs })]);
    const card = block.querySelector('.room-listing-card')!;

    expect(card.querySelector('.room-listing-spec-size')!.textContent).toBe('109 m² (1,173 sq ft)');
    expect(card.querySelector('.room-listing-spec-guests')!.textContent).toBe('2 adults, 1 child');
    // the legacy JSON view is not merged in once the multifield has entries
    expect(card.querySelector('.room-listing-spec-view')).toBeNull();

    block
      .querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')
      .forEach((box) => box.click());
    block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!.click();
    const rows = Object.fromEntries(
      [...block.querySelectorAll('.room-listing-compare-data')].map((row) => [
        row.children[0]!.textContent,
        row.children[1]!.textContent,
      ]),
    );
    expect(rows).toMatchObject({ Bed: 'King-size', 'Living space': 'Bedroom || lounge', Highlights: '—' });
  });

  it('falls back to the legacy specifications JSON when the multifield has no valid entry', async () => {
    const block = await render([room(1, 'rooms', { specs: ['', 'no separator'] })]);
    const card = block.querySelector('.room-listing-card')!;

    expect(card.querySelector('.room-listing-spec-size')!.textContent).toBe('77 m²');
    expect(card.querySelector('.room-listing-spec-view')!.textContent).toBe('Sea');
  });

  it('lifts its section above later sections while the compare tray shows', async () => {
    const section = document.createElement('div');
    section.className = 'section';
    document.body.append(section);
    const block = await render([room(1, 'rooms'), room(2, 'rooms')]);
    const box = block.querySelector<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')!;
    Object.assign(globalThis, { CSS: { escape: (value: string) => value } });
    jest.useFakeTimers();
    try {
      box.click();
      expect(section.style.zIndex).toBe('3');
      box.click();
      expect(section.style.zIndex).toBe('3');
      jest.advanceTimersByTime(500);
      expect(section.style.zIndex).toBe('');
    } finally {
      jest.useRealTimers();
    }
  });

  it('queries the PageListing persisted query for the authored folder', async () => {
    const block = await render([room(1, 'rooms')]);

    expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toBe(
      `https://publish.example/graphql/execute.json/capella-hotels/PageListing;path=${FOLDER}`,
    );
    expect(visibleCards(block)).toHaveLength(1);
  });

  it('does not query until the author picks a folder', async () => {
    const block = await render([room(1, 'rooms')], '3', '', '');

    expect(global.fetch).not.toHaveBeenCalled();
    expect(block.querySelector('.room-listing-status')?.textContent).toBe('No rooms are available.');
  });

  it('maps fragment CTAs: internal page through paths.json, otherwise the external url', async () => {
    const block = await render([room(1, 'rooms')]);
    const details = block.querySelector<HTMLAnchorElement>('[data-testid="room-listing-discover"]')!;
    const booking = block.querySelector<HTMLAnchorElement>('[data-testid="room-listing-check-availability"]')!;

    expect(details.getAttribute('href')).toBe('/global/en/rooms/1');
    expect(details.target).toBe('_blank');
    expect(booking.getAttribute('href')).toBe('https://booking.example/');
    expect(booking.target).toBe('');
    expect(block.querySelector('.room-listing-card-eyebrow')?.textContent).toBe('Rooms');
  });

  it('drops unsafe urls from the payload', async () => {
    const block = await render([
      room(1, 'rooms', {
        detailsCtaInternalLink: null,
        detailsCtaExternalLink: 'javascript:alert(1)',
        reviewLinkType: 'floorPlan',
        reviewLinkUrl: 'javascript:alert(1)',
      }),
    ]);

    expect(block.querySelector('[data-testid="room-listing-discover"]')).toBeNull();
    expect(block.querySelector('.room-listing-review-link')).toBeNull();
  });
});
