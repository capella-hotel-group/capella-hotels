import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadBlock,
  loadSection,
  loadSections,
  loadCSS,
} from './aem.js';
import { isUniversalEditor } from '@/utils/env';

/**
 * Moves all the attributes from a given elmenet to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveAttributes(from: Element, to: Element | null, attributes?: string[]): void {
  const attrs = attributes ?? [...from.attributes].map(({ nodeName }) => nodeName);
  attrs.forEach((attr) => {
    const value = from.getAttribute(attr);
    if (value) {
      to?.setAttribute(attr, value);
      from.removeAttribute(attr);
    }
  });
}

/**
 * Move instrumentation attributes from a given element to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveInstrumentation(from: Element, to: Element | null): void {
  moveAttributes(
    from,
    to,
    [...from.attributes]
      .map(({ nodeName }) => nodeName)
      .filter((attr) => attr.startsWith('data-aue-') || attr.startsWith('data-richtext-')),
  );
}

const RTL_LANGS = ['ar', 'he', 'fa', 'ur'];

// Known site segments — update when a new site is added.
export const SUPPORTED_SITES = ['global', 'bangkok', 'sanya', 'singapore', 'test-pages'];

// Site segment used by header/footer fragment path resolution when the URL has no
// recognized site segment (e.g. `/en/page`, or any path while multi-site/multi-language
// is not yet set up) — see docs/header-footer-fragment-path-resolution.md. Empty string
// means "no default": resolves to the root fragment (`/nav`, `/footer`). Set back to
// 'global' to restore the previous default-to-global behavior once multi-language is set up.
export const DEFAULT_SITE_SEGMENT = 'global';

// Maps URL path slugs to valid BCP 47 language tags.
// Only needed for slugs that differ from the BCP 47 primary (e.g. "jp" → "ja").
export const LANG_MAP: Record<string, string> = {
  'zh-cn': 'zh-CN',
  jp: 'ja',
};

// Valid ISO 639-1 language primaries supported by this site.
// Used to distinguish language codes (ar, en) from market/country codes (qa, sa, ae).
export const VALID_LANG_PRIMARIES = new Set([
  'ar',
  'en',
  'fr',
  'de',
  'ja',
  'ko',
  'zh',
  'he',
  'fa',
  'ur',
  'it',
  'es',
  'pt',
  'ru',
  'nl',
  'tr',
  'hi',
  'vi',
  'th',
  'id',
  'ms',
]);

/** * Detects the page language from the URL path and normalizes it to a BCP 47 tag.
 * Checks LANG_MAP aliases first, then validates primary against VALID_LANG_PRIMARIES.
 * Skips market/country codes (qa, sa, ae) that are not valid language primaries.
 * Falls back to "en".
 * @returns {string} BCP 47 language tag
 */
export function getPageLang(): string {
  const segments = window.location.pathname.split('/').filter(Boolean);
  const match = segments.find((s) => {
    const lower = s.toLowerCase();
    return LANG_MAP[lower] || VALID_LANG_PRIMARIES.has(lower.split('-')[0] ?? '');
  });
  if (!match) return 'en';
  const lower = match.toLowerCase();
  if (LANG_MAP[lower]) return LANG_MAP[lower];
  const parts = lower.split('-');
  return parts.length > 1 ? `${parts[0]}-${(parts[1] ?? '').toUpperCase()}` : (parts[0] ?? 'en');
}

/**
 * Sets dir="rtl" and body.is-rtl for RTL languages.
 * Must run before any block decoration.
 * @param {string} lang BCP 47 language tag
 */
function applyDirection(lang: string): void {
  const primary = lang.split('-')[0] ?? '';
  if (RTL_LANGS.includes(primary)) {
    document.documentElement.setAttribute('dir', 'rtl');
    document.body.classList.add('is-rtl');
  }
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts(): Promise<void> {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Decorates paragraphs containing a single link as buttons.
 * @param {HTMLElement} main The main container element
 */
export function decorateButtons(main: Element): void {
  main.querySelectorAll<HTMLAnchorElement>('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent || '';
    const p = a.closest('p');
    if (!p) return;
    const text = (a.textContent ?? '').trim();

    // quick structural checks
    if (a.querySelector('img') || (p.textContent ?? '').trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location.href).href) return;
    } catch {
      /* continue */
    }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) {
      // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else if (em) {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks(): void {
  try {
    // TODO: add auto block, if needed
  } catch (error) {
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
export function decorateMain(main: Element): void {
  decorateIcons(main);
  buildAutoBlocks();
  decorateSections(main);
  decorateBlocks(main);
  decorateButtons(main);
}

/**
 * UE fragment pages already contain the authored header/footer content in main.
 * Skip site-wide chrome before fetching it to prevent duplicates and flashing;
 * regular UE pages and standalone preview/live pages keep their chrome.
 */
function isFragmentAuthoringPage(): boolean {
  return isUniversalEditor() && /\/(?:nav|header|footer)(?:\.html)?\/?$/.test(window.location.pathname);
}

let headerStarted = false;

/** Loads the header once, from the eager phase when a full-screen hero opens the page, else from the lazy phase. */
function startHeader(doc: Document): void {
  if (headerStarted) return;
  headerStarted = true;
  const header = doc.querySelector<HTMLElement>('header');
  if (!header) return;
  if (isFragmentAuthoringPage()) header.hidden = true;
  else loadHeader(header);
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc: Document): Promise<void> {
  const lang = getPageLang();
  document.documentElement.lang = lang;
  applyDirection(lang);
  decorateTemplateAndTheme();
  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    const firstSection = main.querySelector<HTMLElement>('.section');
    const hero = firstSection?.querySelector<HTMLElement>(
      ':scope > .hero-video-wrapper:first-child > .hero-video.block',
    );
    if (firstSection && hero && !isUniversalEditor()) {
      const poster = hero.querySelector<HTMLImageElement>('picture img');
      if (poster) {
        poster.fetchPriority = 'high';
        poster.loading = 'eager';
      }
      // A full-screen hero can paint independently of the remaining blocks in its section.
      const decoded = poster?.decode().catch(() => undefined);
      await loadBlock(hero);
      firstSection.classList.add('hero-video-first');
      firstSection.style.display = '';
      // Chrome does not count a poster that covers the whole viewport as the LCP, so the header logo
      // becomes it. Start the header with the poster instead of after the first section.
      startHeader(doc);
      // Give the poster a paint before more stylesheets and media compete for bandwidth.
      await decoded;
      if (!doc.hidden) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }
      await loadSection(firstSection);
      firstSection.classList.remove('hero-video-first');
    } else if (firstSection) {
      await loadSection(firstSection, waitForFirstImage);
    }
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc: Document): Promise<void> {
  const isFragmentAuthoring = isFragmentAuthoringPage();
  startHeader(doc);

  const main = doc.querySelector('main');
  if (main) await loadSections(main);

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  const footer = doc.querySelector<HTMLElement>('footer');
  if (footer) {
    if (isFragmentAuthoring) footer.hidden = true;
    else loadFooter(footer);
  }

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed(): void {
  window.setTimeout(() => import('./delayed.js'), 3000);
  // load anything that can be postponed to the latest here
}

async function loadPage(): Promise<void> {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();
