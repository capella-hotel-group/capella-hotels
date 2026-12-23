import { whenNear } from '@/utils/when-near';
import { moveInstrumentation } from '@/app/scripts.js';
import { applyBlockIdentity } from '@/utils/block-identity.js';
import { resolveDAMUrl } from '@/utils/env.js';
import { parseHeroRows } from './lib/parse';
import type { AccommodationConfig } from './lib/parse';

const BLOCK = 'hero-banner-overview';
const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

const LABEL_PAUSE = 'Pause background video';
const LABEL_PLAY = 'Play background video';

// Mirror the description transition in the CSS: delay 1.15s + i * .028s, 1.2s long (+ .1s slack).
const WORDS_START_MS = 1150;
const WORD_STAGGER_MS = 28;
const WORD_SETTLE_MS = 1300;
const ENTRANCE_FALLBACK_MS = 1500;
const SEEN_ROOT_MARGIN = '0px 0px -20% 0px';

interface BackgroundVideo {
  video: HTMLVideoElement;
  toggle: HTMLButtonElement;
  start: () => void;
}

const textOf = (el?: Element | null): string => el?.textContent?.trim() ?? '';

// One <img> serves both sizes: the mobile source goes first so it wins below the breakpoint.
function applyMobileSource(picture: Element, mobileRow?: Element): void {
  const src = mobileRow?.querySelector('img')?.getAttribute('src');
  if (!src) return;
  const source = document.createElement('source');
  source.media = MOBILE_MEDIA_QUERY;
  source.srcset = src;
  picture.prepend(source);
}

// Alt text collapses into the asset cell as a sibling of the picture when the img carries none.
function applyAlt(cell: Element | null | undefined, picture: Element): void {
  const img = picture.querySelector('img');
  if (!img || img.getAttribute('alt')) return;
  const alt = textOf([...(cell?.children ?? [])].find((el) => !el.querySelector('picture, img, a')));
  if (alt) img.setAttribute('alt', alt);
}

function buildText(tag: 'p' | 'h1', part: string, cell: Element | null | undefined): HTMLElement | null {
  const text = cell?.textContent?.trim();
  if (!cell || !text) return null;
  const el = document.createElement(tag);
  el.className = `${BLOCK}-${part}`;
  el.textContent = text;
  moveInstrumentation(cell.querySelector('[data-aue-prop]') ?? cell, el);
  return el;
}

function buildBackgroundVideo(desktopSrc: string, mobileSrc: string, alt: string): BackgroundVideo {
  const mqMobile = window.matchMedia('(width < 768px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pickSrc = () => (mqMobile.matches && mobileSrc ? mobileSrc : desktopSrc);

  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.preload = 'none';
  // iOS only allows muted inline autoplay when these exist as attributes
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  if (alt) {
    video.setAttribute('role', 'img');
    video.setAttribute('aria-label', alt);
  } else {
    video.setAttribute('aria-hidden', 'true');
  }
  const source = document.createElement('source');
  source.type = 'video/mp4';
  source.src = pickSrc();
  video.append(source);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = `${BLOCK}-toggle`;
  toggle.setAttribute('data-testid', `${BLOCK}-toggle`);
  const icon = document.createElement('span');
  icon.className = `${BLOCK}-toggle-icon`;
  icon.setAttribute('aria-hidden', 'true');
  toggle.append(icon);

  const setPlaying = (playing: boolean) => {
    toggle.dataset.state = playing ? 'playing' : 'paused';
    toggle.setAttribute('aria-label', playing ? LABEL_PAUSE : LABEL_PLAY);
  };
  const play = () => {
    video.play().catch(() => setPlaying(false));
  };

  setPlaying(false);
  video.addEventListener('play', () => setPlaying(true));
  video.addEventListener('pause', () => setPlaying(false));
  toggle.addEventListener('click', () => {
    if (toggle.dataset.state === 'playing') video.pause();
    else play();
  });
  mqMobile.addEventListener('change', () => {
    const next = pickSrc();
    if (source.getAttribute('src') === next) return;
    const resume = toggle.dataset.state === 'playing';
    source.src = next;
    video.load();
    if (resume) play();
  });

  return {
    video,
    toggle,
    start: () => {
      video.preload = 'metadata';
      if (!reducedMotion) play();
    },
  };
}

function shouldSkipEntrance(): boolean {
  return (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.classList.contains('adobe-ue-edit') ||
    window.self !== window.top
  );
}

function wrapHeading(heading: HTMLElement): void {
  const text = document.createElement('span');
  text.className = `${BLOCK}-heading-text`;
  text.append(...heading.childNodes);
  heading.append(text);
}

function splitWords(el: HTMLElement): number {
  let index = 0;
  const parts = (el.textContent ?? '').split(/(\s+)/).filter(Boolean);
  el.replaceChildren(
    ...parts.map((part) => {
      if (/^\s+$/.test(part)) return document.createTextNode(part);
      const word = document.createElement('span');
      word.className = `${BLOCK}-word`;
      word.style.setProperty('--i', String(index));
      word.textContent = part;
      index += 1;
      return word;
    }),
  );
  return index;
}

function mediaReady(el: HTMLImageElement | HTMLVideoElement | null): Promise<void> {
  if (!el) return Promise.resolve();
  const isImage = el instanceof HTMLImageElement;
  if (isImage ? el.complete : el.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
  return new Promise((resolve) => {
    el.addEventListener(isImage ? 'load' : 'loadeddata', () => resolve(), { once: true });
    el.addEventListener('error', () => resolve(), { once: true });
  });
}

const nextFrames = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

function whenSeen(block: HTMLElement, callback: () => void): void {
  if (!('IntersectionObserver' in window)) {
    callback();
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      callback();
    },
    { rootMargin: SEEN_ROOT_MARGIN },
  );
  observer.observe(block);
}

// Text is split into spans only for the timeline, then put back so authored text and layout stay untouched.
function animateEntrance(block: HTMLElement, mediaEl: HTMLImageElement | HTMLVideoElement | null): void {
  const heading = block.querySelector<HTMLElement>(`.${BLOCK}-heading`);
  const description = block.querySelector<HTMLElement>(`.${BLOCK}-description`);
  const headingText = heading?.textContent ?? '';
  const descriptionText = description?.textContent ?? '';
  if (heading) wrapHeading(heading);
  const wordCount = description ? splitWords(description) : 0;
  block.classList.add('is-animated');

  let played = false;
  const play = () => {
    if (played) return;
    played = true;
    block.classList.add('is-loaded');
    setTimeout(
      () => {
        if (heading) heading.textContent = headingText;
        if (description) description.textContent = descriptionText;
        block.classList.remove('is-animated');
      },
      WORDS_START_MS + wordCount * WORD_STAGGER_MS + WORD_SETTLE_MS,
    );
  };

  whenSeen(block, () => {
    setTimeout(play, ENTRANCE_FALLBACK_MS);
    mediaReady(mediaEl)
      .then(() => document.fonts?.ready)
      .then(nextFrames)
      .then(play);
  });
}

// A hero in a fragment is decorated detached and moved into the page afterwards. Observing the element
// itself needs no global listener, so a hero that never arrives leaves nothing behind.
// Relies on the element having a non-zero box once connected: a ResizeObserver stays silent for a 0x0 one.
function whenConnected(el: Element): Promise<void> {
  return new Promise((resolve) => {
    if (el.isConnected) {
      resolve();
      return;
    }
    const observer = new ResizeObserver(() => {
      if (!el.isConnected) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(el);
  });
}

// The bar is optional: the hero never waits for it, and gives its space back if it cannot load.
async function loadFloatingBar(block: HTMLElement, slot: HTMLElement, config: AccommodationConfig): Promise<void> {
  try {
    // Both imported here, so that a Normal hero requests nothing for the bar.
    const [{ buildAccommodationBar }, { watchBar }, styled] = await Promise.all([
      import('./lib/accommodation-bar'),
      import('./lib/sticky'),
      import('./lib/bar-styles').then(({ loadBarStyles }) => loadBarStyles()),
    ]);
    if (styled.includes(false)) throw new Error('stylesheet unavailable');
    // Building for a detached slot would leave window listeners behind if it was re-rendered meanwhile.
    await whenConnected(slot);
    const bar = buildAccommodationBar(config);
    slot.append(bar.root);
    watchBar(slot, bar);
  } catch (error) {
    console.error(`[${BLOCK}] Failed to load the booking bar:`, error);
    slot.remove();
    block.classList.remove('has-floating-bar');
  }
}

export default function decorate(block: HTMLElement): void {
  const rows = [...block.children] as HTMLElement[];
  const parsed = parseHeroRows(rows);
  const { identityCount, isVideo, assetRow, videoAltRow, mobileRow, overlayRow, textRows } = parsed;
  const { accommodation, sourceRows } = parsed;
  applyBlockIdentity(block, rows, { contentRows: rows.length - identityCount });
  const [eyebrowRow, headingRow, descriptionRow] = textRows;
  const showOverlay = !['false', 'no'].includes(textOf(overlayRow).toLowerCase());

  const media = document.createElement('div');
  media.className = `${BLOCK}-media`;
  let background: BackgroundVideo | null = null;

  if (isVideo) {
    const href = assetRow?.querySelector('a')?.getAttribute('href');
    if (href) {
      const mobileHref = mobileRow?.querySelector('a')?.getAttribute('href');
      background = buildBackgroundVideo(
        resolveDAMUrl(href),
        mobileHref ? resolveDAMUrl(mobileHref) : '',
        textOf(videoAltRow),
      );
      media.append(background.video);
    }
  } else {
    const picture = assetRow?.querySelector('picture');
    if (picture) {
      applyAlt(assetRow?.firstElementChild, picture);
      applyMobileSource(picture, mobileRow);
      media.append(picture);
    }
  }

  const content = document.createElement('div');
  content.className = `${BLOCK}-content`;
  content.append(
    ...[
      buildText('p', 'eyebrow', eyebrowRow?.firstElementChild),
      buildText('h1', 'heading', headingRow?.firstElementChild),
      accommodation ? null : buildText('p', 'description', descriptionRow?.firstElementChild),
    ].filter((el): el is HTMLElement => el !== null),
  );

  let slot: HTMLElement | null = null;
  if (accommodation) {
    slot = document.createElement('div');
    slot.className = `${BLOCK}-slot`;
    block.classList.add('has-floating-bar');
  }

  block.setAttribute('data-testid', BLOCK);
  block.classList.toggle('no-overlay', !showOverlay);
  sourceRows.forEach((row) => row.classList.add(`${BLOCK}-source`));
  const extras = [background?.toggle, slot].filter((el): el is HTMLElement => !!el);
  block.replaceChildren(media, content, ...extras, ...sourceRows);
  if (slot && accommodation) void loadFloatingBar(block, slot, accommodation);
  if (background) whenNear(block, background.start);
  if (!shouldSkipEntrance()) animateEntrance(block, media.querySelector('img, video'));
}
