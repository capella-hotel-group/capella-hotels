import { moveInstrumentation } from '@/app/scripts.js';
import { createExperienceModal } from '@/components/experience-modal.js';
import { setTagTitle } from '@/utils/tag-title.js';
import type { ExperienceCard } from '@/types/experience.js';
import { applyBlockIdentity } from '@/utils/block-identity.js';
import { normalizeChoice, resolveCardHref } from '@/utils/experience-url.js';
import { getPublishBaseUrl, isUniversalEditor, resolveDAMUrl } from '@/utils/env.js';

export type FilterGridCard = ExperienceCard;
export { normalizeChoice, resolveCardHref };

const PERSISTED_QUERY = '/graphql/execute.json/capella-hotels/Filter-grid-card';
const PAGE_SIZE = 6;

/* Card timeline (ms): the shown cards shrink out, then the next set grows in, each staggered
   by card. A new choice interrupts whatever is playing, so the grid always answers the click
   at once. Durations mirror --filters-grid-card-out/-in in the CSS. */
interface Motion {
  out: number;
  outStep: number;
  in: number;
  inStep: number;
  reduced: boolean;
}
const FULL_MOTION: Motion = { out: 400, outStep: 30, in: 850, inStep: 55, reduced: false };
const REDUCED_MOTION: Motion = { out: 300, outStep: 0, in: 400, inStep: 0, reduced: true };
// Filters further down a long list leave and arrive together, so the swap time stays bounded.
const SWAP_STAGGER_LIMIT = 6;
const REVEAL_VIEWPORT_GAP = 40;

// Without matchMedia (non-browser environments) every change is applied at once.
const getMotion = (): Motion | null => {
  if (typeof window.matchMedia !== 'function') return null;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? REDUCED_MOTION : FULL_MOTION;
};

interface ViewState {
  mode: string;
  tag: string;
}
const CATEGORY_COLORS = new Set(['dark-brown', 'light-brown', 'green', 'pink', 'blue', 'white']);
const ITEM_MODEL = 'filters-grid-tab';

const ALLOWED_RICH_TEXT_TAGS = new Set(['p', 'br', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'blockquote']);

type Reference = NonNullable<ExperienceCard['cardBackgroundPhoto']>;

interface AuthoredFilter {
  label: string;
  tag: string;
  backgroundColor?: string;
  isDefault?: boolean;
}

interface ModeSetting {
  key: string;
  label: string;
  rootTag: string;
  isDefault?: boolean;
  filters?: AuthoredFilter[];
  source?: HTMLElement;
  labelElement?: Element;
}

interface CategorySetting {
  tag: string;
  backgroundColor: string;
  isDefault?: boolean;
}

interface AuthoredMode extends ModeSetting {
  filters: AuthoredFilter[];
}

interface BlockConfig {
  eyebrow: string;
  titleHtml: string;
  backgroundTheme: string;
  cfRootPath: string;
  revealMoreLabel: string;
  defaultMode: string;
  modeSettings: ModeSetting[];
  categorySettings: CategorySetting[];
  showModeLabels: boolean;
  showModalEyebrow: boolean;
  showModalCategoryTag: boolean;
  useAuthoredFilters: boolean;
  itemLayout?: boolean;
  headingElements?: Element[];
  revealElement?: Element;
}

const editorCardCache = new WeakMap<HTMLElement, { path: string; cards: FilterGridCard[] }>();

const textOf = (element?: Element | null): string => element?.textContent?.trim() || '';

function normalizeColor(value: string): string {
  return normalizeChoice(value).replace(/\s+/g, '-');
}

function referenceUrl(reference?: Reference | null): string {
  const value = reference?._publishUrl || reference?._path || '';
  return value ? resolveDAMUrl(value) : '';
}

export function cardMatchesFilter(
  card: Pick<FilterGridCard, 'cardLocationTag' | 'associatedFilterTags'>,
  _mode: string,
  tag: string,
): boolean {
  if (!tag) return true;
  const values = [...(card.cardLocationTag || []), ...(card.associatedFilterTags || [])];
  return values.some((value) => normalizeTagId(value) === normalizeTagId(tag));
}

export function tagIsWithinRoot(tag: string, rootTag: string): boolean {
  const normalizedRoot = normalizeTagId(rootTag).replace(/\/+$/, '');
  return Boolean(normalizedRoot && normalizeTagId(tag).startsWith(`${normalizedRoot}/`));
}

function normalizeTagId(value: string): string {
  const tag = value.trim();
  const repositoryPrefix = '/content/cq:tags/';
  if (!tag.startsWith(repositoryPrefix)) return tag;
  const [namespace, ...path] = tag.slice(repositoryPrefix.length).split('/');
  return namespace && path.length ? `${namespace}:${path.join('/')}` : tag;
}

function labelFromTag(tag?: string | null): string {
  const slug = (tag || '').split('/').pop()?.split(':').pop() || '';
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

function rowValue(row: Element | undefined, name: string): string {
  if (!row) return '';
  return textOf(row.querySelector(`[data-aue-prop="${name}"]`) || row.firstElementChild || row);
}

function rowHtml(row: Element | undefined, name: string): string {
  if (!row) return '';
  const field = row.querySelector(`[data-aue-prop="${name}"]`) || row.firstElementChild || row;
  return field.innerHTML;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] || character;
  });
}

export function resolvePickerPath(value: string, baseUrl: string): string {
  const normalizedValue = value.trim();
  if (!normalizedValue) return '';
  try {
    return new URL(normalizedValue, baseUrl).pathname.replace(/\.html$/i, '');
  } catch {
    return normalizedValue.replace(/\.html$/i, '');
  }
}

function rowHref(row: Element | undefined, name: string): string {
  if (!row) return '';
  const field = row.querySelector(`[data-aue-prop="${name}"]`) || row.firstElementChild || row;
  const anchor = field.matches('a[href]') ? field : field.querySelector('a[href]');
  const value = anchor?.getAttribute('href') || textOf(field);
  return resolvePickerPath(value, window.location.origin);
}

function multiFieldEntries(field: Element): Element[] {
  if (field.querySelector(':scope > hr')) {
    const groups: Element[] = [];
    let group = document.createElement('div');
    [...field.childNodes].forEach((node) => {
      if (node instanceof HTMLElement && node.tagName === 'HR') {
        if (textOf(group)) groups.push(group);
        group = document.createElement('div');
      } else {
        group.append(node.cloneNode(true));
      }
    });
    if (textOf(group)) groups.push(group);
    return groups;
  }

  return [...field.querySelectorAll('li')].filter((entry) => {
    let ancestor = entry.parentElement;
    while (ancestor && ancestor !== field) {
      if (ancestor.tagName === 'LI') return false;
      ancestor = ancestor.parentElement;
    }
    return true;
  });
}

function isTagValue(value: string): boolean {
  return /^(\/content\/cq:tags\/|[^\s/:]+:)/.test(value);
}

function parseCategoryEntry(entry: Element): AuthoredFilter | undefined {
  const tagLink = entry.querySelector<HTMLAnchorElement>('a[href*="/content/cq:tags/"]');
  const values = [...entry.querySelectorAll('*')]
    .filter((element) => element.children.length === 0)
    .map(textOf)
    .filter(Boolean);
  const tags = new Set([
    ...[...entry.querySelectorAll<HTMLAnchorElement>('a[href*="/content/cq:tags/"]')].map((link) =>
      normalizeTagId(link.getAttribute('href') || ''),
    ),
    ...values.filter(isTagValue).map(normalizeTagId),
  ]);
  if (tags.size > 1) throw new Error('Select only one tag per Category Settings entry.');
  const tag =
    tagLink?.getAttribute('href') ||
    textOf(entry.querySelector('[data-aue-prop="categoryTag"]')) ||
    values.find(isTagValue) ||
    '';
  if (!tag) return undefined;

  const checkbox = entry.querySelector<HTMLInputElement>('input[type="checkbox"]');
  const defaultValue =
    textOf(entry.querySelector('[data-aue-prop="isDefaultCategory"]')) ||
    values.find((value) => ['true', 'false'].includes(normalizeChoice(value)));
  const authoredColor =
    textOf(entry.querySelector('[data-aue-prop="backgroundColor"]')) ||
    values.find((value) => CATEGORY_COLORS.has(normalizeColor(value))) ||
    'white';
  const linkLabel = tagLink?.textContent?.trim() || '';
  return {
    tag: normalizeTagId(tag),
    label: linkLabel && !isTagValue(linkLabel) ? linkLabel : labelFromTag(tag),
    backgroundColor: CATEGORY_COLORS.has(normalizeColor(authoredColor)) ? normalizeColor(authoredColor) : 'white',
    isDefault: checkbox
      ? checkbox.checked
      : defaultValue === undefined
        ? false
        : normalizeChoice(defaultValue) === 'true',
  };
}

function parseModeCategorySettings(entry: Element, rootTag: string): AuthoredFilter[] {
  const categoryField = entry.querySelector('[data-aue-prop="categorySettings"]');
  if (categoryField) {
    return multiFieldEntries(categoryField)
      .map(parseCategoryEntry)
      .filter((category): category is AuthoredFilter => Boolean(category));
  }

  const candidates = [...entry.querySelectorAll('li')].filter((item) => {
    const tag =
      item.querySelector<HTMLAnchorElement>('a[href*="/content/cq:tags/"]')?.getAttribute('href') ||
      textOf(item.querySelector('[data-aue-prop="categoryTag"]')) ||
      [...item.querySelectorAll('*')]
        .filter((element) => element.children.length === 0)
        .map(textOf)
        .find(isTagValue) ||
      '';
    if (!tag || normalizeTagId(tag) === normalizeTagId(rootTag)) return false;
    return ![...item.querySelectorAll('li')].some((child) => {
      const childTag =
        child.querySelector<HTMLAnchorElement>('a[href*="/content/cq:tags/"]')?.getAttribute('href') ||
        [...child.querySelectorAll('*')]
          .filter((element) => element.children.length === 0)
          .map(textOf)
          .find(isTagValue) ||
        '';
      return childTag && normalizeTagId(childTag) !== normalizeTagId(rootTag);
    });
  });
  return candidates.map(parseCategoryEntry).filter((category): category is AuthoredFilter => Boolean(category));
}

function parseModeSettings(row: Element | undefined): ModeSetting[] {
  if (!row) return [];
  const field = row.querySelector('[data-aue-prop="filterModeLabels"]') || row.firstElementChild || row;
  const entries = multiFieldEntries(field);
  return entries.map((entry, index) => {
    const walker = document.createTreeWalker(entry, NodeFilter.SHOW_TEXT);
    const values: string[] = [];
    while (walker.nextNode()) {
      const value = walker.currentNode.textContent?.trim();
      if (value) values.push(value);
    }
    const rootTag =
      entry.querySelector('a[href*="/content/cq:tags/"]')?.getAttribute('href') ||
      textOf(entry.querySelector('[data-aue-prop="rootTag"]')) ||
      values.find(isTagValue) ||
      '';
    const filters = parseModeCategorySettings(entry, rootTag);
    const checkbox = entry.querySelector<HTMLInputElement>('input[type="checkbox"]');
    const defaultValue =
      textOf(entry.querySelector('[data-aue-prop="isDefault"]')) ||
      values.find((value) => ['true', 'false'].includes(normalizeChoice(value)));
    const isDefault =
      filters.length > 0
        ? undefined
        : checkbox
          ? checkbox.checked
          : defaultValue === undefined
            ? undefined
            : normalizeChoice(defaultValue) === 'true';
    const label =
      textOf(entry.querySelector('[data-aue-prop="label"]')) ||
      values.find(
        (value) =>
          value !== rootTag &&
          !['true', 'false'].includes(normalizeChoice(value)) &&
          !isTagValue(value) &&
          !CATEGORY_COLORS.has(normalizeColor(value)),
      ) ||
      labelFromTag(rootTag) ||
      'Filter tab';
    return {
      key: `mode-${index}`,
      label,
      rootTag,
      isDefault,
      filters,
    };
  });
}

function parseCategorySettings(row: Element | undefined): CategorySetting[] {
  if (!row) return [];
  const field = row.querySelector('[data-aue-prop="categorySettings"]') || row.firstElementChild || row;
  return multiFieldEntries(field)
    .map(parseCategoryEntry)
    .filter((category): category is AuthoredFilter => Boolean(category))
    .map(({ tag, backgroundColor, isDefault }) => ({
      tag,
      backgroundColor: backgroundColor || 'white',
      isDefault,
    }));
}

function rowBoolean(row: Element | undefined, name: string, fallback: boolean): boolean {
  if (!row) return fallback;
  const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (checkbox) return checkbox.checked;
  const value = rowValue(row, name);
  return value ? normalizeChoice(value) === 'true' : fallback;
}

function parseConfig(block: HTMLElement): BlockConfig {
  const originalRows = [...block.children] as HTMLElement[];
  const rootRowIndex = originalRows.findIndex((row) => {
    const value = row.querySelector('a[href]')?.getAttribute('href') || textOf(row);
    return /^(?:https?:\/\/[^/]+)?\/content\/dam(?:\/|$)/i.test(value);
  });
  const modalFields = ['showModalEyebrow', 'showModalCategoryTag'] as const;
  const hasItemParentFields =
    rootRowIndex >= 0 &&
    (['true', 'false'].includes(normalizeChoice(textOf(originalRows[rootRowIndex + 1]))) ||
      Boolean(originalRows[rootRowIndex + 1]?.querySelector('input[type="checkbox"]'))) &&
    !originalRows[rootRowIndex + 2]?.querySelector('hr, ul, ol');
  const modalRows = modalFields.map((name, index) => {
    const instrumented = originalRows.find((row) => row.querySelector(`[data-aue-prop="${name}"]`));
    if (instrumented) return instrumented;
    const candidate = hasItemParentFields ? originalRows[rootRowIndex + 3 + index] : undefined;
    return candidate?.children.length === 1 &&
      (['true', 'false'].includes(normalizeChoice(textOf(candidate))) ||
        candidate.querySelector('input[type="checkbox"]'))
      ? candidate
      : undefined;
  });
  const modalVisibility = {
    showModalEyebrow: rowBoolean(modalRows[0], modalFields[0], true),
    showModalCategoryTag: rowBoolean(modalRows[1], modalFields[1], true),
  };
  modalRows.forEach((row) => row?.classList.add('filters-grid-config'));
  const allRows = originalRows.filter((row) => !modalRows.includes(row));
  let itemRows = allRows.filter((row) =>
    row.dataset.aueModel ? row.dataset.aueModel === ITEM_MODEL : row.children.length > 1,
  );
  let parentRows = allRows.filter((row) => !itemRows.includes(row));
  const parentRootIndex = parentRows.findIndex((row) => {
    if (row.querySelector('[data-aue-prop="cfRootPath"]')) return true;
    const value = row.querySelector('a[href]')?.getAttribute('href') || textOf(row);
    return /^(?:https?:\/\/[^/]+)?\/content\/dam(?:\/|$)/i.test(value);
  });
  const hasParentItemFields =
    parentRootIndex >= 0 &&
    !parentRows[parentRootIndex + 2]?.querySelector('hr, ul, ol, [data-aue-prop="filterModeLabels"]') &&
    (parentRows.length - parentRootIndex === 3 || Boolean(textOf(parentRows[parentRootIndex + 2]))) &&
    (['true', 'false'].includes(normalizeChoice(textOf(parentRows[parentRootIndex + 1]))) ||
      Boolean(parentRows[parentRootIndex + 1]?.querySelector('input[type="checkbox"]')));
  if (hasParentItemFields) {
    const revealRow = parentRows[parentRootIndex + 2];
    const firstItemIndex = revealRow ? allRows.indexOf(revealRow) + 1 : allRows.length;
    itemRows = allRows.slice(firstItemIndex);
    parentRows = allRows.slice(0, firstItemIndex);
  }
  const hasItemLayout = itemRows.length > 0 || hasParentItemFields;
  if (hasItemLayout) {
    const rows = applyBlockIdentity(block, parentRows, { contentRows: 5, hiddenClass: 'filters-grid-config' });
    const [eyebrow, title, root, showLabels, reveal] = rows;
    rows.forEach((row) => row.classList.add('filters-grid-config'));
    return {
      ...modalVisibility,
      eyebrow: rowValue(eyebrow, 'eyebrow'),
      titleHtml: rowHtml(title, 'title'),
      cfRootPath: rowHref(root, 'cfRootPath'),
      showModeLabels: rowBoolean(showLabels, 'showModeLabels', true),
      revealMoreLabel: rowValue(reveal, 'revealMoreLabel') || 'Show More',
      backgroundTheme: 'white',
      defaultMode: '',
      categorySettings: [],
      useAuthoredFilters: true,
      itemLayout: true,
      headingElements: [eyebrow?.firstElementChild, title?.firstElementChild].filter((element): element is Element =>
        Boolean(element),
      ),
      revealElement: reveal?.firstElementChild || undefined,
      modeSettings: itemRows.map((row, index) => {
        const cells = [...row.children];
        const categoryCell =
          row.querySelector('[data-aue-prop="categorySettings"]') ||
          cells.find((cell) => cell.querySelector('hr, ul, ol')) ||
          cells[1];
        const labelElement =
          row.querySelector('[data-aue-prop="label"]') || cells.find((cell) => cell !== categoryCell);
        const filters = categoryCell
          ? multiFieldEntries(categoryCell)
              .map(parseCategoryEntry)
              .filter((filter): filter is AuthoredFilter => Boolean(filter))
          : [];
        const label = textOf(labelElement) || `Filter Tab ${index + 1}`;
        row.dataset.aueLabel = label;
        return {
          key: `mode-${index}`,
          label,
          rootTag: '',
          filters,
          source: row,
          labelElement,
        };
      }),
    };
  }
  const legacy = allRows.length >= 10 && !block.querySelector('[data-aue-prop="filterModeLabels"]');
  const rootIndex = allRows.findIndex((row) => {
    if (row.querySelector('[data-aue-prop="cfRootPath"]')) return true;
    const href = row.querySelector('a[href]')?.getAttribute('href');
    return /^(?:https?:\/\/[^/]+)?\/content\/dam(?:\/|$)/i.test(href || textOf(row));
  });
  const themeOptions = new Set([
    'white',
    'terracotta',
    'brown',
    'sage-green',
    'soft-blush',
    'dark-navy-blue',
    'light-neutral',
    'sand',
    'dark-brown',
    'light-brown',
    'green',
    'pink',
    'blue',
  ]);
  const firstValue = rowValue(allRows[0], 'id').toLowerCase();
  const hasNewModel =
    Boolean(block.querySelector('[data-aue-prop="categorySettings"], [data-aue-prop="showModeLabels"]')) ||
    (rootIndex >= 0 && rootIndex <= 4 && allRows.length - rootIndex >= 4 && !themeOptions.has(firstValue));
  if (hasNewModel) {
    const rowsAfterRoot = rootIndex >= 0 ? allRows.length - rootIndex : 0;
    const useAuthoredFilters = rowsAfterRoot === 4;
    const contentRowCount = useAuthoredFilters ? 6 : 7;
    const contentRows = applyBlockIdentity(block, allRows, { contentRows: contentRowCount });
    const [eyebrow, title, cfRootPath] = contentRows;
    const modeRow = contentRows[useAuthoredFilters ? 4 : 3];
    const categoryRow = useAuthoredFilters ? undefined : contentRows[4];
    const showLabelsRow = contentRows[useAuthoredFilters ? 3 : 5];
    const revealRow = contentRows[useAuthoredFilters ? 5 : 6];
    return {
      ...modalVisibility,
      backgroundTheme: 'white',
      eyebrow: rowValue(eyebrow, 'eyebrow'),
      titleHtml: rowHtml(title, 'title'),
      cfRootPath: rowHref(cfRootPath, 'cfRootPath'),
      revealMoreLabel: rowValue(revealRow, 'revealMoreLabel') || 'Show More',
      defaultMode: '',
      modeSettings: parseModeSettings(modeRow),
      categorySettings: parseCategorySettings(categoryRow),
      showModeLabels: rowBoolean(showLabelsRow, 'showModeLabels', true),
      useAuthoredFilters,
    };
  }
  const hasLegacyDefault =
    legacy || (rootIndex >= 0 ? allRows.length - rootIndex === 4 : [7, 9].includes(allRows.length));
  const rowCount = legacy ? 10 : hasLegacyDefault ? 7 : 6;
  const contentRows = applyBlockIdentity(block, allRows, { contentRows: rowCount });
  const legacyTitleContinuation = contentRows.length > rowCount ? contentRows.splice(3, 1)[0] : undefined;
  const [backgroundTheme, eyebrow, title, cfRootPath] = contentRows;
  const modeRowIndex = hasLegacyDefault ? 5 : 4;
  const modeSettings = legacy
    ? [
        {
          key: 'experience',
          label: rowValue(contentRows[5], 'experienceModeLabel') || 'Experience',
          rootTag: rowValue(contentRows[6], 'experienceRootTag'),
          filters: [],
        },
        {
          key: 'destination',
          label: rowValue(contentRows[7], 'destinationModeLabel') || 'Destination',
          rootTag: rowValue(contentRows[8], 'destinationRootTag'),
          filters: [],
        },
      ]
    : parseModeSettings(contentRows[modeRowIndex]);

  return {
    ...modalVisibility,
    backgroundTheme: rowValue(backgroundTheme, 'backgroundTheme') || 'white',
    eyebrow: rowValue(eyebrow, 'eyebrow'),
    titleHtml: [
      rowHtml(title, 'title'),
      legacyTitleContinuation ? `<p>${escapeHtml(textOf(legacyTitleContinuation))}</p>` : '',
    ].join(''),
    cfRootPath: rowHref(cfRootPath, 'cfRootPath'),
    defaultMode: hasLegacyDefault ? rowValue(contentRows[4], 'defaultFilterMode') : '',
    revealMoreLabel: rowValue(contentRows[legacy ? 9 : modeRowIndex + 1], 'revealMoreLabel') || 'Show More',
    modeSettings,
    categorySettings: [],
    showModeLabels: true,
    useAuthoredFilters: false,
  };
}

async function fetchCards(path: string): Promise<FilterGridCard[]> {
  const url = `${getPublishBaseUrl()}${PERSISTED_QUERY};path=${path}`;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`GraphQL request failed with status ${response.status}`);
  const payload = await response.json();
  return payload.data?.filterGridCardDetailsList?.items || [];
}

function setNewTab(link: HTMLAnchorElement, enabled?: boolean | null): void {
  if (!enabled) return;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}

function appendText(
  parent: HTMLElement,
  tagName: 'p' | 'h2' | 'h3',
  className: string,
  value?: string | null,
): HTMLElement | null {
  if (!value) return null;
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = value;
  parent.append(element);
  return element;
}

function sanitizeRichText(html: string): DocumentFragment {
  const source = new DOMParser().parseFromString(html, 'text/html');
  const fragment = document.createDocumentFragment();

  const copyNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
    if (!(node instanceof HTMLElement)) return null;

    const tagName = node.tagName.toLowerCase();
    const target: Node = ALLOWED_RICH_TEXT_TAGS.has(tagName)
      ? document.createElement(tagName)
      : document.createDocumentFragment();

    if (target instanceof HTMLAnchorElement) {
      const href = node.getAttribute('href') || '';
      if (/^(https?:|mailto:|tel:|\/)/i.test(href)) target.href = href;
    }
    [...node.childNodes].forEach((child) => {
      const copy = copyNode(child);
      if (copy) target.appendChild(copy);
    });
    return target;
  };

  [...source.body.childNodes].forEach((node) => {
    const copy = copyNode(node);
    if (copy) fragment.append(copy);
  });
  return fragment;
}

/**
 * Promotes the title field to a real `<h2>`, turning each authored `<p>` into a `<span>` line since a
 * heading only accepts phrasing content. An authored heading is kept as is. In Universal Editor the
 * field keeps its markup and gets the heading role instead, because the editor rewrites richtext from
 * the DOM.
 */
function toTitleHeading(field: Element): Element {
  if (field.querySelector('h1, h2, h3, h4, h5, h6')) return field;
  if (isUniversalEditor()) {
    field.setAttribute('role', 'heading');
    field.setAttribute('aria-level', '2');
    return field;
  }
  const heading = document.createElement('h2');
  [...field.attributes].forEach(({ name, value }) => heading.setAttribute(name, value));
  [...field.childNodes].forEach((node) => {
    if (!(node instanceof HTMLParagraphElement)) {
      heading.append(node);
      return;
    }
    const line = document.createElement('span');
    line.className = 'filters-grid-title-line';
    line.append(...node.childNodes);
    heading.append(line);
  });
  field.replaceWith(heading);
  return heading;
}

function appendRichTitle(parent: HTMLElement, html: string): void {
  if (!html) return;
  const title = document.createElement('div');
  title.className = 'filters-grid-title';
  title.append(sanitizeRichText(html));
  parent.append(title);
  toTitleHeading(title);
}

function createImage(reference: Reference | null | undefined, alt: string): HTMLImageElement | null {
  const src = referenceUrl(reference);
  if (!src) return null;
  const image = document.createElement('img');
  image.src = src;
  image.alt = alt;
  image.loading = 'lazy';
  image.decoding = 'async';
  return image;
}

function createCard(
  card: FilterGridCard,
  openModal: (card: FilterGridCard, selectedFilterLabel: string, trigger: HTMLElement) => void,
  selectedFilterLabel: string,
): HTMLElement {
  const isPopup = normalizeChoice(card.cardClickActionBehavior) === 'popup' && card.modalDetails;
  const href = resolveCardHref(card);
  const action = isPopup ? document.createElement('button') : document.createElement('a');
  action.className = 'filters-grid-card-action';
  action.dataset.testid = isPopup ? 'filters-grid-open-modal' : 'filters-grid-card-link';
  if (action instanceof HTMLButtonElement) {
    action.type = 'button';
    action.setAttribute('aria-haspopup', 'dialog');
    let warmed = false;
    const warmImages = () => {
      if (warmed || !card.modalDetails) return;
      warmed = true;
      const details = card.modalDetails;
      const references = [details.modalFeatureImageAsset];
      if (normalizeChoice(details.modalImageAspectRatioVariant) !== 'wide' || !references[0]) {
        references.push(details.carouselImages?.[0]);
      }
      references.forEach((reference) => {
        const src = referenceUrl(reference);
        if (!src) return;
        const image = new Image();
        image.decoding = 'async';
        image.fetchPriority = 'low';
        image.src = src;
      });
    };
    action.addEventListener('pointerenter', warmImages, { once: true });
    action.addEventListener('focus', warmImages, { once: true });
    action.addEventListener('click', () => openModal(card, selectedFilterLabel, action));
  } else {
    action.href = href || '#';
    if (!href) action.setAttribute('aria-disabled', 'true');
    setNewTab(action, card.openInNewTab);
  }

  const article = document.createElement('article');
  article.className = 'filters-grid-card';
  const image = createImage(card.cardBackgroundPhoto, card.cardBackgroundPhotoAltText || '');
  if (image) article.append(image);
  const shade = document.createElement('span');
  shade.className = 'filters-grid-card-shade';
  if (card.CardBackgroundPhotoDarkImageOverlay === false) shade.classList.add('filters-grid-card-shade-disabled');
  article.append(shade);
  const copy = document.createElement('span');
  copy.className = 'filters-grid-card-copy';
  const location = appendText(copy, 'p', 'filters-grid-card-location', labelFromTag(card.cardLocationTag?.[0]));
  if (location) setTagTitle(location, card.cardLocationTag?.[0] || '');
  appendText(copy, 'h3', 'filters-grid-card-title', card.cardHeadline);
  article.append(copy);
  const icon = document.createElement('span');
  icon.className = 'filters-grid-card-icon';
  icon.setAttribute('aria-hidden', 'true');
  action.setAttribute('aria-label', card.cardHeadline || (isPopup ? 'Open details' : 'Visit page'));
  action.append(article, icon);

  const item = document.createElement('li');
  item.className = 'filters-grid-card-item';
  item.append(action);
  return item;
}

function buildModes(config: BlockConfig): AuthoredMode[] {
  return config.modeSettings.map((setting) => {
    const filters = config.useAuthoredFilters
      ? setting.filters || []
      : config.categorySettings
          .filter(({ tag }) => tagIsWithinRoot(tag, setting.rootTag))
          .map((category) => ({ ...category, label: labelFromTag(category.tag) }));
    const defaultFilter = filters.find(({ isDefault }) => isDefault);
    return {
      ...setting,
      filters: defaultFilter ? [defaultFilter, ...filters.filter((filter) => filter !== defaultFilter)] : filters,
    };
  });
}

function render(block: HTMLElement, config: BlockConfig, cards: FilterGridCard[], modes: AuthoredMode[]): void {
  const requestedMode = normalizeChoice(config.defaultMode);
  const defaultFilterMode = modes.find(({ filters }) => filters.some(({ isDefault }) => isDefault));
  const authoredDefaultCategory = defaultFilterMode?.filters.find(({ isDefault }) => isDefault)?.tag || '';
  const defaultCategory =
    authoredDefaultCategory || config.categorySettings.find(({ isDefault }) => isDefault)?.tag || '';
  const defaultCategoryMode = modes.find(
    ({ rootTag, filters }) =>
      filters.some(({ tag }) => normalizeTagId(tag) === normalizeTagId(defaultCategory)) &&
      (normalizeTagId(defaultCategory) === normalizeTagId(rootTag) || tagIsWithinRoot(defaultCategory, rootTag)),
  );
  const checkboxDefault = modes.find(({ isDefault }) => isDefault);
  const hasDefaultCheckbox = modes.some(({ isDefault }) => isDefault !== undefined);
  const defaultMode =
    defaultFilterMode ||
    defaultCategoryMode ||
    checkboxDefault ||
    (hasDefaultCheckbox
      ? modes[0]
      : modes.find(
          ({ key, label, rootTag }) =>
            requestedMode &&
            (normalizeChoice(key) === requestedMode ||
              normalizeChoice(label) === requestedMode ||
              normalizeChoice(normalizeTagId(rootTag)) === normalizeChoice(normalizeTagId(config.defaultMode))),
        ));
  let activeMode = defaultMode?.key || modes[0]?.key || '';
  const orderedModes = [
    ...modes.filter(({ key }) => key === activeMode),
    ...modes.filter(({ key }) => key !== activeMode),
  ];
  let activeTag =
    (modes.find(({ key }) => key === activeMode)?.filters || []).find(({ isDefault }) => isDefault)?.tag ||
    modes.find(({ key }) => key === activeMode)?.filters[0]?.tag ||
    '';
  let visibleCount = PAGE_SIZE;

  const shell = document.createElement('div');
  shell.className = 'filters-grid-shell';
  // Not a <header>: header.css declares an unscoped `header { position: absolute }` that would
  // pull this out of the shell's padding box and break alignment with the tabs and filters.
  const heading = document.createElement('div');
  heading.className = 'filters-grid-heading';
  if (config.headingElements) {
    config.headingElements.forEach((element, index) => {
      if (!textOf(element) && !element.hasAttribute('data-aue-prop')) return;
      heading.append(element);
      if (index === 0) element.classList.add('filters-grid-eyebrow');
      else toTitleHeading(element).classList.add('filters-grid-title');
    });
  } else {
    appendText(heading, 'p', 'filters-grid-eyebrow', config.eyebrow);
    appendRichTitle(heading, config.titleHtml);
  }
  if (heading.childElementCount) shell.append(heading);

  const layout = document.createElement('div');
  layout.className = 'filters-grid-layout';
  const controls = document.createElement('div');
  controls.className = 'filters-grid-controls';
  const tabs = document.createElement('div');
  tabs.className = 'filters-grid-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Filter tabs');
  const modeLabel = document.createElement('p');
  modeLabel.className = 'filters-grid-mode-label';
  modeLabel.textContent = modes[0]?.label || '';
  const filters = document.createElement('div');
  filters.className = config.itemLayout ? 'filters-grid-mode-items' : 'filters-grid-filters';
  const results = document.createElement('div');
  results.className = 'filters-grid-results';
  const list = document.createElement('ul');
  list.className = 'filters-grid-list';
  const reveal = document.createElement('button');
  reveal.type = 'button';
  reveal.className = 'filters-grid-reveal';
  reveal.dataset.testid = 'filters-grid-reveal-more';
  reveal.textContent = config.revealMoreLabel;
  if (config.revealElement) moveInstrumentation(config.revealElement, reveal);
  const modal = createExperienceModal({
    testIdPrefix: 'filters-grid',
    showModalEyebrow: config.showModalEyebrow,
    showModalCategoryTag: config.showModalCategoryTag,
    anchor: list,
  });
  const openModal = (card: FilterGridCard, selectedFilterLabel: string, trigger: HTMLElement) => {
    void modal
      .open(card, selectedFilterLabel, labelFromTag(card.cardLocationTag?.[0]), config.showModalCategoryTag, trigger)
      .catch((error: unknown) => console.error('Filters Grid: popup could not be opened.', error));
  };
  const filterButtons = new Map<HTMLButtonElement, { modeKey: string; tag: string }>();
  // True while the outgoing cards shrink away; the list is about to be replaced, so no more are added.
  let leaving = false;
  let leaveEndsAt = 0;
  // Pending steps of the running card change and filter swap; a newer change cancels them.
  let cardTimers: number[] = [];
  let swapTimers: number[] = [];
  const later = (timers: number[], run: () => void, delay: number) => timers.push(window.setTimeout(run, delay));
  const pending = (): ViewState => ({ mode: activeMode, tag: activeTag });

  const defaultTagFor = (modeKey: string): string => {
    const mode = modes.find(({ key }) => key === modeKey);
    const modeDefaultCategory = mode?.filters.find(({ isDefault }) => isDefault);
    const configuredDefaultCategory =
      defaultCategory &&
      mode &&
      (mode.filters.some(({ tag }) => normalizeTagId(tag) === normalizeTagId(defaultCategory)) ||
        normalizeTagId(defaultCategory) === normalizeTagId(mode.rootTag) ||
        tagIsWithinRoot(defaultCategory, mode.rootTag))
        ? mode.filters.find(({ tag }) => normalizeTagId(tag) === normalizeTagId(defaultCategory))
        : undefined;
    return modeDefaultCategory?.tag || configuredDefaultCategory?.tag || mode?.filters[0]?.tag || '';
  };

  const createFilterButton = (modeKey: string, filter: AuthoredFilter): HTMLButtonElement => {
    const { tag, label } = filter;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filters-grid-filter';
    button.dataset.testid = 'filters-grid-filter';
    button.textContent = label || labelFromTag(tag);
    setTagTitle(button, tag, (title) => {
      filter.label = title;
    });
    button.addEventListener('click', () => apply({ mode: modeKey, tag }));
    filterButtons.set(button, { modeKey, tag });
    return button;
  };

  // Long filter lists scroll inside their column and fade towards the bottom (see CSS).
  const checkOverflow = (list: Element) =>
    list.classList.toggle('is-overflowing', list.scrollHeight > list.clientHeight + 1);
  const overflowObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => entries.forEach(({ target }) => checkOverflow(target)))
      : undefined;

  if (config.itemLayout) {
    modes.forEach((mode) => {
      const row = mode.source;
      if (!row) return;
      row.classList.add('filters-grid-mode-item');
      [...row.children].forEach((cell) => cell.classList.add('filters-grid-config'));
      mode.labelElement?.classList.add('filters-grid-item-label');
      const filterList = document.createElement('div');
      filterList.className = 'filters-grid-filters';
      mode.filters.forEach((filter) => filterList.append(createFilterButton(mode.key, filter)));
      if (!mode.filters.length) {
        const placeholder = document.createElement('p');
        placeholder.className = 'filters-grid-item-placeholder';
        placeholder.textContent = `${mode.label}: add categories to configure filters.`;
        filterList.append(placeholder);
      }
      row.append(filterList);
      filters.append(row);
      overflowObserver?.observe(filterList);
    });
  }

  // Authored-filter layouts keep one list per mode; the legacy layout rebuilds the active mode's list.
  function renderLegacyFilters(): HTMLButtonElement[] {
    filterButtons.clear();
    const mode = modes.find(({ key }) => key === activeMode);
    const buttons = (mode?.filters || []).map((filter) => createFilterButton(activeMode, filter));
    filters.replaceChildren(...buttons);
    checkOverflow(filters);
    return buttons;
  }

  function updateSelection(toggleModeItems = true) {
    [...tabs.querySelectorAll<HTMLButtonElement>('[data-mode-key]')].forEach((tab) => {
      const selected = tab.dataset.modeKey === activeMode;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (toggleModeItems) {
      modes.forEach(({ key, source }) => source?.classList.toggle('is-inactive', key !== activeMode));
    }
    filterButtons.forEach(({ modeKey, tag }, button) => {
      const selected = modeKey === activeMode && normalizeTagId(tag) === normalizeTagId(activeTag);
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  const filteredCards = (): FilterGridCard[] =>
    modes.length === 0
      ? cards
      : activeTag
        ? cards.filter((card) => cardMatchesFilter(card, activeMode, activeTag))
        : [];
  const selectedFilterLabel = (): string =>
    modes.find(({ key }) => key === activeMode)?.filters.find(({ tag }) => tag === activeTag)?.label || '';
  // Neither the model nor the query carries an empty-state message; the copy follows the approved reference.
  const emptyMessage = (): string => {
    const label = selectedFilterLabel();
    if (!label) return 'Experiences are coming soon.';
    return /(^|[:/])destination\//.test(normalizeTagId(activeTag))
      ? `Experiences in ${label} are coming soon.`
      : `${label} experiences are coming soon.`;
  };

  // Images of the next set start loading while the current cards are still leaving.
  const warmImages = (subset: FilterGridCard[]) =>
    subset.forEach((card) => {
      const src = referenceUrl(card.cardBackgroundPhoto);
      if (!src) return;
      const image = new Image();
      image.decoding = 'async';
      image.src = src;
    });

  function renderCards(animate = false): HTMLElement[] {
    const filtered = filteredCards();
    const label = selectedFilterLabel();
    const items = filtered.slice(0, visibleCount).map((card) => createCard(card, openModal, label));
    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'filters-grid-empty';
      empty.textContent = emptyMessage();
      items.push(empty);
    }
    if (animate) items.forEach((item) => item.classList.add('is-pre'));
    list.replaceChildren(...items);
    reveal.hidden = filtered.length <= visibleCount;
    reveal.classList.remove('is-concealed');
    results.dataset.resultCount = String(filtered.length);
    return items;
  }

  // New items arrive with `is-pre` (scaled to nothing) and grow in one after another.
  function enter(items: HTMLElement[], motion: Motion) {
    void list.offsetWidth;
    items.forEach((item, index) => {
      const delay = motion.inStep * index;
      later(
        cardTimers,
        () => {
          item.classList.add('is-entering');
          item.classList.remove('is-pre');
        },
        delay,
      );
      later(cardTimers, () => item.classList.remove('is-entering'), delay + motion.in + 100);
    });
  }

  // Outgoing filters slide down and fade, incoming ones slide up; every item has its own speed.
  function swapFilters(previousMode: string, motion: Motion) {
    swapTimers.forEach((timer) => window.clearTimeout(timer));
    swapTimers = [];
    const buttonsOf = (modeKey: string) =>
      [...filterButtons].filter(([, { modeKey: key }]) => key === modeKey).map(([button]) => button);
    const step = (index: number) => Math.min(index, SWAP_STAGGER_LIMIT);
    // The list on screen leaves, even when an earlier switch had not finished bringing in another one.
    const shownMode = config.itemLayout
      ? modes.find(({ source }) => source && !source.classList.contains('is-inactive'))?.key || previousMode
      : undefined;
    const outs = shownMode ? buttonsOf(shownMode) : [...filterButtons.keys()];
    if (shownMode === activeMode) {
      // Switched back to the list still on screen: settle it in place.
      filterButtons.forEach((_, button) => {
        button.classList.remove('is-swap-in', 'is-swap-out', 'is-swap-pre');
        button.style.removeProperty('color');
      });
      updateSelection();
      return;
    }
    filterButtons.forEach((_, button) => {
      if (outs.includes(button)) return;
      button.classList.remove('is-swap-in', 'is-swap-out', 'is-swap-pre');
      button.style.removeProperty('color');
    });
    // Outgoing filters keep the colour they had until they are gone; the new theme only reaches the incoming list.
    outs.forEach((button, index) => {
      if (!button.style.color) button.style.color = getComputedStyle(button).color;
      button.classList.remove('is-swap-in', 'is-swap-pre');
      button.style.setProperty('--filters-grid-swap-duration', `${motion.reduced ? 200 : 260 + step(index) * 50}ms`);
      later(swapTimers, () => button.classList.add('is-swap-out'), motion.reduced ? 0 : step(index) * 20);
    });
    const outEnd = motion.reduced ? 200 : 260 + step(Math.max(0, outs.length - 1)) * 70;
    const prepare = (buttons: HTMLButtonElement[]) =>
      buttons.forEach((button) => {
        button.classList.remove('is-swap-in', 'is-swap-out');
        button.classList.add('is-swap-pre');
      });
    let ins = config.itemLayout ? buttonsOf(activeMode) : [];
    prepare(ins);
    later(
      swapTimers,
      () => {
        if (config.itemLayout) {
          outs.forEach((button) => {
            button.classList.remove('is-swap-out');
            button.style.removeProperty('color');
          });
        } else {
          ins = renderLegacyFilters();
          prepare(ins);
        }
        updateSelection();
        const incomingList = ins[0]?.parentElement;
        if (incomingList) incomingList.scrollTo?.({ top: 0, left: 0 });
        void filters.offsetWidth;
        ins.forEach((button, index) => {
          const duration = motion.reduced ? 250 : 450 + step(index) * 55;
          const delay = motion.reduced ? 0 : step(index) * 30;
          button.style.setProperty('--filters-grid-swap-duration', `${duration}ms`);
          later(
            swapTimers,
            () => {
              button.classList.add('is-swap-in');
              button.classList.remove('is-swap-pre');
            },
            delay,
          );
          later(swapTimers, () => button.classList.remove('is-swap-in'), duration + delay + 50);
        });
      },
      outEnd * 0.7,
    );
  }

  // Every choice plays at once: cards still on screen shrink out from wherever they are,
  // including ones that are half-way in, and the newest choice replaces any pending one.
  function apply(next: ViewState) {
    if (next.mode === activeMode && normalizeTagId(next.tag) === normalizeTagId(activeTag)) return;
    const previousMode = activeMode;
    const modeChanged = previousMode !== next.mode;
    activeMode = next.mode;
    activeTag = next.tag;
    visibleCount = PAGE_SIZE;

    const motion = getMotion();
    if (!motion) {
      if (modeChanged && !config.itemLayout) renderLegacyFilters();
      updateSelection();
      updateTheme();
      renderCards();
      return;
    }

    cardTimers.forEach((timer) => window.clearTimeout(timer));
    cardTimers = [];
    const now = performance.now();
    const remaining = leaving ? Math.max(0, leaveEndsAt - now) : 0;
    leaving = true;
    reveal.setAttribute('aria-disabled', 'true');
    const outgoing = [...list.children] as HTMLElement[];
    // Cards not yet grown have nothing to show; the rest leave in order from their current scale.
    const staggered = outgoing.filter(
      (item) => !item.classList.contains('is-leaving') && !item.classList.contains('is-pre'),
    );
    outgoing.forEach((item) => {
      item.classList.remove('is-entering');
      if (item.classList.contains('is-pre')) item.classList.add('is-leaving');
    });
    const outTime = Math.max(remaining, staggered.length ? motion.out + motion.outStep * (staggered.length - 1) : 0);
    leaveEndsAt = now + outTime;
    const nextCards = filteredCards();

    if (modeChanged) swapFilters(previousMode, motion);
    updateSelection(!modeChanged);
    updateTheme();
    warmImages(nextCards.slice(0, visibleCount));
    if (!reveal.hidden && nextCards.length <= visibleCount) reveal.classList.add('is-concealed');

    staggered.forEach((item, index) =>
      later(cardTimers, () => item.classList.add('is-leaving'), motion.outStep * index),
    );
    later(
      cardTimers,
      () => {
        // Layout changes happen while no card is on screen.
        leaving = false;
        reveal.removeAttribute('aria-disabled');
        const wasHidden = reveal.hidden;
        enter(renderCards(true), motion);
        if (wasHidden && !reveal.hidden) {
          reveal.classList.add('is-concealed');
          void reveal.offsetWidth;
          reveal.classList.remove('is-concealed');
        }
      },
      outTime,
    );
  }

  const selectMode = (key: string) => {
    if (pending().mode === key || !modes.some((mode) => mode.key === key)) return;
    apply({ mode: key, tag: defaultTagFor(key) });
  };

  function loadMore() {
    if (leaving) return;
    const filtered = filteredCards();
    const start = visibleCount;
    visibleCount += PAGE_SIZE;
    const label = selectedFilterLabel();
    const items = filtered.slice(start, visibleCount).map((card) => createCard(card, openModal, label));
    const motion = getMotion();
    if (motion) items.forEach((item) => item.classList.add('is-pre'));
    const hadFocus = document.activeElement === reveal;
    list.append(...items);
    reveal.hidden = filtered.length <= visibleCount;
    if (hadFocus && reveal.hidden) {
      items[0]?.querySelector<HTMLElement>('.filters-grid-card-action')?.focus({ preventScroll: true });
    }
    if (!motion || !items.length) return;
    enter(items, motion);
    // Bring the first new row into view, as the grid grows below the fold otherwise.
    const { bottom } = items[0]!.getBoundingClientRect();
    const overflow = bottom + REVEAL_VIEWPORT_GAP - window.innerHeight;
    if (overflow > 0) window.scrollBy({ top: overflow, behavior: motion.reduced ? 'auto' : 'smooth' });
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'filters-grid-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  function updateTheme() {
    const activeModeFilter = modes
      .find(({ key }) => key === activeMode)
      ?.filters.find(({ tag }) => normalizeTagId(tag) === normalizeTagId(activeTag));
    const categorySetting = config.categorySettings.find(
      ({ tag }) => normalizeTagId(tag) === normalizeTagId(activeTag),
    );
    const theme =
      activeModeFilter?.backgroundColor ||
      categorySetting?.backgroundColor ||
      (config.categorySettings.length || config.useAuthoredFilters ? 'white' : config.backgroundTheme);
    const themeNames = [
      'white',
      'terracotta',
      'brown',
      'sage-green',
      'soft-blush',
      'dark-navy-blue',
      'light-neutral',
      'sand',
      'dark-brown',
      'light-brown',
      'green',
      'pink',
      'blue',
    ];
    const name = normalizeColor(theme) || 'white';
    block.classList.remove(...themeNames.map((themeName) => `filters-grid-theme-${themeName}`));
    block.classList.add(`filters-grid-theme-${name}`);

    // One background layer per theme; the layers cross-fade because gradients cannot transition.
    const layers = [...backdrop.children] as HTMLElement[];
    let layer = layers.find((candidate) => candidate.dataset.theme === name);
    if (!layer) {
      layer = document.createElement('div');
      layer.className = `filters-grid-backdrop-layer filters-grid-theme-${name}`;
      layer.dataset.theme = name;
      backdrop.append(layer);
      void layer.offsetWidth;
    }
    [...backdrop.children].forEach((candidate) => candidate.classList.toggle('is-active', candidate === layer));
  }

  if (config.itemLayout) {
    block.addEventListener('aue:ui-select', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const mode = modes.find(({ source }) => source?.contains(target));
      if (mode) selectMode(mode.key);
    });
  }

  tabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...tabs.querySelectorAll<HTMLButtonElement>('[data-mode-key]')];
    const currentIndex = buttons.findIndex((button) => button.dataset.modeKey === pending().mode);
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    const nextButton = buttons[nextIndex];
    if (!nextButton?.dataset.modeKey) return;
    nextButton.focus();
    selectMode(nextButton.dataset.modeKey);
  });

  if (config.showModeLabels && modes.length > 1) {
    orderedModes.forEach((mode) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'filters-grid-tab';
      button.dataset.testid = 'filters-grid-mode';
      button.dataset.modeKey = mode.key;
      button.textContent = mode.label;
      button.setAttribute('role', 'tab');
      button.addEventListener('click', () => selectMode(mode.key));
      tabs.append(button);
    });
  }

  reveal.addEventListener('click', loadMore);
  activeTag = defaultTagFor(activeMode);
  if (!config.itemLayout) {
    renderLegacyFilters();
    overflowObserver?.observe(filters);
  }
  updateSelection();
  renderCards();
  results.append(list, reveal);
  if (modes.length) {
    if (config.showModeLabels) {
      if (modes.length === 1) {
        controls.append(modeLabel);
      } else controls.append(tabs);
    }
    controls.append(filters);
    layout.classList.add('has-filter-modes');
    if (config.showModeLabels) layout.classList.add('has-mode-heading');
    if (controls.childElementCount) layout.append(controls);
  }
  layout.append(results);
  shell.append(layout);

  updateTheme();
  block.classList.add('filters-grid-has-backdrop');
  block.dataset.testid ||= 'filters-grid';
  if (config.itemLayout) block.prepend(backdrop);
  if (config.itemLayout) block.append(shell);
  else block.replaceChildren(backdrop, shell);
}

export default async function decorate(block: HTMLElement): Promise<void> {
  block.setAttribute('aria-busy', 'true');
  try {
    const config = parseConfig(block);
    // UE keeps the previous block in place while decorating its replacement.
    const resource = block.dataset.aueResource;
    const previousBlock = resource
      ? [...(block.closest('main')?.querySelectorAll<HTMLElement>('.filters-grid[data-aue-resource]') || [])].find(
          (candidate) => candidate !== block && candidate.dataset.aueResource === resource,
        )
      : undefined;
    const cached = previousBlock ? editorCardCache.get(previousBlock) : undefined;
    const cards = cached?.path === config.cfRootPath ? cached.cards : await fetchCards(config.cfRootPath);
    if (resource) editorCardCache.set(block, { path: config.cfRootPath, cards });
    const modes = buildModes(config);
    render(block, config, cards, modes);
  } catch (error) {
    console.error('[filters-grid] Failed to load card content', error);
    const message = document.createElement('p');
    message.className = 'filters-grid-error';
    message.setAttribute('role', 'alert');
    message.textContent = error instanceof Error ? error.message : 'Unable to load experiences.';
    block.replaceChildren(message);
  } finally {
    block.removeAttribute('aria-busy');
  }
}
