import { isUniversalEditor } from '@/utils/env.js';
import type { Slider } from './carousel';

// drag distance (fraction of a card) or release speed (px/ms) that commits to the next card
const DRAG_COMMIT_RATIO = 0.1;

const FLICK_SPEED = 0.35;

const DRAG_START_PX = 6;

// only the pointer's last moments set the release speed, so a pause before letting go settles gently
const VELOCITY_WINDOW_MS = 100;

// a notched mouse wheel opens with one large delta; trackpads start with small ones
const WHEEL_NOTCH_PX = 50;

const WHEEL_SETTLE_MS = 150;

/** Snap point a drag released at `position` settles on: a flick wins, else 10% of a card commits. */
function settleTarget(points: number[], position: number, moved: number, velocity: number): number {
  const upper = points.find((point) => point >= position) ?? points.at(-1)!;
  const lower = [...points].reverse().find((point) => point <= position) ?? points[0]!;
  if (upper === lower) return upper;
  if (Math.abs(velocity) > FLICK_SPEED) return velocity > 0 ? upper : lower;
  const span = upper - lower;
  if (moved > 0) return position - lower > span * DRAG_COMMIT_RATIO ? upper : lower;
  if (moved < 0) return upper - position > span * DRAG_COMMIT_RATIO ? lower : upper;
  return position - lower < upper - position ? lower : upper;
}

/**
 * Mouse wheel (Swiper `forceToAxis`): trackpad swipes keep native scrolling with its momentum and
 * snap, a notched wheel (or Shift + wheel) slides one card per notch, vertical input stays with the page.
 */
export function bindWheel(track: HTMLElement, slider: Slider): void {
  let gesture: 'notch' | 'native' | null = null;
  let silence = 0;

  track.addEventListener(
    'wheel',
    (event) => {
      if (!slider.scrollable() || isUniversalEditor()) return;
      const shifted = event.shiftKey && !event.deltaX;
      const dx = shifted ? event.deltaY : event.deltaX;
      const dy = shifted ? 0 : event.deltaY;
      if (!dx || Math.abs(dy) >= Math.abs(dx)) return;

      window.clearTimeout(silence);
      silence = window.setTimeout(() => {
        gesture = null;
      }, WHEEL_SETTLE_MS);
      const notch = event.deltaMode !== 0 || Math.abs(dx) >= WHEEL_NOTCH_PX;
      gesture ??= notch ? 'notch' : 'native';
      if (gesture === 'native') {
        if (slider.sliding()) slider.stop();
        return;
      }
      event.preventDefault();
      // deltas grow toward the physical right, which is backwards in RTL
      if (notch) slider.slideTo(slider.stepTarget(Math.sign(dx) * slider.sign()));
    },
    { passive: false },
  );
}

/** Mouse drag with a grab cursor; touch keeps native scrolling. */
export function bindDrag(track: HTMLElement, slider: Slider): void {
  let drag: { id: number; x: number; from: number; dragging: boolean; samples: { x: number; t: number }[] } | null =
    null;
  let suppressClick = false;

  track.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !slider.scrollable() || isUniversalEditor()) return;
    // grabbing mid-slide continues from where the track visibly is
    slider.stop();
    drag = { id: event.pointerId, x: event.clientX, from: slider.position(), dragging: false, samples: [] };
  });

  track.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.dragging) {
      if (Math.abs(dx) < DRAG_START_PX) return;
      drag.dragging = true;
      track.setPointerCapture(event.pointerId);
      track.classList.add('is-dragging');
      track.style.scrollSnapType = 'none';
    }
    event.preventDefault();
    // a leftward drag reveals what follows in LTR, a rightward one in RTL
    slider.setPosition(drag.from - slider.sign() * dx);
    drag.samples.push({ x: slider.position(), t: event.timeStamp });
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[0]!.t > VELOCITY_WINDOW_MS) drag.samples.shift();
  });

  const endDrag = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.id) return;
    const { dragging, from, samples } = drag;
    drag = null;
    if (!dragging) return;

    track.classList.remove('is-dragging');
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    const position = slider.position();
    const first = samples[0];
    const last = samples.at(-1);
    const held = !last || event.timeStamp - last.t > VELOCITY_WINDOW_MS;
    const velocity = !held && first && last!.t > first.t ? (last!.x - first.x) / (last!.t - first.t) : 0;
    // the release speed carries into the settle, so the cards glide on instead of restarting from rest
    slider.slideTo(settleTarget(slider.snapPoints(), position, position - from, velocity), velocity);

    // the click that ends a drag must not open the card under the pointer
    suppressClick = true;
    window.setTimeout(() => {
      suppressClick = false;
    }, 0);
  };

  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener(
    'click',
    (event) => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  // stops the browser's native image/link drag from hijacking a mouse swipe
  track.addEventListener('dragstart', (event) => event.preventDefault());
}
