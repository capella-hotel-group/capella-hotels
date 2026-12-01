jest.mock('@/app/scripts.js', () => ({
  moveInstrumentation: (from: Element, to: Element) => {
    [...from.attributes]
      .filter(({ name }) => name.startsWith('data-aue-'))
      .forEach(({ name, value }) => {
        to.setAttribute(name, value);
        from.removeAttribute(name);
      });
  },
}));
jest.mock('@/utils/env.js', () => ({ resolveDAMUrl: (url: string) => `https://publish.example${url}` }));

type Decorate = (block: HTMLElement) => void;

interface Fields {
  id?: string;
  testId?: string;
  media?: string;
  asset?: string;
  mobile?: string;
  eyebrow?: string;
  heading?: string;
  description?: string;
}

const PICTURE = '<picture><img src="/media/room.jpg" alt="Rainforest suite"></picture>';

function buildBlock(fields: Fields, { withIdentity = true, withMobileRow = true } = {}): HTMLElement {
  const cells = [
    ...(withIdentity ? [fields.id ?? '', fields.testId ?? ''] : []),
    fields.media ?? 'image',
    fields.asset ?? '',
    ...(withMobileRow ? [fields.mobile ?? ''] : []),
    fields.eyebrow ?? '',
    fields.heading ?? '',
    fields.description ?? '',
  ];
  const block = document.createElement('div');
  block.className = 'hero-banner-overview block';
  block.innerHTML = cells.map((cell) => `<div><div>${cell}</div></div>`).join('');
  document.body.append(block);
  return block;
}

const FULL_IMAGE: Fields = {
  asset: PICTURE,
  eyebrow: 'Accommodation',
  heading: 'A Rainforest Retreat',
  description: 'Wherever you choose to stay, a private outdoor space waits.',
};

interface FakeMql {
  matches: boolean;
  media: string;
  listeners: Array<() => void>;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: () => void;
}

function stubMatchMedia(state: { mobile?: boolean; reducedMotion?: boolean } = {}): FakeMql[] {
  const created: FakeMql[] = [];
  window.matchMedia = jest.fn((media: string) => {
    const mql: FakeMql = {
      matches: media.includes('prefers-reduced-motion') ? Boolean(state.reducedMotion) : Boolean(state.mobile),
      media,
      listeners: [],
      addEventListener: (_type, listener) => {
        mql.listeners.push(listener);
      },
      removeEventListener: () => {},
    };
    created.push(mql);
    return mql as unknown as MediaQueryList;
  }) as unknown as typeof window.matchMedia;
  return created;
}

describe('hero-banner-overview', () => {
  let decorate: Decorate;

  beforeEach(async () => {
    document.body.innerHTML = '';
    stubMatchMedia();
    HTMLMediaElement.prototype.play = jest.fn().mockResolvedValue(undefined);
    HTMLMediaElement.prototype.pause = jest.fn();
    HTMLMediaElement.prototype.load = jest.fn();
    jest.resetModules();
    ({ default: decorate } = await import('./hero-banner-overview'));
  });

  describe('image background and text', () => {
    it('moves the authored picture into the media layer with its alt intact', () => {
      const block = buildBlock(FULL_IMAGE);
      const picture = block.querySelector('picture');
      decorate(block);

      const media = block.querySelector('.hero-banner-overview-media');
      expect(media?.querySelector('picture')).toBe(picture);
      expect(media?.querySelector('img')?.getAttribute('alt')).toBe('Rainforest suite');
      expect(block.querySelector('video')).toBeNull();
      expect(block.querySelector('.hero-banner-overview-toggle')).toBeNull();
    });

    it('renders eyebrow, h1 heading and description in the content layer', () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      const content = block.querySelector('.hero-banner-overview-content');
      const eyebrow = content?.querySelector('p.hero-banner-overview-eyebrow');
      const heading = content?.querySelector('h1.hero-banner-overview-heading');
      const description = content?.querySelector('p.hero-banner-overview-description');
      expect(eyebrow?.textContent).toBe('Accommodation');
      expect(heading?.textContent).toBe('A Rainforest Retreat');
      expect(description?.textContent).toBe('Wherever you choose to stay, a private outdoor space waits.');
    });

    it('replaces the authored rows with the media and content layers only', () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      expect([...block.children].map((child) => child.className)).toEqual([
        'hero-banner-overview-media',
        'hero-banner-overview-content',
      ]);
    });

    it('sets the root data-testid and applies the authored identity', () => {
      const block = buildBlock({ ...FULL_IMAGE, id: 'rainforest', testId: 'overview-qa' });
      decorate(block);

      expect(block.getAttribute('data-testid')).toBe('hero-banner-overview');
      expect(block.id).toBe('rainforest');
      expect(block.dataset.testId).toBe('overview-qa');
    });

    it('parses content authored before the identity fields existed', () => {
      const block = buildBlock(FULL_IMAGE, { withIdentity: false });
      decorate(block);

      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
      expect(block.querySelector('.hero-banner-overview-media picture')).not.toBeNull();
    });

    it('parses image content when the conditionally hidden mobile row is absent', () => {
      const block = buildBlock({ ...FULL_IMAGE, id: 'rainforest', testId: 'overview-qa' }, { withMobileRow: false });
      decorate(block);

      expect(block.id).toBe('rainforest');
      expect(block.dataset.testId).toBe('overview-qa');
      expect(block.querySelector('.hero-banner-overview-media picture')).not.toBeNull();
      expect(block.querySelector('.hero-banner-overview-eyebrow')?.textContent).toBe('Accommodation');
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
      expect(block.querySelector('.hero-banner-overview-description')?.textContent).toBe(FULL_IMAGE.description);
    });

    it('uses the alt text delivered beside the picture when the img has none', () => {
      const block = buildBlock({
        ...FULL_IMAGE,
        asset: '<picture><img src="/media/room.jpg" alt=""></picture><p>Rainforest suite</p>',
      });
      decorate(block);

      expect(block.querySelector('.hero-banner-overview-media img')?.getAttribute('alt')).toBe('Rainforest suite');
    });

    it('omits empty eyebrow and description without throwing', () => {
      const block = buildBlock({ asset: PICTURE, heading: 'A Rainforest Retreat' });
      expect(() => decorate(block)).not.toThrow();

      expect(block.querySelector('.hero-banner-overview-eyebrow')).toBeNull();
      expect(block.querySelector('.hero-banner-overview-description')).toBeNull();
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
    });

    it('keeps the media layer when the heading is empty', () => {
      const block = buildBlock({ asset: PICTURE });
      decorate(block);

      expect(block.querySelector('h1')).toBeNull();
      expect(block.querySelector('.hero-banner-overview-media picture')).not.toBeNull();
    });

    it('treats an empty media type as image', () => {
      const block = buildBlock({ ...FULL_IMAGE, media: '' });
      decorate(block);

      expect(block.querySelector('.hero-banner-overview-media picture')).not.toBeNull();
      expect(block.querySelector('video')).toBeNull();
    });

    it('carries Universal Editor instrumentation onto the rendered text', () => {
      const block = buildBlock({
        ...FULL_IMAGE,
        heading: '<p data-aue-prop="heading" data-aue-type="text">A Rainforest Retreat</p>',
      });
      decorate(block);

      const heading = block.querySelector('h1');
      expect(heading?.getAttribute('data-aue-prop')).toBe('heading');
      expect(heading?.getAttribute('data-aue-type')).toBe('text');
    });
  });
});
