import { loadCSS } from '@/app/aem.js';
import { resolveDAMUrl } from '@/utils/env.js';
import { setTagTitle } from '@/utils/tag-title.js';
import { normalizeChoice, resolveModalHref } from '@/utils/experience-url.js';
import type { ExperienceCard, ExperienceReference } from '@/types/experience.js';

const ALLOWED_TAGS = new Set(['p', 'br', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'blockquote']);
const STYLESHEET = '/styles/experience-modal.css';
const SLIDE_DURATION = 500;
const ANCHOR_VIEWPORT_GAP = 24;
const ANCHOR_MIN_HEIGHT = 600;
const CLOSE_DURATION = 550;
let stylesheetPromise: Promise<void> | undefined;

const canAnimate = () =>
  typeof Element.prototype.animate === 'function' &&
  !(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

interface ExperienceModalOptions {
  testIdPrefix: string;
  rootTestId?: string;
  imageTestId?: string;
  showModalEyebrow?: boolean;
  showModalCategoryTag?: boolean;
  categoryFromLocation?: boolean;
  anchor?: HTMLElement;
}

function ensureStylesheet(): Promise<void> {
  const href = `${window.hlx?.codeBasePath || ''}${STYLESHEET}`;
  stylesheetPromise ||= loadCSS(href).catch((error: unknown) => {
    stylesheetPromise = undefined;
    throw error;
  });
  return stylesheetPromise;
}

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  name: string,
  value?: string | null,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = `filters-grid-modal-${name}`;
  if (value) element.textContent = value;
  return element;
}

function referenceUrl(reference?: ExperienceReference | null): string {
  const value = reference?._publishUrl || reference?._path || '';
  return value ? resolveDAMUrl(value) : '';
}

function image(reference: ExperienceReference | null | undefined, alt: string, eager = false): HTMLImageElement | null {
  const src = referenceUrl(reference);
  if (!src) return null;
  const element = node('img', 'image');
  element.src = src;
  element.alt = alt;
  element.loading = eager ? 'eager' : 'lazy';
  element.decoding = 'async';
  element.fetchPriority = eager ? 'high' : 'auto';
  const reveal = () => element.classList.add('is-loaded');
  element.addEventListener('load', reveal, { once: true });
  if (element.complete && element.naturalWidth) reveal();
  return element;
}

function richText(html: string): DocumentFragment {
  const source = new DOMParser().parseFromString(html, 'text/html');
  const fragment = document.createDocumentFragment();
  const copy = (original: Node): Node | null => {
    if (original.nodeType === Node.TEXT_NODE) return document.createTextNode(original.textContent || '');
    if (!(original instanceof HTMLElement)) return null;
    const tag = original.tagName.toLowerCase();
    const target: Node = ALLOWED_TAGS.has(tag) ? document.createElement(tag) : document.createDocumentFragment();
    if (target instanceof HTMLAnchorElement) {
      const href = original.getAttribute('href') || '';
      if (/^(https?:|mailto:|tel:|\/)/i.test(href)) target.href = href;
    }
    original.childNodes.forEach((child) => {
      const cloned = copy(child);
      if (cloned) target.appendChild(cloned);
    });
    return target;
  };
  source.body.childNodes.forEach((child) => {
    const cloned = copy(child);
    if (cloned) fragment.append(cloned);
  });
  return fragment;
}

function slider(
  images: HTMLImageElement[],
  name: string,
  placeholder: string,
  imageTestId?: string,
  testIdPrefix?: string,
): HTMLElement {
  const root = node('div', name);
  if (placeholder) root.style.backgroundImage = placeholder;
  const viewport = node('div', `${name}-viewport`);
  let active = 0;
  const dots: HTMLButtonElement[] = [];
  images.forEach((item, index) => {
    item.hidden = index !== 0;
    if (!index) item.loading = 'eager';
    viewport.append(item);
  });
  root.append(viewport);
  const go = (index: number, direction: 1 | -1) => {
    if (index === active) return;
    const previous = images[active]!;
    const next = images[index]!;
    dots[active]?.setAttribute('aria-pressed', 'false');
    active = index;
    next.loading = 'eager';
    next.hidden = false;
    dots[active]?.setAttribute('aria-pressed', 'true');
    if (!canAnimate()) {
      previous.hidden = true;
      return;
    }
    const timing = { duration: SLIDE_DURATION, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };
    next.animate([{ transform: `translateX(${100 * direction}%)` }, { transform: 'translateX(0)' }], timing);
    previous
      .animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-100 * direction}%)` }], timing)
      .finished.then(
        () => {
          if (images[active] !== previous) previous.hidden = true;
        },
        () => {},
      );
  };
  if (images.length > 1) {
    const arrow = (direction: 1 | -1) => {
      const button = node('button', `arrow filters-grid-modal-arrow-${direction < 0 ? 'previous' : 'next'}`);
      button.type = 'button';
      button.setAttribute('aria-label', direction < 0 ? 'Previous image' : 'Next image');
      if (testIdPrefix) button.dataset.testid = `${testIdPrefix}-modal-${direction < 0 ? 'previous' : 'next'}`;
      button.addEventListener('click', () => go((active + direction + images.length) % images.length, direction));
      return button;
    };
    root.append(arrow(-1), arrow(1));
    const pagination = node('div', 'pagination');
    pagination.setAttribute('aria-label', 'Choose image');
    images.forEach((_, index) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      if (imageTestId) dot.dataset.testid = imageTestId;
      dot.setAttribute('aria-label', `Show image ${index + 1}`);
      dot.setAttribute('aria-pressed', String(index === active));
      dot.addEventListener('click', () => go(index, index > active ? 1 : -1));
      dots.push(dot);
      pagination.append(dot);
    });
    root.append(pagination);
  }
  return root;
}

export function createExperienceModal(options: ExperienceModalOptions) {
  const overlay = document.createElement('div');
  overlay.className = 'filters-grid-modal';
  if (options.rootTestId) overlay.dataset.testid = options.rootTestId;
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  const panel = node('div', 'panel');
  const closeButton = node('button', 'close');
  closeButton.type = 'button';
  closeButton.dataset.testid = `${options.testIdPrefix}-modal-close`;
  closeButton.setAttribute('aria-label', 'Close details');
  panel.append(closeButton);
  overlay.append(panel);
  const { anchor } = options;
  if (anchor) overlay.classList.add('filters-grid-modal-anchored');
  let trigger: HTMLElement | undefined;
  const headerOffset = () => {
    const header = document.querySelector<HTMLElement>('header');
    return header && getComputedStyle(header).position === 'fixed' ? header.offsetHeight : 0;
  };
  // The list box, the height of its first two card rows, and the row holding the clicked card.
  const measure = () => {
    const rect = anchor!.getBoundingClientRect();
    const items = [...anchor!.children] as HTMLElement[];
    const rows: { top: number; bottom: number }[] = [];
    items.forEach((item) => {
      const box = item.getBoundingClientRect();
      const row = rows.find(({ top }) => Math.abs(top - box.top) < 2);
      if (row) row.bottom = Math.max(row.bottom, box.bottom);
      else rows.push({ top: box.top, bottom: box.bottom });
    });
    rows.sort((a, b) => a.top - b.top);
    const item = trigger ? items.find((candidate) => candidate.contains(trigger!)) : undefined;
    const itemTop = item?.getBoundingClientRect().top;
    const clicked = rows.find(({ top }) => itemTop !== undefined && Math.abs(top - itemTop) < 2) ||
      rows[0] || { top: rect.top, bottom: rect.top };
    const twoRows = rows.length ? rows[Math.min(1, rows.length - 1)]!.bottom - rows[0]!.top : rect.height || 0;
    return { rect, clicked, twoRows, listBottom: rect.top + (rect.height || 0) };
  };
  // Vertically centred on the clicked row, without leaving the list.
  const popupTop = ({ rect, clicked, listBottom }: ReturnType<typeof measure>, height: number) => {
    const centred = (clicked.top + clicked.bottom) / 2 - height / 2;
    return Math.min(Math.max(centred, rect.top), Math.max(rect.top, listBottom - height));
  };
  // Custom properties only take effect through the desktop anchored CSS.
  const position = () => {
    if (!anchor) return;
    if (typeof window.matchMedia === 'function' && !window.matchMedia('(min-width: 1200px)').matches) return;
    let measured = measure();
    // Width first, so the content height measured below matches the final layout.
    panel.style.setProperty('--filters-grid-modal-width', `${Math.round(measured.rect.width)}px`);
    const safeTop = headerOffset() + ANCHOR_VIEWPORT_GAP;
    const safeBottom = window.innerHeight - ANCHOR_VIEWPORT_GAP;
    const minHeight = panel.classList.contains('filters-grid-modal-no-cta')
      ? measured.twoRows
      : Math.max(ANCHOR_MIN_HEIGHT, measured.twoRows);
    const height = Math.min(Math.max(minHeight, panel.scrollHeight), safeBottom - safeTop);
    let top = popupTop(measured, height);
    // Scroll only as far as needed to fit the popup between the header and the viewport bottom.
    let delta = 0;
    if (top < safeTop) delta = top - safeTop;
    else if (top + height > safeBottom) delta = Math.min(top + height - safeBottom, top - safeTop);
    if (delta) {
      window.scrollBy({ top: delta });
      measured = measure();
      top = popupTop(measured, height);
    }
    panel.style.setProperty('--filters-grid-modal-left', `${Math.round(measured.rect.left)}px`);
    panel.style.setProperty('--filters-grid-modal-top', `${Math.round(top)}px`);
    panel.style.setProperty('--filters-grid-modal-width', `${Math.round(measured.rect.width)}px`);
    panel.style.setProperty('--filters-grid-modal-anchor-height', `${Math.round(measured.twoRows)}px`);
  };
  let lastFocused: HTMLElement | null = null;
  let closeTimer: number | undefined;
  const finishClose = () => {
    closeTimer = undefined;
    overlay.hidden = true;
    panel.querySelector('.filters-grid-modal-content')?.remove();
    document.body.classList.remove('filters-grid-modal-open');
  };
  const close = () => {
    if (overlay.hidden || closeTimer !== undefined) return;
    window.removeEventListener('resize', position);
    if (anchor) {
      // Anchored popups play their exit transition before being hidden.
      overlay.classList.remove('is-open');
      anchor.classList.remove('filters-grid-modal-anchor-covered');
      closeTimer = window.setTimeout(finishClose, CLOSE_DURATION);
    } else {
      finishClose();
    }
    lastFocused?.focus({ preventScroll: true });
  };
  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  overlay.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = [...panel.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')].filter(
      (item) => !item.closest('[hidden]'),
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });

  const open = async (
    card: ExperienceCard,
    category: string,
    eyebrow = '',
    showCategory = options.showModalCategoryTag ?? Boolean(category.trim()),
    openedFrom?: HTMLElement,
  ) => {
    const details = card.modalDetails;
    if (!details) return;
    trigger = openedFrom;
    await ensureStylesheet();
    const reopening = closeTimer !== undefined;
    if (reopening) {
      window.clearTimeout(closeTimer);
      closeTimer = undefined;
    }
    panel.querySelector('.filters-grid-modal-content')?.remove();
    const content = node('div', 'content');
    const variant = normalizeChoice(details.modalImageAspectRatioVariant) === 'wide' ? 'wide' : 'square';
    panel.dataset.variant = variant;
    overlay.setAttribute('aria-label', card.cardHeadline || 'Experience details');
    const thumbnail = referenceUrl(card.cardBackgroundPhoto);
    const placeholder = thumbnail ? `url(${JSON.stringify(thumbnail)})` : '';
    const feature = image(
      details.modalFeatureImageAsset,
      details.modalFeatureImageAssetAltText || card.cardHeadline || '',
      true,
    );
    const extras = (details.carouselImages || [])
      .map((item, index) => image(item, details.carouselImagesAltText?.[index] || ''))
      .filter((item): item is HTMLImageElement => Boolean(item));
    const mediaCopy = node('div', 'media-copy');
    if (options.showModalEyebrow && eyebrow) {
      const label = node('p', 'eyebrow', eyebrow);
      setTagTitle(label, card.cardLocationTag?.[0] || '');
      mediaCopy.append(label);
    }
    if (card.cardHeadline) mediaCopy.append(node('h2', 'title', card.cardHeadline));
    const media = node('div', variant === 'square' ? 'feature' : 'media');
    if (details.modalFeatureImageDarkImageOverlay === false) media.classList.add('filters-grid-modal-no-overlay');
    if (placeholder) media.style.backgroundImage = placeholder;
    if (variant === 'square') {
      const carouselBelowDesktop =
        typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1199px)').matches;
      if (carouselBelowDesktop) {
        const images = [feature, ...extras].filter((item): item is HTMLImageElement => Boolean(item));
        media.append(slider(images, 'carousel', placeholder, options.imageTestId, options.testIdPrefix), mediaCopy);
        content.append(media);
      } else {
        if (feature) media.append(feature);
        media.append(mediaCopy);
        const gallery = node('div', 'gallery');
        gallery.append(media);
        if (extras.length)
          gallery.append(slider(extras, 'carousel', placeholder, options.imageTestId, options.testIdPrefix));
        content.append(gallery);
      }
    } else {
      const bannerImages = [feature, ...extras].filter((item): item is HTMLImageElement => Boolean(item));
      if (bannerImages.length)
        media.append(slider(bannerImages, 'banner-slider', '', options.imageTestId, options.testIdPrefix));
      media.append(mediaCopy);
      content.append(media);
    }
    const body = node('div', 'body');
    body.classList.toggle('filters-grid-modal-body-no-category', !showCategory);
    if (showCategory && category) {
      const label = node('p', 'category', category);
      if (options.categoryFromLocation) setTagTitle(label, card.cardLocationTag?.[0] || '');
      body.append(label);
    }
    if (details.modalDescription?.html) {
      const description = node('div', 'description');
      description.append(richText(details.modalDescription.html));
      body.append(description);
    }
    const label = details.modalCtaLabel?.trim();
    const href = label ? resolveModalHref(details) : '';
    panel.classList.toggle('filters-grid-modal-no-cta', !label || !href);
    if (label && href) {
      const cta = node('a', 'cta', label);
      cta.dataset.testid = `${options.testIdPrefix}-modal-cta`;
      cta.href = href;
      if (details.openInNewTab) {
        cta.target = '_blank';
        cta.rel = 'noopener noreferrer';
      }
      body.append(cta);
    }
    content.append(body);
    panel.append(content);
    if (overlay.hidden || reopening) lastFocused = document.activeElement as HTMLElement | null;
    overlay.hidden = false;
    document.body.classList.add('filters-grid-modal-open');
    // Measure after the scroll lock, which can remove the page scrollbar and shift the grid.
    if (anchor) {
      position();
      window.addEventListener('resize', position);
      anchor.classList.add('filters-grid-modal-anchor-covered');
      // Restart from the closed state so the open transition plays, also when switching cards.
      overlay.classList.remove('is-open');
      void overlay.offsetWidth;
      overlay.classList.add('is-open');
    }
    closeButton.focus({ preventScroll: true });
  };

  document.body.append(overlay);
  return { open };
}
