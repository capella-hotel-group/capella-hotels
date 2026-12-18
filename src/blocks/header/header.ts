import { getMetadata } from '@/app/aem.js';
import { loadFragment } from '@/blocks/fragment/fragment.js';
import {
  moveInstrumentation,
  SUPPORTED_SITES,
  DEFAULT_SITE_SEGMENT,
  LANG_MAP,
  VALID_LANG_PRIMARIES,
} from '@/app/scripts.js';
import { isUniversalEditor } from '@/utils/env';
import { cssPx, watchHeaderScroll } from './lib/scroll-state';

if (!('ontouchstart' in window) && !navigator.maxTouchPoints) {
  document.documentElement.classList.add('no-touch');
}

const NEW_TAB_LABEL = 'opens in a new tab';
const MAIN_NAV_LABEL = 'Main navigation';
const PANEL_ID = 'header-menu-panel';
const LANGUAGE_LABEL = 'Language';

function watchHeaderTheme(header: HTMLElement): void {
  let frame = 0;
  const update = (): void => {
    frame = 0;
    // Resting bar height from CSS, so neither the slide-out nor the height transition moves the probe (browsers
    // resolve the var() inside the computed custom property, e.g. 104px once solid).
    const probe = cssPx(header, '--site-header-height', header.getBoundingClientRect().height) - 1;
    const match = [...document.querySelectorAll<HTMLElement>('[data-header-theme]')].find((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return top <= probe && probe < bottom;
    });
    const theme = match?.dataset.headerTheme;
    if (header.dataset.theme === theme) return;
    if (theme) header.dataset.theme = theme;
    else delete header.dataset.theme;
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-header-theme'],
  });
  schedule();
}

// Marks a link as opening a new tab and tells assistive technology about it.
function applyNewTab(anchor: HTMLAnchorElement): void {
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  const name = anchor.getAttribute('aria-label');
  if (name) {
    // aria-label replaces the link's content, so a child hint would never be announced.
    anchor.setAttribute('aria-label', `${name} (${NEW_TAB_LABEL})`);
    return;
  }
  const hint = document.createElement('span');
  hint.className = 'header-sr-only';
  hint.textContent = ` (${NEW_TAB_LABEL})`;
  anchor.append(hint);
}

// Derives a BCP 47 tag from the first language segment of an option's URL (mirrors getPageLang).
function langFromHref(href: string): string {
  const path = href.split(/[?#]/)[0] ?? '';
  const segment = path
    .split('/')
    .map((part) => part.toLowerCase())
    .find((part) => LANG_MAP[part] || VALID_LANG_PRIMARIES.has(part.split('-')[0] ?? ''));
  if (!segment) return '';
  const mapped = LANG_MAP[segment];
  if (mapped) return mapped;
  const [primary = '', region] = segment.split('-');
  return region ? `${primary}-${region.toUpperCase()}` : primary;
}

interface NavLanguage {
  label: string;
  shortLabel: string;
  href: string;
  openInNewTab: boolean;
  source: Element;
}

interface NavLink {
  label: string;
  note: string | null;
  href: string;
  openInNewTab: boolean;
  source: Element;
}

interface NavRegion {
  label: string;
  mergeColumns: boolean;
  links: NavLink[];
  source: Element;
}

interface NavPromo {
  picture: Element | null;
  ctaLabel: string;
  ctaHref: string;
}

type NavVariant = 'global' | 'destination';

interface NavCategory {
  label: string;
  variant: NavVariant;
  href: string;
  openInNewTab: boolean;
  regions: NavRegion[];
  promo: NavPromo | null;
  source: Element;
}

type NavMarker = 'open-in-new-tab' | 'open-in-same-tab' | 'merge-columns';

// Strips a trailing "| <marker>" segment authored in the RTE (case-insensitive); text
// that doesn't end in one of the 3 known markers is returned unchanged, unstripped.
function splitMarker(raw: string): { label: string; marker: NavMarker | null } {
  const match = raw.match(/^(.*)\|\s*(open-in-new-tab|open-in-same-tab|merge-columns)\s*$/i);
  if (!match) return { label: raw.trim(), marker: null };
  return { label: (match[1] ?? '').trim(), marker: (match[2] ?? '').toLowerCase() as NavMarker };
}

function readCategoryMarker(raw: string): { label: string; variant: NavVariant } {
  const { label, marker } = splitMarker(raw);
  const match = label.match(/^(.*)\|\s*nav--(global|destination)\s*$/i);
  if (!match) return { label: raw, variant: 'global' };
  return {
    label: `${match[1]?.trim() ?? ''}${marker ? ` | ${marker}` : ''}`,
    variant: match[2]?.toLowerCase() === 'destination' ? 'destination' : 'global',
  };
}

function getFragmentBasePath(): string {
  const segments = window.location.pathname.split('/').filter(Boolean);
  const siteIdx = segments.findIndex((s) => SUPPORTED_SITES.includes(s));
  const site = siteIdx !== -1 ? segments[siteIdx] : DEFAULT_SITE_SEGMENT;

  const afterSite = siteIdx !== -1 ? segments.slice(siteIdx + 1) : segments;
  const rawLang = afterSite[0]?.toLowerCase() ?? '';
  const isLang = rawLang && (LANG_MAP[rawLang] || VALID_LANG_PRIMARIES.has(rawLang.split('-')[0] ?? ''));
  const lang = isLang ? rawLang : '';

  const parts = [site, lang].filter(Boolean);
  return parts.length ? `/${parts.join('/')}` : '';
}

function getSiblingNavPath(): string {
  const segments = window.location.pathname.split('/').filter(Boolean);
  segments.pop();
  return `/${[...segments, 'nav'].join('/')}`;
}

// Text of an element excluding any nested <ul>/<ol>, so a label wrapped in a <p>
// (e.g. <li><p>Label</p><ul>...</ul></li>, produced by the rich text editor) is still read.
function directText(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('ul, ol').forEach((list) => list.remove());
  return (clone.textContent ?? '').trim();
}

// Like directText, but also splits off a <sub> element's text (e.g. an opening year
// authored as "SHENZHEN<sub>(2029)</sub>") so it can render as its own line.
function directTextWithNote(el: Element): { text: string; note: string | null } {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('ul, ol').forEach((list) => list.remove());
  const sub = clone.querySelector('sub');
  const note = sub?.textContent?.trim() || null;
  sub?.remove();
  return { text: (clone.textContent ?? '').trim(), note };
}

function readLanguages(chromeSection: Element): NavLanguage[] {
  const outerItem = chromeSection.querySelector(':scope .default-content-wrapper > ul > li');
  const innerList = outerItem?.querySelector(':scope > ul');
  if (!innerList) return [];
  return [...innerList.children].map((item) => {
    const anchor = item.querySelector('a');
    const { label, marker } = splitMarker(directText(item));
    return {
      label,
      shortLabel: label.slice(0, 2).toUpperCase(),
      href: anchor?.getAttribute('href') ?? '#',
      openInNewTab: marker === 'open-in-new-tab',
      source: item,
    };
  });
}

function readLinkItem(item: Element): NavLink {
  const anchor = item.querySelector<HTMLAnchorElement>('a');
  const { text, note } = directTextWithNote(item);
  const { label, marker } = splitMarker(text);
  return {
    label,
    note,
    href: anchor?.getAttribute('href') ?? '',
    openInNewTab: marker === 'open-in-new-tab',
    source: item,
  };
}

// A <li> with its own nested <ul> is a labeled region; a <li> with no nested <ul> is a
// flat link directly under the category. Consecutive flat links are grouped into one
// unlabeled region so they still render through the existing region-based UI.
function readCategoryRegions(topItem: Element): NavRegion[] {
  const nestedList = topItem.querySelector(':scope > ul');
  if (!nestedList) return [];
  const regions: NavRegion[] = [];
  let flatLinks: NavLink[] = [];
  const flushFlatLinks = () => {
    if (flatLinks.length) {
      regions.push({ label: '', mergeColumns: false, links: flatLinks, source: nestedList });
      flatLinks = [];
    }
  };
  [...nestedList.children].forEach((item) => {
    const childList = item.querySelector(':scope > ul');
    if (childList) {
      flushFlatLinks();
      const { label, marker } = splitMarker(directText(item));
      regions.push({
        label,
        mergeColumns: marker === 'merge-columns',
        links: [...childList.children].map((linkItem) => readLinkItem(linkItem)),
        source: item,
      });
    } else {
      flatLinks.push(readLinkItem(item));
    }
  });
  flushFlatLinks();
  return regions;
}

function readPromo(heroBlock: Element): NavPromo | null {
  const picture = heroBlock.querySelector('picture');
  const cta = heroBlock.querySelector<HTMLAnchorElement>('a');
  if (!picture && !cta) return null;
  const img = picture?.querySelector('img');
  const src = img?.getAttribute('src');
  // Defer the promo image request until its category is actually shown (see
  // setActiveCategory, which restores src from data-src only for the active category).
  if (img && src) {
    img.removeAttribute('src');
    img.dataset.src = src;
  }
  return {
    picture,
    ctaLabel: cta?.textContent?.trim() ?? '',
    ctaHref: cta?.getAttribute('href') ?? '',
  };
}

function readCategoryFromList(rootList: Element): NavCategory | null {
  const topItem = rootList.querySelector(':scope > li');
  if (!topItem) return null;
  const anchor = topItem.querySelector<HTMLAnchorElement>(':scope > a');
  const category = readCategoryMarker(directText(topItem));
  const { label, marker } = splitMarker(category.label);
  return {
    label,
    variant: category.variant,
    href: anchor?.getAttribute('href') ?? '',
    openInNewTab: marker === 'open-in-new-tab',
    regions: readCategoryRegions(topItem),
    promo: null,
    source: topItem,
  };
}

function isWithinSeparator(element: Element): boolean {
  return Boolean(element.closest('.separator'));
}

function readCategories(menuSection: Element): NavCategory[] {
  const categories: NavCategory[] = [];
  [...menuSection.children].forEach((wrapper) => {
    // decorateSections groups consecutive default content into ONE wrapper, so two
    // category lists with no Hero between them (a category with no promo) share a
    // wrapper — read every top-level <ul>, not just the first.
    const rootLists = [...wrapper.querySelectorAll(':scope > ul')].filter((list) => !isWithinSeparator(list));
    if (rootLists.length) {
      rootLists.forEach((rootList) => {
        const category = readCategoryFromList(rootList);
        if (category) categories.push(category);
      });
      return;
    }
    const heroBlock = [...wrapper.querySelectorAll(':scope > div.hero')].find((hero) => !isWithinSeparator(hero));
    const lastCategory = categories[categories.length - 1];
    if (heroBlock && lastCategory && !lastCategory.promo) {
      lastCategory.promo = readPromo(heroBlock);
    }
  });
  return categories.filter((category) => category.href || category.regions.some((region) => region.links.length));
}

// Pathname of a language href with any trailing slash removed; '' for hash-only/unparseable hrefs.
function langPath(href: string): string {
  if (!href || href.startsWith('#')) return '';
  try {
    return new URL(href, window.location.href).pathname.replace(/\/+$/, '') || '/';
  } catch {
    return '';
  }
}

function getActiveLang(languages: NavLanguage[]): NavLanguage {
  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const fallback: NavLanguage = {
    label: 'English',
    shortLabel: 'EN',
    href: `${getFragmentBasePath()}/`,
    openInNewTab: false,
    source: document.createElement('li'),
  };
  // Longest matching path wins, so `/global/zh` beats an earlier `/global`.
  const [match] = languages
    .map((lang) => ({ lang, path: langPath(lang.href) }))
    .filter(({ path }) => path && (currentPath === path || (path !== '/' && currentPath.startsWith(`${path}/`))))
    .sort((a, b) => b.path.length - a.path.length);
  return match?.lang ?? languages[0] ?? fallback;
}

function closeLangDropdown(trigger: HTMLElement, dropdown: HTMLElement): void {
  trigger.setAttribute('aria-expanded', 'false');
  dropdown.classList.remove('is-open');
}

let langZoneCount = 0;

function buildLangZone(languages: NavLanguage[], activeLabel: string): HTMLDivElement {
  langZoneCount += 1;
  const dropdownId = `header-lang-dropdown-${langZoneCount}`;

  const trigger = document.createElement('button');
  trigger.className = 'header-lang-trigger';
  trigger.type = 'button';
  trigger.setAttribute('aria-label', `${LANGUAGE_LABEL}: ${activeLabel}`);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', dropdownId);
  trigger.dataset.testid = 'header-lang-trigger';

  const label = document.createElement('span');
  label.className = 'header-lang-label';
  label.textContent = activeLabel;
  trigger.append(label);

  const icon = document.createElement('span');
  icon.className = 'header-lang-icon';
  icon.setAttribute('aria-hidden', 'true');
  trigger.append(icon);

  const dropdown = document.createElement('ul');
  dropdown.className = 'header-lang-dropdown';
  dropdown.id = dropdownId;

  languages.forEach((lang) => {
    const item = document.createElement('li');
    moveInstrumentation(lang.source, item);

    const anchor = document.createElement('a');
    anchor.href = lang.href;
    anchor.textContent = lang.label;
    anchor.dataset.testid = 'header-lang-option';
    if (lang.shortLabel === activeLabel) anchor.setAttribute('aria-current', 'true');
    const langCode = langFromHref(lang.href);
    if (langCode) {
      anchor.lang = langCode;
      anchor.setAttribute('hreflang', langCode);
    }
    if (lang.openInNewTab) applyNewTab(anchor);
    anchor.addEventListener('click', () => closeLangDropdown(trigger, dropdown));
    item.append(anchor);

    dropdown.append(item);
  });

  const zone = document.createElement('div');
  zone.className = 'header-lang';
  zone.append(trigger, dropdown);

  const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';
  const options = () => [...dropdown.querySelectorAll<HTMLAnchorElement>('a')];
  const openDropdown = () => {
    dropdown.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
  };

  trigger.addEventListener('click', () => {
    if (isOpen()) closeLangDropdown(trigger, dropdown);
    else openDropdown();
  });

  zone.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) {
      closeLangDropdown(trigger, dropdown);
      trigger.focus();
      event.stopPropagation();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!isOpen()) openDropdown();
    const items = options();
    const current = items.indexOf(document.activeElement as HTMLAnchorElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = current === -1 ? (step === 1 ? 0 : items.length - 1) : (current + step + items.length) % items.length;
    items[next]?.focus();
  });

  zone.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !zone.contains(event.relatedTarget as Node)) closeLangDropdown(trigger, dropdown);
  });

  document.addEventListener('click', (event) => {
    if (!zone.contains(event.target as Node)) closeLangDropdown(trigger, dropdown);
  });

  return zone;
}

function buildLogo(
  pictureSrc: string,
  pictureAlt: string,
  darkSrc: string,
  darkAlt: string,
  scrollSrc: string,
  href: string,
  label: string,
): HTMLAnchorElement {
  const logo = document.createElement('a');
  logo.className = 'header-logo';
  logo.href = href;
  logo.setAttribute('aria-label', label || 'Capella Hotels - Home');

  if (pictureSrc) {
    const img = document.createElement('img');
    img.className = 'header-logo-img-default';
    img.src = pictureSrc;
    img.alt = pictureAlt || 'Capella';
    logo.append(img);

    // Optional second Image authored in /nav is the dark/active variant shown while
    // the menu is open; without one, the default logo is reused in both states.
    if (darkSrc && darkSrc !== pictureSrc) {
      const darkImg = document.createElement('img');
      darkImg.className = 'header-logo-img-active';
      darkImg.src = darkSrc;
      darkImg.alt = darkAlt || pictureAlt || 'Capella';
      darkImg.setAttribute('aria-hidden', 'true');
      logo.append(darkImg);
    }

    // Icon-only logo shown once the page is scrolled (sticky compact header).
    if (scrollSrc) {
      const scrollImg = document.createElement('img');
      scrollImg.className = 'header-logo-img-scroll';
      scrollImg.src = scrollSrc;
      scrollImg.alt = '';
      scrollImg.setAttribute('aria-hidden', 'true');
      logo.append(scrollImg);
    }
    return logo;
  }

  const mark = document.createElement('span');
  mark.className = 'header-logo-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = '*';

  const word = document.createElement('span');
  word.className = 'header-logo-word';
  word.textContent = 'CAPELLA';

  logo.append(mark, word);
  return logo;
}

function buildCtaZone(label: string, href: string, openInNewTab: boolean): HTMLAnchorElement | null {
  if (!label || !href) return null;
  const cta = document.createElement('a');
  cta.className = 'header-cta';
  cta.dataset.testid = 'header-cta';
  cta.href = href;
  cta.textContent = label;
  if (openInNewTab) applyNewTab(cta);
  return cta;
}

function buildMenuToggle(closeLabel: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'header-menu-toggle';
  button.type = 'button';
  button.setAttribute('aria-label', 'Open navigation menu');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', PANEL_ID);

  const icon = document.createElement('span');
  icon.className = 'header-menu-icon';
  icon.setAttribute('aria-hidden', 'true');

  const label = document.createElement('span');
  label.className = 'header-menu-toggle-label';
  label.textContent = closeLabel;
  label.setAttribute('aria-hidden', 'true');

  button.append(icon, label);
  return button;
}

// Renders a link's label, plus an optional secondary note line (e.g. an opening year)
// below it, matching Figma's two-line city/year layout.
function appendLinkContent(el: HTMLElement, link: NavLink): void {
  const label = document.createElement('span');
  label.className = 'nav-link-label';
  label.textContent = link.label;
  el.append(label);
  if (link.note) {
    const note = document.createElement('span');
    note.className = 'nav-link-note';
    note.textContent = link.note;
    el.append(note);
  }
}

function buildLinkGrid(links: NavLink[], labelId?: string): HTMLUListElement {
  const grid = document.createElement('ul');
  grid.className = 'header-menu-link-grid';
  if (labelId) grid.setAttribute('aria-labelledby', labelId);
  links.forEach((link) => {
    const li = document.createElement('li');
    if (link.href) {
      const anchor = document.createElement('a');
      anchor.href = link.href;
      appendLinkContent(anchor, link);
      if (link.openInNewTab) applyNewTab(anchor);
      moveInstrumentation(link.source, anchor);
      li.append(anchor);
    } else {
      const span = document.createElement('span');
      span.className = 'nav-link is-disabled';
      appendLinkContent(span, link);
      moveInstrumentation(link.source, span);
      li.append(span);
    }
    grid.append(li);
  });
  return grid;
}

// A region marked merge-columns joins the immediately following region only when
// the pair fits in MERGE_ROW_COLUMNS slots. Otherwise both regions render normally.
const MERGE_ROW_COLUMNS = 4;

function groupRegions(regions: NavRegion[]): NavRegion[][] {
  const groups: NavRegion[][] = [];
  let i = 0;
  while (i < regions.length) {
    const region = regions[i];
    if (!region) break;
    const next = regions[i + 1];
    if (region.mergeColumns && next && flattenMergeSlots([region, next]).length <= MERGE_ROW_COLUMNS) {
      groups.push([region, next]);
      i += 2;
    } else {
      if (region.mergeColumns) {
        console.warn('[header] merge-columns on last region in category; nothing to merge with.');
      }
      groups.push([region]);
      i += 1;
    }
  }
  return groups;
}

interface MergeSlot {
  label: string;
  link: NavLink | null;
}

// Flattens a merged region pair into slots — one label+first-link slot per region, then
// one link-only slot per remaining link — ready to be chunked into fixed-width grid rows.
function flattenMergeSlots(regions: NavRegion[]): MergeSlot[] {
  const slots: MergeSlot[] = [];
  regions.forEach((region) => {
    if (!region.links.length) {
      slots.push({ label: region.label, link: null });
      return;
    }
    region.links.forEach((link, index) => {
      slots.push({ label: index === 0 ? region.label : '', link });
    });
  });
  return slots;
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function buildMergedCell(slot: MergeSlot): HTMLDivElement {
  const cell = document.createElement('div');
  cell.className = 'header-menu-merged-cell';
  // Always render the heading, even empty — reserves the same vertical space in every
  // cell so link-only slots (no label) still align to the labeled cells' link row. A
  // completely empty <p> collapses to 0 height (no line box), so use a non-breaking
  // space instead of an empty string.
  const heading = document.createElement('p');
  heading.className = 'header-menu-region-label';
  heading.textContent = slot.label || '\u00A0';
  if (!slot.label) heading.setAttribute('aria-hidden', 'true');
  cell.append(heading);
  if (slot.link) {
    if (slot.link.href) {
      const anchor = document.createElement('a');
      anchor.href = slot.link.href;
      appendLinkContent(anchor, slot.link);
      if (slot.link.openInNewTab) applyNewTab(anchor);
      moveInstrumentation(slot.link.source, anchor);
      cell.append(anchor);
    } else {
      const span = document.createElement('span');
      span.className = 'nav-link is-disabled';
      appendLinkContent(span, slot.link);
      moveInstrumentation(slot.link.source, span);
      cell.append(span);
    }
  }
  return cell;
}

function buildMergedRows(regions: NavRegion[]): HTMLDivElement[] {
  return chunk(flattenMergeSlots(regions), MERGE_ROW_COLUMNS).map((rowSlots) => {
    const row = document.createElement('div');
    row.className = 'header-menu-merged-row header-menu-block';
    rowSlots.forEach((slot) => row.append(buildMergedCell(slot)));
    return row;
  });
}

let regionLabelCount = 0;

function buildCategoryContent(category: NavCategory): HTMLDivElement {
  const content = document.createElement('div');
  content.className = `header-menu-category-content nav-${category.variant}`;
  content.inert = true;

  const inner = document.createElement('div');
  inner.className = 'header-menu-category-content-inner';

  groupRegions(category.regions).forEach((group) => {
    const [region] = group;
    if (group.length === 1 && region) {
      const regionEl = document.createElement('div');
      regionEl.className = 'header-menu-region header-menu-block';
      let labelId: string | undefined;
      if (region.label) {
        regionLabelCount += 1;
        labelId = `header-menu-region-label-${regionLabelCount}`;
        const heading = document.createElement('p');
        heading.className = 'header-menu-region-label';
        heading.id = labelId;
        heading.textContent = region.label;
        regionEl.append(heading);
      }
      regionEl.append(buildLinkGrid(region.links, labelId));
      inner.append(regionEl);
      return;
    }
    buildMergedRows(group).forEach((row) => inner.append(row));
  });

  content.append(inner);
  return content;
}

// Matches the .header-menu-promo-image/-cta opacity transition duration in header.css.
const PROMO_SWAP_MS = 150;

function setActiveCategory(
  categories: { category: NavCategory; li: HTMLLIElement; content: HTMLDivElement; trigger: HTMLElement }[],
  promo: { imageContainer: HTMLDivElement; cta: HTMLAnchorElement; root: HTMLDivElement },
  index: number,
): void {
  categories.forEach(({ li, content, trigger }, i) => {
    const isActive = i === index;
    li.dataset.active = String(isActive);
    content.dataset.expanded = String(isActive);
    content.inert = !isActive;
    if (trigger.tagName === 'BUTTON') trigger.setAttribute('aria-expanded', String(isActive));
  });

  const active = categories[index]?.category.promo;
  if (!active) {
    promo.root.classList.remove('is-visible');
    return;
  }

  const applyPromo = () => {
    promo.imageContainer.replaceChildren();
    if (active.picture) {
      const picture = active.picture.cloneNode(true) as Element;
      const img = picture.querySelector('img');
      if (img) {
        if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
        // restore the src that readPromo deferred to data-src, now that this category is actually shown
        const dataSrc = img.dataset.src;
        if (dataSrc) {
          img.src = dataSrc;
          delete img.dataset.src;
        }
      }
      promo.imageContainer.append(picture);
    }
    promo.cta.href = active.ctaHref;
    promo.cta.textContent = active.ctaLabel;
    promo.cta.hidden = !(active.ctaHref && active.ctaLabel);
    promo.root.classList.remove('is-swapping');
  };

  const wasVisible = promo.root.classList.contains('is-visible');
  promo.root.classList.add('is-visible');
  if (wasVisible) {
    // Cross-fade: fade the current image/CTA out, swap content, then fade back in.
    promo.root.classList.add('is-swapping');
    window.setTimeout(applyPromo, PROMO_SWAP_MS);
  } else {
    applyPromo();
  }
}

function buildMenuPromo(): { root: HTMLDivElement; imageContainer: HTMLDivElement; cta: HTMLAnchorElement } {
  const root = document.createElement('div');
  root.className = 'header-menu-promo';

  const imageContainer = document.createElement('div');
  imageContainer.className = 'header-menu-promo-image';

  const cta = document.createElement('a');
  cta.className = 'header-menu-promo-cta';

  root.append(imageContainer, cta);
  return { root, imageContainer, cta };
}

function buildMenuCategories(
  categories: NavCategory[],
  promo: { root: HTMLDivElement; imageContainer: HTMLDivElement; cta: HTMLAnchorElement },
): { list: HTMLUListElement; activateInitial: () => void } {
  const list = document.createElement('ul');
  list.className = 'header-menu-categories';

  const entries: { category: NavCategory; li: HTMLLIElement; content: HTMLDivElement; trigger: HTMLElement }[] = [];

  categories.forEach((category, index) => {
    const li = document.createElement('li');
    li.className = 'header-menu-category';
    moveInstrumentation(category.source, li);

    let trigger: HTMLElement;
    let content: HTMLDivElement;

    if (category.regions.length) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'header-menu-category-trigger';
      button.textContent = category.label;
      trigger = button;
      content = buildCategoryContent(category);
      content.id = `header-menu-category-content-${index}`;
      button.setAttribute('aria-controls', content.id);
      button.setAttribute('aria-expanded', 'false');
      li.append(trigger, content);
    } else {
      const anchor = document.createElement('a');
      anchor.className = 'header-menu-category-trigger';
      anchor.href = category.href || '#';
      anchor.textContent = category.label;
      if (category.openInNewTab) applyNewTab(anchor);
      trigger = anchor;
      content = document.createElement('div');
      content.hidden = true;
      li.append(trigger);
    }

    entries.push({ category, li, content, trigger });
    list.append(li);
  });

  const firstExpandable = entries.findIndex((entry) => entry.category.regions.length);
  const desktop = window.matchMedia('(min-width: 1200px)');
  let lastActive = firstExpandable;

  entries.forEach(({ trigger }, index) => {
    if (trigger.tagName !== 'BUTTON') return;
    trigger.addEventListener('click', () => {
      const isActive = entries[index]?.li.dataset.active === 'true';
      // The desktop rail always shows one category; only the mobile/tablet accordion can collapse it.
      if (isActive && desktop.matches) return;
      if (!isActive) lastActive = index;
      setActiveCategory(entries, promo, isActive ? -1 : index);
    });
  });

  // A group collapsed on mobile/tablet would leave the desktop rail's content pane empty after a resize.
  desktop.addEventListener('change', () => {
    const wasActivated = entries.some(({ li }) => li.dataset.active !== undefined);
    const hasActive = entries.some(({ li }) => li.dataset.active === 'true');
    if (desktop.matches && wasActivated && !hasActive && lastActive !== -1) {
      setActiveCategory(entries, promo, lastActive);
    }
  });

  // Deferred until the menu is first opened, so the promo <picture> isn't inserted (and its
  // image requested) on every page load while the panel is still closed.
  const activateInitial = () => {
    if (firstExpandable !== -1) setActiveCategory(entries, promo, firstExpandable);
  };

  return { list, activateInitial };
}

function buildMenuPanel(
  categories: NavCategory[],
  languages: NavLanguage[],
  activeLangLabel: string,
): { panel: HTMLElement; activateInitial: () => void } {
  const panel = document.createElement('nav');
  panel.className = 'header-menu-panel';
  panel.id = PANEL_ID;
  panel.setAttribute('aria-label', MAIN_NAV_LABEL);
  panel.inert = true;
  panel.tabIndex = -1;

  const body = document.createElement('div');
  body.className = 'header-menu-body';

  const promo = buildMenuPromo();
  const { list: categoryList, activateInitial } = buildMenuCategories(categories, promo);
  body.append(categoryList, promo.root);

  const bottomLang = document.createElement('div');
  bottomLang.className = 'header-menu-bottom-lang';
  bottomLang.append(buildLangZone(languages, activeLangLabel));
  body.append(bottomLang);

  panel.append(body);
  return { panel, activateInitial };
}

export default async function decorate(block: HTMLElement): Promise<void> {
  // Universal Editor on a header v2 /nav page: header-v2 renders from the page being edited.
  const navAuthoringMain = isUniversalEditor() ? document.querySelector<HTMLElement>('main:has(.nav-top)') : null;
  if (navAuthoringMain) {
    const { default: decorateHeaderV2 } = await import('@/blocks/header-v2/header-v2.js');
    await decorateHeaderV2(block, navAuthoringMain, true);
    return;
  }

  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location.href).pathname : null;
  const hide = () => {
    const headerElement = (block.closest('header') ?? block.closest('.header-wrapper') ?? block) as HTMLElement;
    headerElement.style.display = 'none';
  };

  // A root-level sibling is just `/nav`; it must not outrank the site/language nav (e.g. a redirected `/en`).
  const siblingNavPath = getSiblingNavPath();
  const candidatePaths = [
    ...new Set([
      ...(navPath ? [navPath] : []),
      ...(siblingNavPath === '/nav' ? [] : [siblingNavPath]),
      `${getFragmentBasePath()}/nav`,
      '/nav',
    ]),
  ];

  // A nav that loads but can't be rendered falls through to the next candidate instead of hiding the header.
  let fragment: HTMLElement | null = null;
  let nav: { chromeSection: Element; languages: NavLanguage[]; categories: NavCategory[] } | null = null;
  for (const path of candidatePaths) {
    const loaded = await loadFragment(path);
    if (loaded?.querySelector('.nav-top')) {
      fragment = loaded;
      break;
    }
    const [chromeSection, menuSection] = loaded?.querySelectorAll(':scope > div.section') ?? [];
    const languages = chromeSection ? readLanguages(chromeSection) : [];
    const categories = menuSection ? readCategories(menuSection) : [];
    if (chromeSection && languages.length && categories.length) {
      nav = { chromeSection, languages, categories };
      break;
    }
    if (loaded) console.warn(`[header] Nav structure invalid at ${path}. Trying the next fallback nav.`);
  }

  if (fragment) {
    const { default: decorateHeaderV2 } = await import('@/blocks/header-v2/header-v2.js');
    if (!(await decorateHeaderV2(block, fragment, false))) hide();
    return;
  }
  if (!nav) {
    hide();
    return;
  }

  const { chromeSection, languages, categories } = nav;

  // Image order in /nav: default logo, menu-open logo, scroll icon.
  const [logoImg, logoImgDark, scrollIcon] = chromeSection.querySelectorAll('picture img');
  let scrollLogoSrc = scrollIcon?.getAttribute('src') ?? '';
  if (logoImg && !scrollLogoSrc) {
    console.warn('[header] Icon-only logo missing. Add a third logo image to the nav.');
    scrollLogoSrc = logoImgDark?.getAttribute('src') ?? '';
  }
  const chromeLinks = [...chromeSection.querySelectorAll<HTMLAnchorElement>('.default-content-wrapper > p > a')];
  const logoLinkAnchor = chromeLinks[0];
  const { label: logoLinkLabel, marker: logoLinkMarker } = splitMarker(logoLinkAnchor?.textContent ?? '');
  const ctaAnchor = chromeLinks
    .slice(1)
    .filter((anchor) => splitMarker(anchor.textContent ?? '').label.toLowerCase() !== 'close')
    .at(-1);
  const { label: ctaLabel, marker: ctaMarker } = splitMarker(ctaAnchor?.textContent ?? '');
  const closeMenuLabel = 'CLOSE';
  const activeLang = getActiveLang(languages);

  const logo = buildLogo(
    logoImg?.getAttribute('src') ?? '',
    logoImg?.getAttribute('alt') ?? '',
    logoImgDark?.getAttribute('src') ?? '',
    logoImgDark?.getAttribute('alt') ?? '',
    scrollLogoSrc,
    logoLinkAnchor?.getAttribute('href') || activeLang.href,
    logoLinkLabel,
  );
  if (logoLinkAnchor) moveInstrumentation(logoLinkAnchor, logo);
  if (logoLinkMarker === 'open-in-new-tab') applyNewTab(logo);
  const menuToggle = buildMenuToggle(closeMenuLabel);
  const langZone = buildLangZone(languages, activeLang.shortLabel);
  const cta = buildCtaZone(ctaLabel, ctaAnchor?.getAttribute('href') ?? '', ctaMarker === 'open-in-new-tab');
  const { panel, activateInitial } = buildMenuPanel(categories, languages, activeLang.shortLabel);

  let previousOverflow = '';
  const setPageInert = (inert: boolean) => {
    document.querySelectorAll<HTMLElement>('body > main, body > footer').forEach((element) => {
      element.inert = inert;
    });
  };

  const closeMenu = () => {
    if (!panel.classList.contains('is-open')) return;
    const hadFocusInPanel = panel.contains(document.activeElement);
    panel.classList.remove('is-open');
    panel.inert = true;
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open navigation menu');
    setPageInert(false);
    document.body.style.overflow = previousOverflow;
    if (hadFocusInPanel) menuToggle.focus();
  };

  let menuActivated = false;
  const openMenu = () => {
    if (!menuActivated) {
      menuActivated = true;
      activateInitial();
    }
    panel.classList.add('is-open');
    panel.inert = false;
    menuToggle.setAttribute('aria-expanded', 'true');
    menuToggle.setAttribute('aria-label', 'Close navigation menu');
    setPageInert(true);
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.focus();
  };

  menuToggle.addEventListener('click', () => {
    if (panel.classList.contains('is-open')) closeMenu();
    else openMenu();
  });
  // Ignores a panel the Universal Editor has already replaced, so re-decoration doesn't leave live handlers.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && panel.isConnected) closeMenu();
  });

  const tools = document.createElement('div');
  tools.className = 'header-tools';
  tools.append(langZone);
  if (cta) tools.append(cta);

  const inner = document.createElement('div');
  inner.className = 'header-inner';
  inner.append(menuToggle, logo, tools);

  block.replaceChildren(inner, panel);

  const headerElement = block.closest('header');
  if (headerElement) {
    watchHeaderScroll(headerElement);
    watchHeaderTheme(headerElement);
  }
}
