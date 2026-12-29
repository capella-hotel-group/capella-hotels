import { parseConfig } from './parse';

const row = (...cells: string[]): string => `<div>${cells.map((cell) => `<div><p>${cell}</p></div>`).join('')}</div>`;

describe('parseConfig', () => {
  it('skips locations authored without a Hotel ID', () => {
    const block = document.createElement('div');
    block.innerHTML = [
      ...Array.from({ length: 13 }, () => row('')),
      row('Singapore', '75985'),
      `<div><div><p>Kyoto</p></div><div></div></div>`,
    ].join('');

    expect(parseConfig(block).locations).toEqual([{ label: 'Singapore', code: '75985' }]);
  });

  it('reads the block-level Hotel ID from the row after Show Location', () => {
    const block = document.createElement('div');
    block.innerHTML = [...Array.from({ length: 14 }, () => row('')), row('77645')].join('');

    expect(parseConfig(block).hotelId).toBe('77645');
  });

  it('reads the Locations Content Fragment path from the link in the row after Hotel ID', () => {
    const block = document.createElement('div');
    block.innerHTML = [
      ...Array.from({ length: 15 }, () => row('')),
      `<div><div><a href="/content/dam/capella-hotels/booking-locations/list">list</a></div></div>`,
    ].join('');

    expect(parseConfig(block).locationsPath).toBe('/content/dam/capella-hotels/booking-locations/list');
  });

  it('leaves the Locations path empty for content authored before the field existed', () => {
    const block = document.createElement('div');
    block.innerHTML = Array.from({ length: 15 }, () => row('')).join('');

    expect(parseConfig(block).locationsPath).toBe('');
  });

  it('leaves the block-level Hotel ID empty for content authored before the field existed', () => {
    const block = document.createElement('div');
    block.innerHTML = Array.from({ length: 14 }, () => row('')).join('');

    expect(parseConfig(block).hotelId).toBe('');
  });

  it('falls back to the Figma dates label when the field is empty', () => {
    const block = document.createElement('div');
    block.innerHTML = Array.from({ length: 15 }, () => row('')).join('');

    expect(parseConfig(block).labels.dates).toBe('ARRIVAL/DEPARTURE');
  });

  // Field rows as delivered on stage, after the `id` row.
  const fields = [
    'LOCATION',
    'ARRIVAL/DEPARTURE',
    'GUEST',
    'GUESTS',
    'Adult',
    'Children',
    'Check rates',
    'https://be.synxis.com/',
    'true',
    'Done',
    '6',
    '3',
    'false',
    '75985',
    '',
  ];

  it.each([
    ['without the Data Test ID row', ['anchor', ...fields]],
    ['still carrying the removed Data Test ID row', ['anchor', '', ...fields]],
  ])('parses a page %s', (_, cells) => {
    const block = document.createElement('div');
    block.innerHTML = cells.map((cell) => row(cell)).join('');

    const config = parseConfig(block);

    expect(block.id).toBe('anchor');
    expect(config.labels).toMatchObject({
      location: 'LOCATION',
      dates: 'ARRIVAL/DEPARTURE',
      checkRates: 'Check rates',
    });
    expect(config.bookingUrl).toBe('https://be.synxis.com/');
    expect(config.openInNewTab).toBe(true);
    expect(config.limits.adults.max).toBe(6);
    expect(config.showLocation).toBe(false);
    expect(config.hotelId).toBe('75985');
    expect(block.querySelectorAll(':scope > div:not(.booking-search-source)')).toHaveLength(0);
  });
});
