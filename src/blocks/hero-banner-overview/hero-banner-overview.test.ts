jest.mock('@/app/aem.js', () => ({ loadCSS: jest.fn() }));
jest.mock('@/app/scripts.js', () => ({
  getPageLang: () => 'en',
  moveInstrumentation: (from: Element, to: Element) => {
    [...from.attributes]
      .filter(({ name }) => name.startsWith('data-aue-'))
      .forEach(({ name, value }) => {
        to.setAttribute(name, value);
        from.removeAttribute(name);
      });
  },
}));
jest.mock('@/utils/env.js', () => ({
  isUniversalEditor: () => false,
  resolveDAMUrl: (url: string) => `https://publish.example${url}`,
}));

type Decorate = (block: HTMLElement) => void;

interface Fields {
  id?: string;
  testId?: string;
  media?: string;
  asset?: string;
  videoAlt?: string;
  mobile?: string;
  overlay?: string;
  eyebrow?: string;
  heading?: string;
  description?: string;
}

const PICTURE = '<picture><img src="/media/room.jpg" alt="Rainforest suite"></picture>';
const VIDEO = '<a href="/content/dam/capella/room.mp4">room.mp4</a>';
const VIDEO_MOBILE = '<a href="/content/dam/capella/room-mobile.mp4">room-mobile.mp4</a>';

function buildBlock(fields: Fields, { withIdentity = true, withMobileRow = true } = {}): HTMLElement {
  const cells = [
    ...(withIdentity ? [fields.id ?? ''] : []),
    ...(withIdentity && fields.testId !== undefined ? [fields.testId] : []),
    fields.media ?? 'image',
    fields.asset ?? '',
    ...(fields.videoAlt === undefined ? [] : [fields.videoAlt]),
    ...(withMobileRow ? [fields.mobile ?? ''] : []),
    ...(fields.overlay === undefined ? [] : [fields.overlay]),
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

    it('sets the root data-testid and applies the legacy authored identity', () => {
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

  describe('overlay toggle', () => {
    it.each([['true'], [''], [undefined]])('keeps the overlay when the field is %p', (overlay) => {
      const block = buildBlock({ ...FULL_IMAGE, overlay });
      decorate(block);

      expect(block.classList.contains('no-overlay')).toBe(false);
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
    });

    it.each([['false'], ['No']])('turns the overlay off when the field is %p', (overlay) => {
      const block = buildBlock({ ...FULL_IMAGE, overlay });
      decorate(block);

      expect(block.classList.contains('no-overlay')).toBe(true);
      expect(block.querySelector('.hero-banner-overview-eyebrow')?.textContent).toBe('Accommodation');
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
      expect(block.querySelector('.hero-banner-overview-description')?.textContent).toBe(FULL_IMAGE.description);
    });

    it('finds the overlay row when the optional mobile row is absent', () => {
      const block = buildBlock({ ...FULL_IMAGE, overlay: 'false' }, { withMobileRow: false });
      decorate(block);

      expect(block.classList.contains('no-overlay')).toBe(true);
      expect(block.querySelector('.hero-banner-overview-media picture')).not.toBeNull();
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
    });

    it('works for video blocks too', () => {
      const block = buildBlock({ ...FULL_IMAGE, media: 'video', asset: VIDEO, overlay: 'false' });
      decorate(block);

      expect(block.classList.contains('no-overlay')).toBe(true);
      expect(block.querySelector('video')).not.toBeNull();
    });
  });

  describe('mobile image', () => {
    const MOBILE_PICTURE = '<picture><img src="/media/room-mobile.jpg" alt=""></picture>';

    it('adds a mobile source in front of the desktop sources', () => {
      const block = buildBlock({ ...FULL_IMAGE, mobile: MOBILE_PICTURE });
      decorate(block);

      const picture = block.querySelector('.hero-banner-overview-media picture');
      const source = picture?.firstElementChild as HTMLSourceElement;
      expect(source.tagName).toBe('SOURCE');
      expect(source.getAttribute('media')).toBe('(max-width: 767px)');
      expect(source.getAttribute('srcset')).toBe('/media/room-mobile.jpg');
      expect(picture?.querySelector('img')?.getAttribute('src')).toBe('/media/room.jpg');
      expect(picture?.querySelector('img')?.getAttribute('alt')).toBe('Rainforest suite');
    });

    it('adds no source when no mobile image is authored', () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      expect(block.querySelector('.hero-banner-overview-media source')).toBeNull();
    });

    it('ignores a stale mobile video link in image mode', () => {
      const block = buildBlock({ ...FULL_IMAGE, mobile: VIDEO_MOBILE });
      decorate(block);

      expect(block.querySelector('.hero-banner-overview-media source')).toBeNull();
    });

    it('keeps the mobile image when the overlay row follows it', () => {
      const block = buildBlock({ ...FULL_IMAGE, mobile: MOBILE_PICTURE, overlay: 'true' });
      decorate(block);

      expect(block.querySelector('.hero-banner-overview-media source')).not.toBeNull();
      expect(block.querySelector('.hero-banner-overview-eyebrow')?.textContent).toBe('Accommodation');
    });
  });

  describe('video background', () => {
    const FULL_VIDEO: Fields = { ...FULL_IMAGE, media: 'video', asset: VIDEO };
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    function videoOf(block: HTMLElement): HTMLVideoElement {
      return block.querySelector('.hero-banner-overview-media video') as HTMLVideoElement;
    }

    function toggleOf(block: HTMLElement): HTMLButtonElement {
      return block.querySelector('.hero-banner-overview-toggle') as HTMLButtonElement;
    }

    it('renders a muted, looping, inline, decorative video with a resolved source', () => {
      const block = buildBlock(FULL_VIDEO);
      decorate(block);

      const video = videoOf(block);
      expect(video).not.toBeNull();
      expect(video.muted).toBe(true);
      expect(video.hasAttribute('muted')).toBe(true);
      expect(video.loop).toBe(true);
      expect(video.hasAttribute('playsinline')).toBe(true);
      expect(video.getAttribute('preload')).toBe('metadata');
      expect(video.getAttribute('aria-hidden')).toBe('true');
      expect(video.querySelector('source')?.getAttribute('src')).toBe(
        'https://publish.example/content/dam/capella/room.mp4',
      );
      expect(block.querySelector('picture')).toBeNull();
    });

    it('exposes the video as an image named by the authored alt text', () => {
      const block = buildBlock({
        ...FULL_VIDEO,
        videoAlt: 'Guests walking to their villa',
        mobile: VIDEO_MOBILE,
        overlay: 'false',
      });
      decorate(block);

      const video = videoOf(block);
      expect(video.hasAttribute('aria-hidden')).toBe(false);
      expect(video.getAttribute('role')).toBe('img');
      expect(video.getAttribute('aria-label')).toBe('Guests walking to their villa');
      expect(block.classList.contains('no-overlay')).toBe(true);
      expect(block.querySelector('.hero-banner-overview-eyebrow')?.textContent).toBe('Accommodation');
    });

    it('keeps the video decorative when the alt text row is empty', () => {
      const block = buildBlock({ ...FULL_VIDEO, videoAlt: '', mobile: VIDEO_MOBILE, overlay: 'true' });
      decorate(block);

      const video = videoOf(block);
      expect(video.getAttribute('aria-hidden')).toBe('true');
      expect(video.hasAttribute('role')).toBe(false);
      expect(video.hasAttribute('aria-label')).toBe(false);
    });

    it('appends the toggle after the content layer with its test id', () => {
      const block = buildBlock(FULL_VIDEO);
      decorate(block);

      const toggle = toggleOf(block);
      expect(block.lastElementChild).toBe(toggle);
      expect(toggle.type).toBe('button');
      expect(toggle.getAttribute('data-testid')).toBe('hero-banner-overview-toggle');
      expect(toggle.querySelector('.hero-banner-overview-toggle-icon')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('uses the mobile video below 768px', () => {
      stubMatchMedia({ mobile: true });
      const block = buildBlock({ ...FULL_VIDEO, mobile: VIDEO_MOBILE });
      decorate(block);

      expect(videoOf(block).querySelector('source')?.getAttribute('src')).toBe(
        'https://publish.example/content/dam/capella/room-mobile.mp4',
      );
    });

    it('falls back to the main video on mobile when no mobile video is set', () => {
      stubMatchMedia({ mobile: true });
      const block = buildBlock(FULL_VIDEO);
      decorate(block);

      expect(videoOf(block).querySelector('source')?.getAttribute('src')).toBe(
        'https://publish.example/content/dam/capella/room.mp4',
      );
    });

    it('swaps the source and reloads when crossing the 768px breakpoint', () => {
      const queries = stubMatchMedia({ mobile: false });
      const block = buildBlock({ ...FULL_VIDEO, mobile: VIDEO_MOBILE });
      decorate(block);

      const mobileQuery = queries.find((mql) => mql.media.includes('768px')) as FakeMql;
      mobileQuery.matches = true;
      mobileQuery.listeners.forEach((listener) => listener());

      expect(videoOf(block).querySelector('source')?.getAttribute('src')).toBe(
        'https://publish.example/content/dam/capella/room-mobile.mp4',
      );
      expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    });

    it('autoplays when reduced motion is not requested', () => {
      const block = buildBlock(FULL_VIDEO);
      decorate(block);

      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });

    it('does not autoplay under prefers-reduced-motion and offers Play', () => {
      stubMatchMedia({ reducedMotion: true });
      const block = buildBlock(FULL_VIDEO);
      decorate(block);

      const toggle = toggleOf(block);
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
      expect(toggle.dataset.state).toBe('paused');
      expect(toggle.getAttribute('aria-label')).toBe('Play background video');
    });

    it('mirrors the video play and pause events on the toggle', () => {
      const block = buildBlock(FULL_VIDEO);
      decorate(block);
      const video = videoOf(block);
      const toggle = toggleOf(block);

      video.dispatchEvent(new Event('play'));
      expect(toggle.dataset.state).toBe('playing');
      expect(toggle.getAttribute('aria-label')).toBe('Pause background video');

      video.dispatchEvent(new Event('pause'));
      expect(toggle.dataset.state).toBe('paused');
      expect(toggle.getAttribute('aria-label')).toBe('Play background video');
    });

    it('pauses on click while playing and plays on click while paused', () => {
      stubMatchMedia({ reducedMotion: true });
      const block = buildBlock(FULL_VIDEO);
      decorate(block);
      const video = videoOf(block);
      const toggle = toggleOf(block);

      toggle.click();
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

      video.dispatchEvent(new Event('play'));
      toggle.click();
      expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
    });

    it('falls back to paused when play() is rejected', async () => {
      HTMLMediaElement.prototype.play = jest.fn().mockRejectedValue(new Error('NotAllowedError'));
      const block = buildBlock(FULL_VIDEO);
      decorate(block);
      videoOf(block).dispatchEvent(new Event('play'));

      await flush();

      expect(toggleOf(block).dataset.state).toBe('paused');
      expect(toggleOf(block).getAttribute('aria-label')).toBe('Play background video');
    });

    it('renders nothing in the media layer when video is selected without a video link', () => {
      const block = buildBlock({ ...FULL_IMAGE, media: 'video', asset: PICTURE });
      expect(() => decorate(block)).not.toThrow();

      expect(block.querySelector('.hero-banner-overview-media')?.children).toHaveLength(0);
      expect(block.querySelector('.hero-banner-overview-toggle')).toBeNull();
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
    });

    it('parses video content when the optional mobile row is absent', () => {
      const block = buildBlock({ ...FULL_VIDEO, id: 'rainforest' }, { withMobileRow: false });
      decorate(block);

      expect(block.id).toBe('rainforest');
      expect(videoOf(block)).not.toBeNull();
      expect(toggleOf(block)).not.toBeNull();
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
    });

    it('keeps each toggle bound to its own video', () => {
      stubMatchMedia({ reducedMotion: true });
      const first = buildBlock(FULL_VIDEO);
      const second = buildBlock(FULL_VIDEO);
      decorate(first);
      decorate(second);

      videoOf(second).dispatchEvent(new Event('play'));
      toggleOf(second).click();

      const pause = HTMLMediaElement.prototype.pause as jest.Mock;
      expect(pause).toHaveBeenCalledTimes(1);
      expect(pause.mock.contexts[0]).toBe(videoOf(second));
      expect(toggleOf(first).dataset.state).toBe('paused');
    });
  });

  describe('entrance animation', () => {
    let observers: Array<{ callback: IntersectionObserverCallback; disconnect: jest.Mock; options?: object }>;

    function intersect(isIntersecting = true): void {
      observers.forEach(({ callback }) =>
        callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver),
      );
    }

    beforeEach(() => {
      jest.useFakeTimers();
      observers = [];
      (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = jest.fn(
        (callback: IntersectionObserverCallback, options?: object) => {
          const observer = { callback, options, observe: jest.fn(), disconnect: jest.fn() };
          observers.push(observer);
          return observer;
        },
      );
    });

    afterEach(() => {
      jest.useRealTimers();
      delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
      document.documentElement.classList.remove('adobe-ue-edit');
    });

    function imgOf(block: HTMLElement): HTMLImageElement {
      return block.querySelector('.hero-banner-overview-media img') as HTMLImageElement;
    }

    function pendingImage(block: HTMLElement): HTMLImageElement {
      const img = imgOf(block);
      Object.defineProperty(img, 'complete', { configurable: true, value: false });
      return img;
    }

    it('splits the heading and the description into words while keeping their text', () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      const heading = block.querySelector('h1') as HTMLElement;
      const words = [
        ...block.querySelectorAll<HTMLElement>('.hero-banner-overview-description .hero-banner-overview-word'),
      ];
      expect(block.classList.contains('is-animated')).toBe(true);
      expect(heading.querySelector('.hero-banner-overview-heading-text')?.textContent).toBe('A Rainforest Retreat');
      expect(heading.textContent).toBe('A Rainforest Retreat');
      expect(words.map((word) => word.textContent)).toEqual(FULL_IMAGE.description?.split(' '));
      expect(words.map((word) => word.style.getPropertyValue('--i'))).toEqual(words.map((_, i) => String(i)));
      expect(block.querySelector('.hero-banner-overview-description')?.textContent).toBe(FULL_IMAGE.description);
    });

    it('starts only once the block is seen and the image has loaded', async () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);
      const img = pendingImage(block);

      await jest.advanceTimersByTimeAsync(100);
      expect(block.classList.contains('is-loaded')).toBe(false);

      intersect();
      await jest.advanceTimersByTimeAsync(100);
      expect(block.classList.contains('is-loaded')).toBe(false);

      img.dispatchEvent(new Event('load'));
      await jest.advanceTimersByTimeAsync(100);
      expect(block.classList.contains('is-loaded')).toBe(true);
    });

    it('ignores observer callbacks while the block is out of view', async () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      intersect(false);
      await jest.advanceTimersByTimeAsync(2000);
      expect(block.classList.contains('is-loaded')).toBe(false);
      expect(observers[0].disconnect).not.toHaveBeenCalled();
    });

    it('falls back 1.5s after the block is seen when the media never loads', async () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);
      pendingImage(block);

      intersect();
      await jest.advanceTimersByTimeAsync(1499);
      expect(block.classList.contains('is-loaded')).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect(block.classList.contains('is-loaded')).toBe(true);
    });

    it('plays once: stops observing after the first sighting', async () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      intersect();
      await jest.advanceTimersByTimeAsync(100);
      expect(observers).toHaveLength(1);
      expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
      expect(observers[0].options).toEqual({ rootMargin: '0px 0px -20% 0px' });
    });

    it('restores the original text and drops the animation state at the end of the timeline', async () => {
      const block = buildBlock(FULL_IMAGE);
      decorate(block);
      const description = block.querySelector('.hero-banner-overview-description') as HTMLElement;
      const wordCount = description.querySelectorAll('.hero-banner-overview-word').length;
      Object.defineProperty(imgOf(block), 'complete', { configurable: true, value: true });

      intersect();
      for (let ms = 0; ms < 1500 && !block.classList.contains('is-loaded'); ms += 1) {
        await jest.advanceTimersByTimeAsync(1);
      }
      expect(block.classList.contains('is-loaded')).toBe(true);

      await jest.advanceTimersByTimeAsync(1150 + wordCount * 28 + 1300 - 1);
      expect(description.querySelector('.hero-banner-overview-word')).not.toBeNull();

      await jest.advanceTimersByTimeAsync(1);
      expect(description.children).toHaveLength(0);
      expect(description.textContent).toBe(FULL_IMAGE.description);
      expect(block.querySelector('h1')?.children).toHaveLength(0);
      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
      expect(block.classList.contains('is-animated')).toBe(false);
    });

    it('waits for the first video frame', async () => {
      const block = buildBlock({ ...FULL_IMAGE, media: 'video', asset: VIDEO });
      decorate(block);
      const video = block.querySelector('video') as HTMLVideoElement;

      intersect(false);
      expect(video.preload).toBe('none');
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
      intersect();
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(100);
      expect(block.classList.contains('is-loaded')).toBe(false);

      video.dispatchEvent(new Event('loadeddata'));
      await jest.advanceTimersByTimeAsync(100);
      expect(block.classList.contains('is-loaded')).toBe(true);
    });

    it('shows the final state without splitting under prefers-reduced-motion', () => {
      stubMatchMedia({ reducedMotion: true });
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      expect(block.classList.contains('is-animated')).toBe(false);
      expect(block.querySelector('.hero-banner-overview-word')).toBeNull();
      expect(observers).toHaveLength(0);
    });

    it('does not animate in the Universal Editor', () => {
      document.documentElement.classList.add('adobe-ue-edit');
      const block = buildBlock(FULL_IMAGE);
      decorate(block);

      expect(block.classList.contains('is-animated')).toBe(false);
      expect(block.querySelector('.hero-banner-overview-heading-text')).toBeNull();
    });
  });

  describe('floating bar', () => {
    let loadCSS: jest.Mock;

    function buildAccommodationBlock(marker = 'bar-accommodation'): HTMLElement {
      const cells = ['', '', 'image', PICTURE, '', 'true', marker, 'Stay', 'A Rainforest Retreat'];
      if (marker === 'bar-accommodation') {
        cells.push('DATES', 'GUESTS', 'GUEST', 'Adult', 'Children', 'Done', 'BOOK', 'https://be.synxis.com/?hotel=1');
      } else cells.push('A description');
      const block = document.createElement('div');
      block.className = 'hero-banner-overview block';
      block.innerHTML = cells.map((cell) => `<div><div>${cell}</div></div>`).join('');
      document.body.append(block);
      return block;
    }

    const settle = async (): Promise<void> => {
      for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
    };
    const bars = (block: HTMLElement) => block.querySelectorAll('[data-testid="hero-banner-overview-floating-bar"]');

    beforeEach(() => {
      ({ loadCSS } = jest.requireMock('@/app/aem.js'));
      loadCSS.mockReset().mockResolvedValue(undefined);
      global.ResizeObserver = class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      };
    });

    afterEach(() => jest.restoreAllMocks());

    it('Normal has no slot and never loads bar styles', async () => {
      const block = buildAccommodationBlock('bar-none');
      decorate(block);
      await settle();

      expect(block.classList.contains('has-floating-bar')).toBe(false);
      expect(block.querySelector('.hero-banner-overview-slot')).toBeNull();
      expect(bars(block)).toHaveLength(0);
      expect(loadCSS).not.toHaveBeenCalled();
    });

    it('Accommodation creates the slot synchronously, then one bar', async () => {
      const block = buildAccommodationBlock();
      decorate(block);

      const slot = block.querySelector(':scope > .hero-banner-overview-slot');
      expect(block.classList.contains('has-floating-bar')).toBe(true);
      expect(slot).not.toBeNull();
      expect(bars(block)).toHaveLength(0);

      await settle();
      expect(bars(block)).toHaveLength(1);
      expect(bars(block)[0]?.parentElement).toBe(slot);
      expect(loadCSS.mock.calls.map(([href]) => href).sort()).toEqual([
        '/styles/booking-controls.css',
        '/styles/hero-floating-bar.css',
      ]);
    });

    it('keeps the h1 and omits the description', () => {
      const block = buildAccommodationBlock();
      decorate(block);

      expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
      expect(block.querySelector('.hero-banner-overview-description')).toBeNull();
    });

    it.each(['booking-controls', 'hero-floating-bar'])(
      'removes the slot and has-floating-bar when loading fails (%s), leaving the hero intact',
      async (name) => {
        const log = jest.spyOn(console, 'error').mockImplementation(() => {});
        loadCSS.mockImplementation((href: string) =>
          href.includes(name) ? Promise.reject(new Error('404')) : Promise.resolve(),
        );
        const block = buildAccommodationBlock();
        decorate(block);
        await settle();

        expect(block.classList.contains('has-floating-bar')).toBe(false);
        expect(block.querySelector('.hero-banner-overview-slot')).toBeNull();
        expect(bars(block)).toHaveLength(0);
        expect(block.querySelector('h1')?.textContent).toBe('A Rainforest Retreat');
        expect(block.querySelector('.hero-banner-overview-media picture')).not.toBeNull();
        expect(log).toHaveBeenCalled();
      },
    );

    it('builds no bar when the block is gone before loading finishes', async () => {
      const listen = jest.spyOn(window, 'addEventListener');
      const block = buildAccommodationBlock();
      decorate(block);
      const slot = block.querySelector('.hero-banner-overview-slot') as HTMLElement;
      block.remove();
      await settle();

      expect(slot.childElementCount).toBe(0);
      expect(listen.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(0);
    });

    it('builds the bar once a hero decorated in a fragment reaches the page', async () => {
      const resized: Array<() => void> = [];
      global.ResizeObserver = class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      } as unknown as typeof ResizeObserver;
      // fragment.ts decorates inside a detached <main>, then moves the result into the page.
      const main = document.createElement('main');
      const block = buildAccommodationBlock();
      main.append(block);
      decorate(block);
      await settle();
      expect(bars(block)).toHaveLength(0);

      document.body.append(block);
      resized.forEach((notify) => notify());
      await settle();

      expect(bars(block)).toHaveLength(1);
    });

    it('removes the slot when the bar module fails to load', async () => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.doMock('./lib/accommodation-bar', () => {
        throw new Error('chunk 404');
      });
      const block = buildAccommodationBlock();
      decorate(block);
      await settle();
      jest.dontMock('./lib/accommodation-bar');

      expect(block.classList.contains('has-floating-bar')).toBe(false);
      expect(block.querySelector('.hero-banner-overview-slot')).toBeNull();
      expect(log).toHaveBeenCalled();
    });
  });
});
