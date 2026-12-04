import decorate from './room-listing';

jest.mock('@/utils/env.js', () => ({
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

function room(index: number, category: 'rooms' | 'suites', extra: Record<string, unknown> = {}) {
  return {
    id: `room-${index}`,
    category: { id: `${ROOT}/${category}`, label: category === 'rooms' ? 'Room' : 'Suite' },
    title: `Room ${index}`,
    images: [{ src: `/img/${index}.jpg`, alt: '' }],
    reviewLinks: [],
    specs: { size: '77 m²', guests: '2 adults', view: 'Sea' },
    bookingUrl: 'https://booking.example/',
    detailUrl: `/rooms/${index}`,
    ...extra,
  };
}

function createBlock(itemsPerPage = '3', moreLabel = '', fragmentRow = ''): HTMLElement {
  const block = document.createElement('div');
  block.className = 'room-listing';
  block.innerHTML = `
    <div><div></div></div>
    <div><div></div></div>
    <div><div>Rooms and suites</div></div>
    <div><div><p>Unhurried<br>Private living</p></div></div>
    <div><div>true</div></div>
    <div><div>${ROOT}</div></div>
    <div><div>${itemsPerPage}</div></div>
    <div><div>${moreLabel}</div></div>${fragmentRow}`;
  document.body.append(block);
  return block;
}

async function render(
  items: unknown[],
  itemsPerPage?: string,
  moreLabel?: string,
  fragmentRow?: string,
): Promise<HTMLElement> {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ items }) })) as unknown as typeof fetch;
  const block = createBlock(itemsPerPage, moreLabel, fragmentRow);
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

  it('splits soft breaks in the title into separate lines', async () => {
    const block = await render([room(1, 'rooms')]);
    const lines = block.querySelectorAll('.room-listing-title > p');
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

  it('requests rooms from the authored Content Fragment folder', async () => {
    const folder = '/content/dam/capella-hotels/assets/fragments/listing-fragments/accommodation/fr';
    const block = await render([room(1, 'rooms')], '3', '', `<div><div><a href="${folder}">${folder}</a></div></div>`);
    const requested = new URL(String((global.fetch as jest.Mock).mock.calls[0][0]));

    expect(requested.searchParams.get('path')).toBe(folder);
    expect(visibleCards(block)).toHaveLength(1);
  });

  it('sends no folder until the author picks one', async () => {
    await render([room(1, 'rooms')]);
    const requested = new URL(String((global.fetch as jest.Mock).mock.calls[0][0]));

    expect(requested.searchParams.has('path')).toBe(false);
  });

  it('drops unsafe urls from the payload', async () => {
    const block = await render([
      room(1, 'rooms', {
        detailUrl: 'javascript:alert(1)',
        reviewLinks: [{ type: 'floorPlan', url: 'javascript:alert(1)' }],
      }),
    ]);

    expect(block.querySelector('[data-testid="room-listing-discover"]')).toBeNull();
    expect(block.querySelector('.room-listing-review-link')).toBeNull();
  });
});
