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

jest.mock('@/configs/locale-numbers.js', () => ({ LOCALE_NUMBERING: { ar: 'arab' } }));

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

const LABEL_ORDER = [
  'compareLabel',
  'allFilter',
  'floorPlan',
  'view360',
  'loading',
  'noRooms',
  'unavailable',
  'trayHeading',
  'selectionCount',
  'clearAll',
  'compareButton',
  'trayHint',
  'maxTooltip',
  'overlayEyebrow',
  'overlayHeading',
  'overlayClose',
  'overlayCount',
  'overlayEmptySlot',
  'overlaySelect',
  'overlayRemove',
  'headerRoomType',
  'headerSize',
  'headerGuests',
  'headerBed',
  'headerView',
  'headerLivingSpace',
  'headerHighlights',
];

function createBlock(
  itemsPerPage = '3',
  moreLabel = '',
  fragmentCell = FOLDER_CELL,
  compareLabels: string[] = [],
): HTMLElement {
  const block = document.createElement('div');
  block.className = 'room-listing';
  block.innerHTML = `
    <div><div></div></div>
    <div><div>Rooms and suites</div></div>
    <div><div><p>Unhurried<br>Private living</p></div></div>
    <div><div>true</div></div>
    <div><div>${ROOT}</div></div>
    <div><div>${fragmentCell}</div></div>
    <div><div>${itemsPerPage}</div></div>
    <div><div>${moreLabel}</div></div>
    ${LABEL_ORDER.map((_, index) => `<div><div>${compareLabels[index] ?? ''}</div></div>`).join('')}`;
  document.body.append(block);
  return block;
}

async function render(
  items: unknown[],
  itemsPerPage?: string,
  moreLabel?: string,
  fragmentCell?: string,
  compareLabels?: string[],
): Promise<HTMLElement> {
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ data: { listContentList: { items } } }),
  })) as unknown as typeof fetch;
  const block = createBlock(itemsPerPage, moreLabel, fragmentCell, compareLabels);
  decorate(block);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return block;
}

const visibleCards = (block: HTMLElement) =>
  [...block.querySelectorAll<HTMLElement>('.room-listing-card')].filter((card) => !card.hidden);

// authored label rows in model order; unnamed labels stay empty so defaults apply
const labelRows = (values: Record<string, string>): string[] => LABEL_ORDER.map((name) => values[name] || '');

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

  it('highlights compare rows only when values differ ignoring case, whitespace and punctuation', async () => {
    const block = await render(
      [
        room(1, 'rooms', { specifications: { size: '1,200 m²', guests: '2 adults', view: 'Sea' } }),
        room(2, 'rooms', { specifications: { size: '1200M²', guests: '2  Adults.', view: 'Garden' } }),
      ],
      '5',
    );
    block
      .querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')
      .forEach((box) => box.click());
    const dialog = block.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = jest.fn();
    block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!.click();

    const rows = [...block.querySelectorAll('.room-listing-compare-data')];
    const isDifferent = (label: string) =>
      rows.find((r) => r.firstElementChild?.textContent === label)!.classList.contains('is-different');
    expect(isDifferent('Size')).toBe(false);
    expect(isDifferent('Guests')).toBe(false);
    expect(isDifferent('View')).toBe(true);
  });

  it('uses authored comparison labels and formats the selected count', async () => {
    const block = await render(
      [room(1, 'rooms')],
      '3',
      '',
      FOLDER_CELL,
      labelRows({
        compareLabel: 'Add to compare',
        trayHeading: 'Compare accommodations',
        selectionCount: '{selected} / {max} rooms chosen',
        clearAll: 'Remove all',
        compareButton: 'Review selection',
      }),
    );
    const checkbox = block.querySelector<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')!;

    expect(checkbox.closest('label')?.textContent).toBe('Add to compare');
    checkbox.click();

    expect(block.querySelector('.room-listing-tray-eyebrow')?.textContent).toBe('Compare accommodations');
    expect(block.querySelector('.room-listing-tray-count')?.textContent).toBe('1 / 3 rooms chosen');
    expect(block.querySelector('[data-testid="room-listing-clear-all"]')?.textContent).toBe('Remove all');
    expect(block.querySelector('[data-testid="room-listing-compare-open"]')?.textContent).toBe('Review selection (1)');
  });

  it('uses authored overlay labels and row headers', async () => {
    const block = await render(
      [room(1, 'rooms'), room(2, 'rooms')],
      '3',
      '',
      FOLDER_CELL,
      labelRows({
        overlayEyebrow: 'Overview',
        overlayHeading: 'Compare accommodations',
        overlayClose: 'Dismiss',
        overlayCount: '{selected} chosen',
        overlayEmptySlot: 'Pick another',
        overlaySelect: 'Choose',
        overlayRemove: 'Delete',
        headerRoomType: 'Category',
        headerBed: 'Beds',
      }),
    );
    block
      .querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')
      .forEach((box) => box.click());
    const dialog = block.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = jest.fn();
    block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!.click();

    expect(block.querySelector('.room-listing-compare-eyebrow')?.textContent).toBe('Overview');
    expect(block.querySelector('.room-listing-compare-title')?.textContent).toBe('Compare accommodations');
    expect(block.querySelector('[data-testid="room-listing-compare-close"]')?.textContent).toBe('Dismiss');
    expect(block.querySelector('.room-listing-compare-placeholder')?.textContent).toBe('Pick another');
    expect(block.querySelector('.room-listing-compare-picker-label')?.textContent).toBe('Choose');
    expect(block.querySelector('.room-listing-compare-remove-label')?.textContent).toBe('Delete');
    const headers = [...block.querySelectorAll('.room-listing-compare-data > .room-listing-compare-label')];
    expect(headers.map((header) => header.textContent)).toEqual([
      'Category',
      'Size',
      'Guests',
      'Beds',
      'View',
      'Living space',
      'Highlights',
    ]);
  });

  it('groups the room picker by room type, each heading once', async () => {
    const block = await render([
      room(1, 'rooms'),
      room(2, 'suites'),
      room(3, 'rooms'),
      room(4, 'suites'),
      room(5, 'rooms'),
    ]);
    block
      .querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')
      .forEach((box, index) => index < 2 && box.click());
    const dialog = block.querySelector<HTMLDialogElement>('dialog')!;
    dialog.showModal = jest.fn();
    block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!.click();

    const list = block.querySelector('.room-listing-compare-picker-list')!;
    const sequence = [...list.children].map((item) =>
      item.classList.contains('room-listing-compare-picker-group')
        ? 'heading'
        : (item as HTMLElement).dataset.roomId!.split('/').pop(),
    );
    expect(sequence).toEqual(['heading', 'room-3', 'room-5', 'heading', 'room-4']);
  });

  it('uses authored filter, hint and status labels', async () => {
    const extras = labelRows({
      allFilter: 'Everything',
      trayHint: 'Pick one more',
      floorPlan: 'Plan',
      noRooms: 'Nothing here',
    });
    const block = await render([room(1, 'rooms')], '3', '', FOLDER_CELL, extras);
    block.querySelector<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')!.click();

    expect(block.querySelector('[data-testid="room-listing-filter"]')?.textContent).toBe('Everything');
    expect(block.querySelector('.room-listing-tray-hint')?.textContent).toBe('Pick one more');

    const empty = await render([room(1, 'rooms')], '3', '', '', extras);
    expect(empty.querySelector('.room-listing-status')?.textContent).toBe('Nothing here');
  });

  it('uses an authored tooltip once the maximum is selected', async () => {
    const extras = labelRows({ maxTooltip: 'Max {max} only' });
    const block = await render(
      Array.from({ length: 4 }, (_, index) => room(index + 1, 'rooms')),
      '4',
      '',
      FOLDER_CELL,
      extras,
    );
    const boxes = [...block.querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')];
    boxes.slice(0, 3).forEach((box) => box.click());

    expect(boxes[3]!.closest('label')?.title).toBe('Max 3 only');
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

  it('keeps the authored counter text and writes its numbers in the page language digits', async () => {
    document.documentElement.lang = 'ar';
    try {
      const block = await render(
        Array.from({ length: 4 }, (_, index) => room(index + 1, 'rooms')),
        '4',
        '',
        FOLDER_CELL,
        labelRows({
          selectionCount: '{selected} من {max} محددة',
          compareButton: 'قارن',
          maxTooltip: 'الحد الأقصى {max}',
          overlayCount: '{selected} / {max}',
        }),
      );
      const boxes = [...block.querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')];
      boxes.slice(0, 3).forEach((box) => box.click());

      expect(block.querySelector('.room-listing-tray-count')?.textContent).toBe('٣ من ٣ محددة');
      expect(block.querySelector('[data-testid="room-listing-compare-open"]')?.textContent).toBe('قارن (٣)');
      expect(boxes[3]!.closest('label')?.title).toBe('الحد الأقصى ٣');

      block.querySelector<HTMLDialogElement>('dialog')!.showModal = jest.fn();
      block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!.click();
      expect(block.querySelector('.room-listing-compare-rooms > .room-listing-compare-label')?.textContent).toBe(
        '٣ / ٣',
      );
    } finally {
      document.documentElement.lang = '';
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

  it('places the compare toggle after the CTAs, outside the specs', async () => {
    const block = await render([room(1, 'rooms')]);
    const toggle = block.querySelector('.room-listing-compare-toggle')!;

    expect(toggle.parentElement?.classList.contains('room-listing-actions')).toBe(true);
    expect(toggle.previousElementSibling?.getAttribute('data-testid')).toBe('room-listing-discover');
    expect(block.querySelector('.room-listing-specs .room-listing-compare-toggle')).toBeNull();
  });

  it('still reads content rendered before the Data Test ID field was removed', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ data: { listContentList: { items: [room(1, 'rooms')] } } }),
    })) as unknown as typeof fetch;
    const block = createBlock('3', 'More rooms');
    block.firstElementChild!.insertAdjacentHTML('afterend', '<div><div>legacy-qa</div></div>');
    decorate(block);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(block.querySelector('.room-listing-eyebrow')?.textContent).toBe('Rooms and suites');
    expect(block.querySelector('.room-listing-more')?.textContent).toBe('More rooms');
    expect(visibleCards(block)).toHaveLength(1);
  });

  it('still reads pages rendered before the label fields existed', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ data: { listContentList: { items: [room(1, 'rooms')] } } }),
    })) as unknown as typeof fetch;
    const block = document.createElement('div');
    block.className = 'room-listing';
    block.innerHTML = `
      <div><div></div></div>
      <div><div></div></div>
      <div><div>Rooms and suites</div></div>
      <div><div><p>Unhurried<br>Private living</p></div></div>
      <div><div>true</div></div>
      <div><div>${ROOT}</div></div>
      <div><div>${FOLDER_CELL}</div></div>
      <div><div>6</div></div>
      <div><div></div></div>`;
    document.body.append(block);
    decorate(block);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toContain(`PageListing;path=${FOLDER}`);
    expect(block.querySelector('.room-listing-eyebrow')?.textContent).toBe('Rooms and suites');
    expect(visibleCards(block)).toHaveLength(1);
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

  it('renders floor plan and 360 review links but not gallery links', async () => {
    const block = await render(
      ['floorPlan', '360', 'gallery'].map((type, index) =>
        room(index + 1, 'rooms', { reviewLinkType: type, reviewLinkUrl: `https://example.com/${type}` }),
      ),
      '3',
      '',
      FOLDER_CELL,
      labelRows({ floorPlan: 'Plan', view360: 'Tour' }),
    );
    const cards = visibleCards(block);
    expect(cards[0]!.querySelector('.room-listing-review-link')?.textContent).toBe('Plan');
    expect(cards[1]!.querySelector('.room-listing-review-link')?.textContent).toBe('Tour');
    expect(cards[2]!.querySelector('.room-listing-review-link')).toBeNull();
  });
});

describe('room-listing comparison below desktop', () => {
  // viewport flags per media query, with change listeners so a test can resize
  const viewport = { tablet: true, desktop: false };
  const listeners = new Map<string, Array<() => void>>();
  const resize = (next: Partial<typeof viewport>): void => {
    Object.assign(viewport, next);
    listeners.forEach((callbacks) => callbacks.forEach((callback) => callback()));
  };

  beforeEach(() => {
    listeners.clear();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: jest.fn((query: string) => ({
        get matches() {
          if (query.includes('768px')) return viewport.tablet;
          if (query.includes('1200px')) return viewport.desktop;
          return true;
        },
        addEventListener: (_: string, callback: () => void) =>
          listeners.set(query, [...(listeners.get(query) ?? []), callback]),
      })),
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  const openDialog = (block: HTMLElement): void => {
    block.querySelector<HTMLDialogElement>('dialog')!.showModal = jest.fn();
    block.querySelector<HTMLButtonElement>('[data-testid="room-listing-compare-open"]')!.click();
  };

  it('allows two rooms on mobile and drops the third for good when narrowing', async () => {
    Object.assign(viewport, { tablet: false, desktop: false });
    const mobile = await render(
      Array.from({ length: 3 }, (_, index) => room(index + 1, 'rooms')),
      '3',
    );
    const mobileBoxes = [...mobile.querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')];
    mobileBoxes.slice(0, 2).forEach((box) => box.click());
    expect(mobileBoxes[2]!.disabled).toBe(true);
    expect(mobile.querySelector('.room-listing-compare-limit:not(:empty)')?.textContent).toBe(
      'You can compare up to 2 rooms',
    );
    document.body.replaceChildren();

    resize({ tablet: true, desktop: true });
    const block = await render(
      Array.from({ length: 3 }, (_, index) => room(index + 1, 'rooms')),
      '3',
    );
    const boxes = [...block.querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')];
    boxes.forEach((box) => box.click());
    resize({ tablet: false, desktop: false });

    expect(boxes.map((box) => box.checked)).toEqual([true, true, false]);
    expect([...block.querySelectorAll('.room-listing-tray-name')].map((name) => name.textContent)).toEqual([
      'Room 1',
      'Room 2',
    ]);
    resize({ tablet: true, desktop: true });
    expect(boxes[2]!.checked).toBe(false);
  });

  it('opens only the spec rows whose values differ, and toggles them', async () => {
    Object.assign(viewport, { tablet: true, desktop: false });
    const block = await render(
      [
        room(1, 'rooms', { specifications: { size: '77 m²', guests: '2 adults', view: 'Sea' } }),
        room(2, 'rooms', { specifications: { size: '77 m²', guests: '2 adults', view: 'Garden' } }),
      ],
      '3',
    );
    block
      .querySelectorAll<HTMLInputElement>('[data-testid="room-listing-compare-checkbox"]')
      .forEach((box) => box.click());
    openDialog(block);

    const toggles = [...block.querySelectorAll<HTMLButtonElement>('[data-testid="room-listing-compare-row-toggle"]')];
    const state = (label: string) => toggles.find((button) => button.textContent === label)!;
    expect(state('Size').getAttribute('aria-expanded')).toBe('false');
    expect(state('View').getAttribute('aria-expanded')).toBe('true');

    state('Size').click();
    expect(state('Size').getAttribute('aria-expanded')).toBe('true');
    expect(state('Size').closest('.room-listing-compare-data')!.classList.contains('is-collapsed')).toBe(false);
  });
});
