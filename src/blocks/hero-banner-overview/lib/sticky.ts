import { isUniversalEditor } from '@/utils/env';
import type { FloatingBar } from './accommodation-bar';

export type BarState = 'hero' | 'stuck' | 'hidden';

export interface BarMetrics {
  slotBottom: number;
  hidePoint: number;
  viewportHeight: number;
  keyboardFocus: boolean;
}

export function resolveBarState({ slotBottom, hidePoint, viewportHeight, keyboardFocus }: BarMetrics): BarState {
  if (slotBottom > 0) return 'hero';
  return hidePoint <= viewportHeight && !keyboardFocus ? 'hidden' : 'stuck';
}

/**
 * Where the bar hides: the bottom of `<main>` in viewport coordinates. Not the footer, which is
 * sticky behind the page and so can count as visible all the time.
 */
export function getHidePoint(): number {
  return document.querySelector('main')?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY;
}

const inEditor = (): boolean =>
  isUniversalEditor() || [document.documentElement, document.body].some((el) => el.classList.contains('adobe-ue-edit'));

const isFocusVisible = (el: Element): boolean => {
  try {
    return el.matches(':focus-visible');
  } catch {
    // Unsupported selector: assume the keyboard, so a focused bar is never taken away.
    return true;
  }
};

/** Sticks the bar to the viewport once its slot has scrolled away. Returns the cleanup. */
export function watchBar(slot: HTMLElement, { root, flyouts }: FloatingBar): () => void {
  // The editor keeps the bar in the hero.
  if (inEditor()) return () => flyouts.destroy();

  const section = slot.closest('.section');
  const listeners = new AbortController();
  let state: BarState = 'hero';
  let frame = 0;
  // Set while keyboard focus is what keeps the bar past the hide point.
  let held = false;
  let resizeObserver: ResizeObserver | undefined;

  const cleanup = (): void => {
    if (listeners.signal.aborted) return;
    listeners.abort();
    cancelAnimationFrame(frame);
    resizeObserver?.disconnect();
    flyouts.destroy();
  };

  const apply = (next: BarState): void => {
    if (next === state) return;
    const previous = state;
    state = next;
    root.classList.toggle('is-stuck', next === 'stuck');
    root.classList.toggle('is-hidden', next === 'hidden');
    root.toggleAttribute('inert', next === 'hidden');
    section?.classList.toggle('has-stuck-bar', next === 'stuck');
    if (next !== 'hidden') {
      flyouts.reposition();
      return;
    }
    flyouts.closeAll();
    // Coming straight from the hero there is nothing on screen to fade out.
    if (previous === 'hero') root.getAnimations?.().forEach((animation) => animation.finish());
  };

  const update = (): void => {
    frame = 0;
    if (!slot.isConnected) {
      cleanup();
      return;
    }
    const active = document.activeElement;
    const metrics: BarMetrics = {
      slotBottom: slot.getBoundingClientRect().bottom,
      hidePoint: getHidePoint(),
      viewportHeight: window.innerHeight,
      // Once holding, any focus inside counts: a mouse press there must not take the bar away.
      keyboardFocus: !!active && root.contains(active) && (held || isFocusVisible(active)),
    };
    const next = resolveBarState(metrics);
    held = next === 'stuck' && metrics.keyboardFocus && metrics.hidePoint <= metrics.viewportHeight;
    apply(next);
  };

  const schedule = (): void => {
    frame ||= requestAnimationFrame(update);
  };

  const { signal } = listeners;
  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { signal });
  root.addEventListener('focusout', schedule, { signal });
  // A panel placed while the bar was still sliding in was measured from the wrong position.
  root.addEventListener(
    'animationend',
    (event) => {
      if (event.target === root) flyouts.reposition();
    },
    { signal },
  );
  // An open panel stops short of the header, which slides in and out and changes height.
  const header = document.querySelector('header');
  header?.addEventListener(
    'transitionend',
    (event) => {
      if (event.target === header && ['transform', 'height'].includes(event.propertyName)) flyouts.reposition();
    },
    { signal },
  );
  // Lazy blocks change the height of <main>, which moves the hide point without a scroll.
  const main = document.querySelector('main');
  if (main) {
    resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(main);
  }

  update();
  return cleanup;
}
