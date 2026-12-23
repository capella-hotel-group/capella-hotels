import { parseHeroRows } from './parse';

const PICTURE = '<picture><img src="/media/room.jpg" alt="Rainforest suite"></picture>';
const CTA_URL = 'https://be.synxis.com/?hotel=75985';
const AUTHORED = ['DATES', 'GUESTS+', 'GUEST1', 'Adults', 'Kids', 'OK', 'BOOK'];
const AUTHORED_LABELS = {
  dates: 'DATES',
  guestPlural: 'GUESTS+',
  guestSingular: 'GUEST1',
  adults: 'Adults',
  children: 'Kids',
  done: 'OK',
  cta: 'BOOK',
};
const DEFAULT_LABELS = {
  dates: 'ARRIVAL/DEPARTURE',
  guestPlural: 'GUESTS',
  guestSingular: 'GUEST',
  adults: 'Adult',
  children: 'Children',
  done: 'Done',
  cta: 'CHECK AVAILABILITY',
};
const EIGHT_EMPTY = Array<string>(8).fill('');
const TEXT = ['Stay', 'A Retreat', 'Wherever you choose.'];

// identity, media type, asset, mobile asset
const MEDIA = ['', 'image', PICTURE, ''];

function toRows(cells: string[]): HTMLElement[] {
  return cells.map((cell) => {
    const row = document.createElement('div');
    row.innerHTML = `<div>${cell}</div>`;
    return row;
  });
}

function read(cells: string[]) {
  const parsed = parseHeroRows(toRows(cells));
  const [eyebrow, heading, description] = parsed.textRows.map((row) => row?.textContent?.trim() ?? '');
  return { ...parsed, eyebrow, heading, description, hasAsset: !!parsed.assetRow?.querySelector('picture') };
}

const expectText = (cells: string[], [eyebrow, heading, description]: string[]) => {
  const parsed = read(cells);
  expect([parsed.eyebrow, parsed.heading, parsed.description ?? '']).toEqual([eyebrow, heading, description]);
  expect(parsed.hasAsset).toBe(true);
  expect(parsed.accommodation).toBeNull();
  expect(parsed.sourceRows).toEqual([]);
};

describe('parseHeroRows', () => {
  it.each([[[]], [['false']]])('legacy rows parse as before (overlay %p)', (overlay) => {
    expectText([...MEDIA, ...overlay, ...TEXT], TEXT);
  });

  it.each([
    ['all text', TEXT],
    ['an empty description', ['Stay', 'A Retreat', '']],
    ['an empty eyebrow', ['', 'A Retreat', 'Wherever you choose.']],
    ['no text at all', ['', '', '']],
  ])('old content with an empty marker and eight empty new rows, %s', (_, text) => {
    expectText([...MEDIA, 'true', '', ...text, ...EIGHT_EMPTY], text);
  });

  it('old content with an empty marker and no other new rows', () => {
    expectText([...MEDIA, 'true', '', ...TEXT], TEXT);
  });

  it('bar-none reads the three rows after the marker', () => {
    expectText([...MEDIA, 'true', 'bar-none', ...TEXT, ...AUTHORED, CTA_URL], TEXT);
  });

  it('unknown bar value renders Normal', () => {
    expectText([...MEDIA, 'bar-dining', ...TEXT], TEXT);
  });

  it('eyebrow "Accommodation" is not a marker', () => {
    const text = ['Accommodation', 'A Retreat', 'Wherever you choose.'];
    expectText([...MEDIA, ...text], text);
  });

  it.each([
    ['dropped', []],
    ['empty', ['']],
    ['stale', ['Old description']],
    ['stale with an address', ['https://old.example/offer']],
  ])('bar-accommodation reads labels and URL, description %s', (_, description) => {
    const parsed = read([...MEDIA, 'bar-accommodation', 'Stay', 'A Retreat', ...description, ...AUTHORED, CTA_URL]);
    expect([parsed.eyebrow, parsed.heading, parsed.description]).toEqual(['Stay', 'A Retreat', undefined]);
    expect(parsed.hasAsset).toBe(true);
    expect(parsed.accommodation).toEqual({ labels: AUTHORED_LABELS, ctaUrl: CTA_URL });
    expect(parsed.sourceRows.map((row) => row.textContent)).toEqual([...AUTHORED, CTA_URL]);
  });

  it("reads the URL from a link's href", () => {
    const link = `<a href="${CTA_URL}">Book</a>`;
    const parsed = read([...MEDIA, 'bar-accommodation', 'Stay', 'A Retreat', ...AUTHORED, link]);
    expect(parsed.accommodation).toEqual({ labels: AUTHORED_LABELS, ctaUrl: CTA_URL });
  });

  it.each([[''], ['be.synxis.com'], ['/booking'], ['javascript:alert(1)'], ['<a href="javascript:alert(1)">x</a>']])(
    'missing URL keeps authored labels and returns an empty ctaUrl (%p)',
    (url) => {
      const parsed = read([...MEDIA, 'bar-accommodation', 'Stay', 'A Retreat', 'Old', ...AUTHORED, url]);
      expect([parsed.eyebrow, parsed.heading]).toEqual(['Stay', 'A Retreat']);
      expect(parsed.hasAsset).toBe(true);
      expect(parsed.accommodation).toEqual({ labels: AUTHORED_LABELS, ctaUrl: '' });
    },
  );

  it('too few rows fall back to default labels', () => {
    const parsed = read([...MEDIA, 'bar-accommodation', 'Stay', 'A Retreat', 'DATES', 'GUESTS+']);
    expect([parsed.eyebrow, parsed.heading]).toEqual(['Stay', 'A Retreat']);
    expect(parsed.hasAsset).toBe(true);
    expect(parsed.accommodation).toEqual({ labels: DEFAULT_LABELS, ctaUrl: '' });
  });

  it('an empty label falls back to its default', () => {
    const cells = ['DATES', 'GUESTS+', '', 'Adults', 'Kids', '', 'BOOK'];
    const parsed = read([...MEDIA, 'bar-accommodation', 'Stay', 'A Retreat', ...cells, CTA_URL]);
    expect([parsed.eyebrow, parsed.heading]).toEqual(['Stay', 'A Retreat']);
    expect(parsed.hasAsset).toBe(true);
    expect(parsed.accommodation?.labels).toEqual({ ...AUTHORED_LABELS, guestSingular: 'GUEST', done: 'Done' });
  });

  it('legacy overlay "true" with no eyebrow, heading or description', () => {
    expectText([...MEDIA, 'true', '', '', ''], ['', '', '']);
  });

  it.each([
    ['with an asset', PICTURE],
    ['without an asset', ''],
  ])('Block ID "bar-lounge" is not a marker, %s', (_, asset) => {
    for (const marker of [[], ['bar-none']]) {
      const parsed = read(['bar-lounge', 'image', asset, '', ...marker, ...TEXT]);
      expect([parsed.eyebrow, parsed.heading, parsed.description]).toEqual(TEXT);
      expect(parsed.identityCount).toBe(1);
      expect(parsed.hasAsset).toBe(asset !== '');
    }
  });

  it('Block ID "bar-lounge" is not a marker without an asset or media type', () => {
    const parsed = read(['bar-lounge', '', '', '', 'bar-none', ...TEXT]);
    expect([parsed.eyebrow, parsed.heading, parsed.description]).toEqual(TEXT);
  });

  it.each([['image'], ['']])('the CTA link is not taken for the asset when none is set (media %p)', (media) => {
    const link = `<a href="${CTA_URL}">Book</a>`;
    const parsed = read(['', media, '', '', 'bar-accommodation', 'Stay', 'A Retreat', ...AUTHORED, link]);
    expect([parsed.eyebrow, parsed.heading]).toEqual(['Stay', 'A Retreat']);
    expect(parsed.assetRow).toBeUndefined();
    expect(parsed.accommodation).toEqual({ labels: AUTHORED_LABELS, ctaUrl: CTA_URL });
  });

  const MP4 = '<a href="/content/dam/capella/room.mp4">room.mp4</a>';
  const MP4_MOBILE = '<a href="/content/dam/capella/room-mobile.mp4">room-mobile.mp4</a>';

  it.each([
    ['video with a mobile asset', ['', 'video', MP4, '', MP4_MOBILE, '', '', '', ''], 2, 4],
    ['a Block ID and no asset', ['myid', 'image', '', '', '', '', ''], null, null],
    ['image with alt text', ['', 'image', PICTURE, 'Alt', '', '', '', ''], 2, null],
    ['image with an overlay value', ['', 'image', PICTURE, '', 'true', '', '', '', ''], 2, null],
  ])('a hero with no text parses as before: %s', (_, cells, asset, mobile) => {
    const rows = toRows(cells);
    const parsed = parseHeroRows(rows);
    expect(parsed.textRows.map((row) => row.textContent)).toEqual(['', '', '']);
    expect(parsed.identityCount).toBe(1);
    expect(parsed.assetRow).toBe(asset === null ? undefined : rows[asset]);
    expect(parsed.mobileRow).toBe(mobile === null ? undefined : rows[mobile]);
    expect(parsed.isVideo).toBe(cells[1] === 'video');
    expect(parsed.accommodation).toBeNull();
  });

  it('a stale CTA link is not taken for the asset under bar-none', () => {
    const link = `<a href="${CTA_URL}">Book</a>`;
    const parsed = read(['', 'image', '', '', 'bar-none', ...TEXT, ...AUTHORED, link]);
    expect([parsed.eyebrow, parsed.heading, parsed.description]).toEqual(TEXT);
    expect(parsed.assetRow).toBeUndefined();
  });

  it.each(['bar-none', 'bar-accommodation'])(
    'a video alt text "bar-lounge" is not taken for the marker, %s',
    (marker) => {
      const video = '<a href="/media/room.mp4">/media/room.mp4</a>';
      const parsed = read(['', 'video', video, 'bar-lounge', '', 'true', marker, ...TEXT]);
      expect([parsed.eyebrow, parsed.heading]).toEqual(['Stay', 'A Retreat']);
      expect(parsed.videoAltRow?.textContent).toBe('bar-lounge');
      expect(!!parsed.accommodation).toBe(marker === 'bar-accommodation');
    },
  );
});
