// Horizontal-scroll carousel behavior: prev/next controls, mouse wheel and mouse drag, boundary-disabled
// buttons, RTL-aware scroll direction, a11y wiring, and prefers-reduced-motion support. Whether to
// show a carousel at all is the caller's decision (e.g. item count); this module only
// builds/wires the controls once the caller has decided to.

import { isUniversalEditor } from '@/utils/env.js';
import { bindDrag, bindWheel } from './carousel-gestures';

export interface CarouselClassNames {
  /** Wrapper element for the prev/next buttons. */
  controls: string;
  /** Applied to both buttons. */
  control: string;
  controlPrev: string;
  controlNext: string;
}

export interface CarouselLabels {
  /** aria-label for the scrollable track, e.g. the section title. */
  track: string;
  previous: string;
  next: string;
}

export interface CarouselOptions {
  /** The scrollable element (must contain the items directly as children). */
  track: HTMLElement;
  /** Selector for a single item, used to measure how far to scroll per click. */
  itemSelector: string;
  classNames: CarouselClassNames;
  labels: CarouselLabels;
}

let trackIdCounter = 0;

const SLIDE_MS = 700;

/** CSS-style cubic-bezier timing function, solved for x by bisection. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, s: number): number => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
  return (t) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

// the featured-highlights slide timing, so the site's carousels move alike
const slideEase = cubicBezier(0.25, 0.1, 0.25, 1);

const SETTLE_MIN_MS = 280;

// below this speed (px/ms) a slide starts from rest with the regular ease
const REST_SPEED = 0.05;

/** Scripted motion of a native scroll track, in logical px: 0 at the start edge in LTR and RTL alike. */
export interface Slider {
  sign(): number;
  position(): number;
  setPosition(logical: number): void;
  scrollable(): boolean;
  sliding(): boolean;
  /** The next snap point in `direction` (1 forward, -1 back), counted from any slide in flight. */
  stepTarget(direction: number): number;
  snapPoints(): number[];
  slideTo(logical: number, velocity?: number): void;
  stop(): void;
}

function createSlider(track: HTMLElement, itemSelector: string): Slider {
  const sign = (): number => (getComputedStyle(track).direction === 'rtl' ? -1 : 1);
  const position = (): number => sign() * track.scrollLeft;
  const setPosition = (logical: number): void => {
    track.scrollLeft = sign() * logical;
  };
  const maxScroll = (): number => Math.max(0, track.scrollWidth - track.clientWidth);
  let frame = 0;
  let pending: number | null = null;
  let speed = 0;

  // snapping would fight the per-frame scrollLeft writes, so it is paused while sliding
  const stop = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    pending = null;
    speed = 0;
    track.style.removeProperty('scroll-snap-type');
  };

  const snapPoints = (): number[] => {
    const item = track.querySelector(itemSelector);
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const step = (item?.getBoundingClientRect().width || track.clientWidth) + gap;
    const max = maxScroll();
    const points: number[] = [];
    for (let x = 0; x < max - 1; x += step) points.push(x);
    points.push(max);
    return points;
  };

  const stepTarget = (direction: number): number => {
    // rapid input stacks onto the card already being slid to, not the mid-slide position
    const base = pending ?? position();
    const points = snapPoints();
    if (direction > 0) return points.find((point) => point > base + 1) ?? points.at(-1)!;
    return [...points].reverse().find((point) => point < base - 1) ?? 0;
  };

  const slideTo = (to: number, velocity = speed): void => {
    const from = position();
    const distance = to - from;
    if (Math.abs(distance) < 0.5 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stop();
      setPosition(to);
      return;
    }
    // input arriving mid-motion keeps the current speed instead of restarting from rest, so chained
    // clicks, wheel notches and drag releases flow on without a stall
    let launch = Math.sign(velocity) === Math.sign(distance) && Math.abs(velocity) > REST_SPEED ? velocity : 0;
    let duration = SLIDE_MS;
    if (launch) {
      duration = Math.min(SLIDE_MS, Math.max(SETTLE_MIN_MS, (2 * Math.abs(distance)) / Math.abs(launch)));
      // a launch above 3x the average speed would overshoot the snap point
      launch = Math.sign(launch) * Math.min(Math.abs(launch), (3 * Math.abs(distance)) / duration);
    }
    // cubic Hermite from the launch speed to rest
    const at = (s: number): number =>
      launch
        ? from + distance * (3 * s ** 2 - 2 * s ** 3) + duration * launch * (s ** 3 - 2 * s ** 2 + s)
        : from + distance * slideEase(s);

    pending = to;
    track.style.scrollSnapType = 'none';
    cancelAnimationFrame(frame);
    const start = performance.now();
    let last = { t: start, x: from };
    const step = (now: number): void => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const x = progress < 1 ? at(progress) : to;
      setPosition(x);
      if (now > last.t) speed = (x - last.x) / (now - last.t);
      last = { t: now, x };
      if (progress < 1) frame = requestAnimationFrame(step);
      else stop();
    };
    frame = requestAnimationFrame(step);
  };

  return {
    sign,
    position,
    setPosition,
    scrollable: () => maxScroll() > 1,
    sliding: () => frame !== 0,
    stepTarget,
    snapPoints,
    slideTo,
    stop,
  };
}

/** Builds prev/next controls wired to `track` and returns the controls element to append. */
export function createCarouselControls(options: CarouselOptions): HTMLDivElement {
  const { track, itemSelector, classNames, labels } = options;

  const trackId = `carousel-track-${(trackIdCounter += 1)}`;
  track.id = trackId;
  track.tabIndex = 0;
  track.setAttribute('aria-label', labels.track);

  const controls = document.createElement('div');
  controls.className = classNames.controls;

  const previous = document.createElement('button');
  previous.type = 'button';
  previous.className = `${classNames.control} ${classNames.controlPrev}`;
  previous.setAttribute('aria-label', labels.previous);
  previous.setAttribute('aria-controls', trackId);

  const next = document.createElement('button');
  next.type = 'button';
  next.className = `${classNames.control} ${classNames.controlNext}`;
  next.setAttribute('aria-label', labels.next);
  next.setAttribute('aria-controls', trackId);

  const slider = createSlider(track, itemSelector);
  const scrollByItem = (direction: number): void => slider.slideTo(slider.stepTarget(direction));

  const updateDisabledState = (): void => {
    const maxScroll = track.scrollWidth - track.clientWidth;
    const pos = Math.abs(track.scrollLeft);
    previous.disabled = pos <= 1;
    next.disabled = pos >= maxScroll - 1;
    track.classList.toggle('is-draggable', maxScroll > 1 && !isUniversalEditor());
  };

  previous.addEventListener('click', () => scrollByItem(-1));
  next.addEventListener('click', () => scrollByItem(1));
  track.addEventListener('scroll', updateDisabledState, { passive: true });
  ['touchstart', 'keydown'].forEach((type) => {
    track.addEventListener(
      type,
      () => {
        if (slider.sliding()) slider.stop();
      },
      { passive: true },
    );
  });
  bindWheel(track, slider);
  bindDrag(track, slider);
  // ResizeObserver covers container-driven resizes; the listeners below are a fallback for
  // cases where fonts/images/CSS finish applying, or the tab was backgrounded, after the
  // track's own box was first measured.
  new ResizeObserver(updateDisabledState).observe(track);
  window.addEventListener('resize', updateDisabledState);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateDisabledState();
  });
  if (document.readyState === 'complete') {
    updateDisabledState();
  } else {
    window.addEventListener('load', updateDisabledState, { once: true });
  }
  document.fonts?.ready?.then(updateDisabledState).catch(() => {});
  updateDisabledState();

  controls.append(previous, next);
  return controls;
}
