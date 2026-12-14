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
  it('keeps the server-rendered <h1> from the collapsed SEO heading field', () => {
    const rows = [...BASE_CONFIG, 'true', '<h1>Capella Hotels</h1>'].map((cell) => row(cell));
    const config = parseConfig(rows);

    expect(config.seoHeading).toBe('Capella Hotels');
    expect(config.seoHeadingEl).toBe(rows[8].querySelector('h1'));
    expect(config.showOverlay).toBe(true);
  });

  it('falls back to plain heading text when the heading type is not saved', () => {
    const config = parseConfig([...BASE_CONFIG, 'false', 'Capella Hotels'].map((cell) => row(cell)));

    expect(config).toMatchObject({ seoHeading: 'Capella Hotels', seoHeadingEl: null, showOverlay: false });
  });

  it('reads the heading when content predates the show-overlay row', () => {
    const config = parseConfig([...BASE_CONFIG, '<h1>Capella Hotels</h1>'].map((cell) => row(cell)));

    expect(config.seoHeading).toBe('Capella Hotels');
    expect(config.seoHeadingEl?.tagName).toBe('H1');
    expect(config.showOverlay).toBe(true);
  });

  it('has no heading when the field is empty', () => {
    const config = parseConfig([...BASE_CONFIG, 'true'].map((cell) => row(cell)));

    expect(config).toMatchObject({ seoHeading: '', seoHeadingEl: null });
  });

  it('ignores a lone heading type rendered without heading text', () => {
    const config = parseConfig([...BASE_CONFIG, 'true', 'h1'].map((cell) => row(cell)));

    expect(config).toMatchObject({ seoHeading: '', seoHeadingEl: null });
  });
});

describe('hero-video parseItems', () => {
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

  it('defaults alt text to empty when not authored', () => {
    const [item] = parseItems([row('Kyoto', VIDEO, PICTURE, '', 'center', 'center')]);

    expect(item).toMatchObject({ posterAlt: '', videoAlt: '' });
  });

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
