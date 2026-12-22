jest.mock('@/utils/env', () => ({ resolveDAMUrl: (url: string) => url }));

import { parseConfig, parseItems } from './parse';

function row(...cells: string[]): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = cells.map((cell) => `<div>${cell}</div>`).join('');
  return el;
}

const PICTURE = '<picture><img src="/poster.jpg" alt=""></picture>';
const VIDEO = '<a href="/clip.mp4">clip</a>';
const LINK = '<a href="/destination">Destination</a>';

const BASE_CONFIG = [
  'See',
  'with new eyes',
  'crossfade',
  'Destinations',
  '<a href="/en">/en</a>',
  'Experiences',
  '<a href="/en/experience">/en/experience</a>',
];

describe('hero-video parseConfig', () => {
  it.each([
    ['legacy SEO h1 row', ['true', '<h1>Capella Hotels</h1>'], true],
    ['legacy plain-text SEO row', ['false', 'Capella Hotels'], false],
    ['legacy SEO row without the show-overlay row', ['<h1>Capella Hotels</h1>'], true],
    ['no SEO row', ['true'], true],
  ])('ignores the removed SEO heading field (%s)', (_label, extra, showOverlay) => {
    const config = parseConfig([...BASE_CONFIG, ...extra].map((cell) => row(cell)));

    expect(config).not.toHaveProperty('seoHeading');
    expect(config).toMatchObject({ prefix: 'See', suffix: 'with new eyes', showOverlay, activeMode: null });
  });

  it.each([
    ['experiences', 'experiences'],
    ['Destinations', 'destinations'],
    ['', null],
    ['unknown', null],
  ])('reads the active mode %j as %j', (cell, expected) => {
    const config = parseConfig([...BASE_CONFIG, 'true', cell].map((value) => row(value)));

    expect(config.activeMode).toBe(expected);
  });

  it('reads the active mode when content predates the show-overlay row', () => {
    const config = parseConfig([...BASE_CONFIG, 'experiences'].map((value) => row(value)));

    expect(config).toMatchObject({ activeMode: 'experiences', showOverlay: true });
  });
});

describe('hero-video parseItems', () => {
  it('reuses the responsive poster selected by the browser', () => {
    const itemRow = row('Kyoto', VIDEO, PICTURE);
    Object.defineProperty(itemRow.querySelector('img'), 'currentSrc', { value: 'https://example.com/poster.webp' });
    expect(parseItems([itemRow])[0]?.posterUrl).toBe('https://example.com/poster.webp');
  });

  it.each([
    [true, 'desktop'],
    [false, 'mobile'],
  ])('uses the matching WebP while currentSrc is pending (wide: %s)', (matches, variant) => {
    const original = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({ matches });
    try {
      const picture =
        '<picture><source type="image/webp" media="(min-width: 600px)" srcset="/desktop.webp">' +
        '<source type="image/webp" srcset="/mobile.webp"><img src="/fallback.png"></picture>';
      expect(parseItems([row('Kyoto', VIDEO, picture)])[0]?.posterUrl).toBe(`http://localhost/${variant}.webp`);
    } finally {
      window.matchMedia = original;
    }
  });

  it('parses the new-tab field without shifting focal points', () => {
    const [item] = parseItems([row('Ubud', VIDEO, PICTURE, LINK, 'true', 'center 30%', 'center')]);

    expect(item).toMatchObject({
      label: 'Ubud',
      videoUrl: '/clip.mp4',
      posterUrl: 'http://localhost/poster.jpg',
      link: '/destination',
      openInNewTab: true,
      focalDesktop: 'center 30%',
      focalMobile: 'center',
    });
  });

  it('defaults old rows without a new-tab field to same-tab navigation', () => {
    const [item] = parseItems([row('Ubud', VIDEO, PICTURE, LINK, 'center 30%', 'center')]);

    expect(item).toMatchObject({
      link: '/destination',
      openInNewTab: false,
      focalDesktop: 'center 30%',
      focalMobile: 'center',
    });
  });

  it('recognizes the field by Universal Editor instrumentation when empty', () => {
    const [item] = parseItems([
      row('Ubud', VIDEO, PICTURE, LINK, '<span data-aue-prop="openInNewTab"></span>', 'center', 'center'),
    ]);

    expect(item).toMatchObject({ openInNewTab: false, focalDesktop: 'center', focalMobile: 'center' });
  });

  it('keeps newly added empty items in the result', () => {
    const [item] = parseItems([row('', '', '', '', 'false', '', '')]);

    expect(item).toMatchObject({
      label: 'New destination',
      videoUrl: '',
      link: null,
      openInNewTab: false,
      focalDesktop: 'center',
      focalMobile: 'center',
    });
  });

  it('reads focal points after an empty link cell when the new-tab cell is dropped', () => {
    const [item] = parseItems([row('Kyoto', VIDEO, PICTURE, '', 'center', 'left top')]);

    expect(item).toMatchObject({ link: null, openInNewTab: false, focalDesktop: 'center', focalMobile: 'left top' });
  });

  it('only treats CSS position values as focal points', () => {
    const [item] = parseItems([row('Ubud', VIDEO, PICTURE, LINK, 'false', 'right', 'Sunset over the pool')]);

    expect(item).toMatchObject({ focalDesktop: 'right', focalMobile: 'center' });
  });

  it('maps focal points by Universal Editor instrumentation when desktop is empty', () => {
    const [item] = parseItems([
      row(
        'Ubud',
        VIDEO,
        PICTURE,
        LINK,
        'false',
        '<p data-aue-prop="focalDesktop"></p>',
        '<p data-aue-prop="focalMobile">left</p>',
      ),
    ]);

    expect(item).toMatchObject({ focalDesktop: 'center', focalMobile: 'left' });
  });

  it('reads the poster alt from the image and the video alt from the trailing text cell', () => {
    const [item] = parseItems([
      row(
        'Ubud',
        VIDEO,
        '<picture><img src="/poster.jpg" alt="Pool at dusk"></picture>',
        LINK,
        'false',
        'center',
        'top',
        'Aerial view of the resort',
      ),
    ]);

    expect(item).toMatchObject({
      posterAlt: 'Pool at dusk',
      videoAlt: 'Aerial view of the resort',
      focalDesktop: 'center',
      focalMobile: 'top',
    });
  });

  it('reads the video alt from the published AEM video link', () => {
    const video = '<a href="/content/dam/capella-hotels/videos/capella_kyoto.mp4">kyoto vid alt</a>';
    const [item] = parseItems([row('Kyoto', video, PICTURE, LINK, 'true', 'right', 'right')]);

    expect(item).toMatchObject({ videoAlt: 'kyoto vid alt', focalDesktop: 'right', focalMobile: 'right' });
  });

  it.each(['<a href="/clip.mp4">/clip.mp4</a>', '/clip.mp4', '<a href="/clip.mp4"></a>'])(
    'defaults alt text to empty for an unlabeled video (%s)',
    (video) => {
      const [item] = parseItems([row('Kyoto', video, PICTURE, '', 'center', 'center')]);

      expect(item).toMatchObject({ posterAlt: '', videoAlt: '' });
    },
  );

  it('reads the video alt by Universal Editor instrumentation', () => {
    const [item] = parseItems([
      row('Ubud', VIDEO, PICTURE, LINK, 'false', 'center', 'center', '<p data-aue-prop="videoAlt">Top</p>'),
    ]);

    expect(item).toMatchObject({ videoAlt: 'Top', focalDesktop: 'center', focalMobile: 'center' });
  });

  it('keeps an empty landscape focal point in its slot on published markup', () => {
    const [item] = parseItems([row('Ubud', VIDEO, PICTURE, LINK, 'false', '', 'right')]);

    expect(item).toMatchObject({ focalDesktop: 'center', focalMobile: 'right' });
  });

  it('keeps focal slots when the new-tab cell is dropped and the link is empty', () => {
    const [item] = parseItems([row('Wellness', VIDEO, PICTURE, '', '', '25% center')]);

    expect(item).toMatchObject({ link: null, focalDesktop: 'center', focalMobile: '25% center' });
  });

  it('reads a one-word position-like video alt from its slot', () => {
    const [item] = parseItems([row('Ubud', VIDEO, PICTURE, LINK, 'false', 'center', 'top', 'Top')]);

    expect(item).toMatchObject({ focalDesktop: 'center', focalMobile: 'top', videoAlt: 'Top' });
  });

  it('locates the focal slots from the video cell when the poster is empty', () => {
    const [item] = parseItems([row('Ubud', VIDEO, '', LINK, 'false', 'left', 'right')]);

    expect(item).toMatchObject({ posterUrl: '', focalDesktop: 'left', focalMobile: 'right' });
  });
});
