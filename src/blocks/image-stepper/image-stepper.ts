import { resolveDAMUrl, isUniversalEditor } from '@/utils/env.js';
import { applyBlockIdentity } from '@/utils/block-identity.js';
import { decorateLinkFields, isEnabled, textOf } from '@/utils/link.js';
import { resolvePageLinkHref } from '@/utils/page-link.js';

const BLOCK = 'image-stepper';
const NEW_TAB_LABEL = 'opens in a new tab';
const ITEM_MODEL = 'image-stepper-item';
const MAX_ITEMS = 3;
const ERROR_ADVANCE_MS = 5000;
const VIDEO_RE = /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i;

interface Step {
  row: HTMLElement;
  heading: HTMLElement | null;
  description: HTMLElement | null;
  video: HTMLVideoElement | null;
  bar?: HTMLButtonElement;
  leaveTimer?: number;
}

/** Keep in sync with the slide/fade duration in image-stepper.css. */
const TRANSITION_MS = 500;

/** Wraps a text cell's content so the slide can be clipped by the cell without touching authored nodes. */
function wrapSlide(cell: HTMLElement | null): void {
  if (!cell) return;
  const slide = document.createElement('div');
  slide.className = `${BLOCK}-slide`;
  slide.append(...cell.childNodes);
  cell.append(slide);
}

function anchorOf(cell: HTMLElement | undefined): HTMLAnchorElement | null {
  if (!cell) return null;
  return cell.matches('a') ? (cell as HTMLAnchorElement) : cell.querySelector<HTMLAnchorElement>('a');
}

function cellsOf(row: HTMLElement): HTMLElement[] {
  return [...row.children] as HTMLElement[];
}

function isItemRow(row: HTMLElement): boolean {
  return row.dataset.aueModel === ITEM_MODEL || row.children.length >= 3;
}

interface HeaderRows {
  eyebrow?: HTMLElement;
  heading?: HTMLElement;
  intro?: HTMLElement;
  label?: HTMLElement;
  url?: HTMLElement;
  toggle?: HTMLElement;
}

/**
 * Block-level fields are single-cell rows in model order (eyebrow, heading, intro, CTA label, CTA URL,
 * open-in-new-tab). Rows can be dropped when empty, so short lists are matched by content instead.
 */
function parseHeader(rows: HTMLElement[]): HeaderRows {
  if (rows.length >= 6) {
    const [eyebrow, heading, intro, label, url, toggle] = rows;
    return { eyebrow, heading, intro, label, url, toggle };
  }
  const toggle = rows.find((row) => /^(true|false)$/i.test(textOf(row)));
  const url = rows.find((row) => row !== toggle && anchorOf(row));
  const rest = rows.filter((row) => row !== toggle && row !== url);
  if (rest.length >= 4) {
    const [eyebrow, heading, intro, label] = rest;
    return { eyebrow, heading, intro, label, url, toggle };
  }
  const [heading, intro, label] = rest;
  return { heading, intro, label, url, toggle };
}

/**
 * Reads an item row. Full rows follow model order (heading, video, description); shorter rows lose
 * cells, so those are matched by content instead.
 */
function parseItem(row: HTMLElement): { cells: Record<string, HTMLElement | undefined>; videoUrl: string } {
  const cells = cellsOf(row);
  let named: Record<string, HTMLElement | undefined>;

  if (cells.length >= 3) {
    const [heading, video, description] = cells;
    named = { heading, video, description };
  } else {
    const video = cells.find((cell) => VIDEO_RE.test(anchorOf(cell)?.getAttribute('href') || textOf(cell)));
    const [heading, description] = cells.filter((cell) => cell !== video);
    named = { heading, video, description };
  }

  const videoLink = anchorOf(named.video);
  const rawVideo = videoLink?.getAttribute('href') || textOf(named.video);
  return { cells: named, videoUrl: rawVideo ? resolveDAMUrl(rawVideo) : '' };
}

function isExternalHref(href: string): boolean {
  try {
    const url = new URL(href, window.location.href);
    return /^https?:$/.test(url.protocol) && url.origin !== window.location.origin;
  } catch {
    return false;
  }
}

/** Builds the CTA link: internal paths go through the page-link resolver, external URLs are kept as authored. */
function decorateCta(cells: Record<string, HTMLElement | undefined>): HTMLElement | null {
  const { anchor, content } = decorateLinkFields({
    label: cells.label ?? null,
    url: cells.url ?? null,
    openInNewTab: cells.toggle ?? null,
  });
  if (!anchor || !(content instanceof HTMLElement)) return null;

  const authoredHref = anchor.getAttribute('href') || '';
  const href = resolvePageLinkHref(authoredHref);
  const opensNewTab = isEnabled(cells.toggle ?? null);
  anchor.setAttribute('href', href);

  if (isExternalHref(href) || opensNewTab) anchor.setAttribute('rel', 'noopener noreferrer');
  if (opensNewTab) {
    const hint = document.createElement('span');
    hint.className = `${BLOCK}-visually-hidden`;
    hint.textContent = ` (${NEW_TAB_LABEL})`;
    anchor.append(hint);
  }
  anchor.classList.add(`${BLOCK}-cta-link`);
  anchor.dataset.testid = `${BLOCK}-cta`;
  return content;
}

function createVideo(url: string, label: string): HTMLVideoElement | null {
  if (!url) return null;
  const video = document.createElement('video');
  video.className = `${BLOCK}-video`;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('aria-label', label);
  const source = document.createElement('source');
  source.src = `${url}#t=0.001`;
  source.type = /\.webm/i.test(url) ? 'video/webm' : 'video/mp4';
  video.append(source);
  return video;
}

function createChevron(): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 11 20');
  svg.setAttribute('width', '11');
  svg.setAttribute('height', '20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M11 0 0 10.2 11 20 2.6 10.2z');
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

function createButton(className: string, label: string, testId: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${BLOCK}-${className}`;
  button.setAttribute('aria-label', label);
  button.dataset.testid = `${BLOCK}-${testId}`;
  return button;
}

function createStepper(steps: Step[], media: HTMLElement, pagination: HTMLElement): void {
  const prev = createButton('arrow', 'Previous step', 'previous');
  prev.classList.add(`${BLOCK}-arrow-prev`);
  prev.append(createChevron());
  const next = createButton('arrow', 'Next step', 'next');
  next.classList.add(`${BLOCK}-arrow-next`);
  next.append(createChevron());
  media.append(prev, next);

  let active = -1;
  let autoplay = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let inView = false;
  let errorTimer = 0;
  let frame = 0;

  const current = () => steps[active];

  const paintBars = () => {
    steps.forEach((step, index) => {
      const duration = step.video?.duration;
      let progress = index < active ? 1 : 0;
      if (index === active && step.video && duration && Number.isFinite(duration)) {
        progress = Math.min(step.video.currentTime / duration, 1);
      }
      step.bar?.style.setProperty('--progress', String(progress));
    });
  };

  const tick = () => {
    paintBars();
    frame = requestAnimationFrame(tick);
  };

  const stopTicking = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };

  const syncPlayback = () => {
    window.clearTimeout(errorTimer);
    const video = current()?.video;
    steps.forEach((step) => {
      if (step.video && step !== current()) step.video.pause();
    });
    if (!video) return;
    if (!autoplay || !inView) {
      video.pause();
      stopTicking();
      paintBars();
      return;
    }
    video.play().catch(() => {
      // Autoplay can be blocked; the visitor can still start playback or pick a step.
    });
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const activate = (index: number, restart = true) => {
    const target = (index + steps.length) % steps.length;
    if (target === active && !restart) return;
    active = target;
    steps.forEach((step, i) => {
      const isActive = i === active;
      const wasActive = step.row.classList.contains('is-active');
      window.clearTimeout(step.leaveTimer);
      step.row.classList.remove('is-leaving');
      if (wasActive && !isActive) {
        step.row.classList.add('is-leaving');
        step.leaveTimer = window.setTimeout(() => step.row.classList.remove('is-leaving'), TRANSITION_MS);
      }
      step.row.classList.toggle('is-active', isActive);
      [step.heading, step.description].forEach((el) => {
        if (!el) return;
        el.setAttribute('aria-hidden', String(!isActive));
        el.toggleAttribute('inert', !isActive);
      });
      step.video?.classList.toggle('is-active', isActive);
      if (step.bar) {
        step.bar.setAttribute('aria-current', String(isActive));
        step.bar.setAttribute('aria-pressed', String(isActive));
      }
      if (step.video && isActive && restart) step.video.currentTime = 0;
    });
    paintBars();
    syncPlayback();
  };

  steps.forEach((step, index) => {
    const bar = createButton(
      'bar',
      `Show step ${index + 1}: ${textOf(step.heading) || `Step ${index + 1}`}`,
      'pagination',
    );
    bar.append(document.createElement('span'));
    bar.addEventListener('click', () => {
      autoplay = true;
      activate(index);
    });
    step.bar = bar;
    pagination.append(bar);

    step.video?.addEventListener('ended', () => {
      if (step === current()) activate(active + 1);
    });
    step.video?.addEventListener('error', () => {
      if (step !== current() || !autoplay) return;
      errorTimer = window.setTimeout(() => activate(active + 1), ERROR_ADVANCE_MS);
    });
  });

  prev.addEventListener('click', () => {
    autoplay = true;
    activate(active - 1);
  });
  next.addEventListener('click', () => {
    autoplay = true;
    activate(active + 1);
  });

  new IntersectionObserver(
    ([entry]) => {
      inView = !!entry?.isIntersecting;
      syncPlayback();
    },
    { threshold: 0.3 },
  ).observe(media);

  activate(0);
}

/** Ensures the block heading is an h2 whatever level the author's rich text used. */
function asH2(row?: HTMLElement): void {
  const cell = (row?.children[0] as HTMLElement | undefined) ?? row;
  if (!cell) return;
  const existing = cell.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6');
  if (existing?.tagName === 'H2') return;
  const h2 = document.createElement('h2');
  if (existing) {
    [...existing.attributes].forEach(({ name, value }) => h2.setAttribute(name, value));
    h2.append(...existing.childNodes);
    existing.replaceWith(h2);
  } else {
    h2.append(...cell.childNodes);
    cell.append(h2);
  }
}

/**
 * Rotating video steps with synced headings, descriptions and CTAs. Authored rows stay in place;
 * decoration only classes and re-parents their cells.
 */
export default function decorate(block: HTMLElement): void {
  const rows = [...block.children] as HTMLElement[];
  const itemRows = rows.filter(isItemRow);
  const headerRows = applyBlockIdentity(
    block,
    rows.filter((row) => !isItemRow(row)),
    { contentRows: 6, hiddenClass: `${BLOCK}-hidden` },
  );
  const { eyebrow, heading, intro, label, url, toggle } = parseHeader(headerRows);

  block.dataset.testid = BLOCK;
  eyebrow?.classList.add(`${BLOCK}-eyebrow`);
  heading?.classList.add(`${BLOCK}-heading`);
  asH2(heading);
  intro?.classList.add(`${BLOCK}-intro`);
  [eyebrow, heading, intro, label, url, toggle].forEach((row) => row && block.append(row));

  const authoring = isUniversalEditor();
  const firstCell = (row?: HTMLElement) => (row?.children[0] as HTMLElement | undefined) ?? row;
  const cta = decorateCta({ label: firstCell(label), url: firstCell(url), toggle: firstCell(toggle) });
  cta?.classList.add(`${BLOCK}-step-cta`);
  if (!authoring) [label, url, toggle].forEach((row) => row && (row.hidden = true));
  const stage = document.createElement('div');
  stage.className = `${BLOCK}-stage`;
  const media = document.createElement('div');
  media.className = `${BLOCK}-media`;
  const pagination = document.createElement('div');
  pagination.className = `${BLOCK}-pagination`;

  const steps: Step[] = itemRows.map((row, index) => {
    const { cells, videoUrl } = parseItem(row);
    const limited = index >= MAX_ITEMS;
    row.classList.add(`${BLOCK}-step`);
    if (limited && !authoring) row.hidden = true;

    cells.heading?.classList.add(`${BLOCK}-step-heading`);
    cells.heading?.setAttribute('role', 'heading');
    cells.heading?.setAttribute('aria-level', '3');
    cells.description?.classList.add(`${BLOCK}-step-description`);

    const video = createVideo(videoUrl, textOf(cells.heading));
    if (cells.video) cells.video.classList.add(`${BLOCK}-step-source`);
    if (video) (authoring ? (cells.video ?? row) : media).append(video);

    if (!authoring) {
      wrapSlide(cells.heading ?? null);
      wrapSlide(cells.description ?? null);
    }

    return { row, heading: cells.heading ?? null, description: cells.description ?? null, video };
  });

  itemRows.forEach((row) => stage.append(row));
  block.append(stage);

  if (authoring) {
    block.classList.add(`${BLOCK}-authoring`);
    return;
  }
  stage.append(media, pagination);
  if (cta instanceof HTMLElement) stage.append(cta);

  const active = steps.slice(0, MAX_ITEMS);
  if (active.length) createStepper(active, media, pagination);
}
