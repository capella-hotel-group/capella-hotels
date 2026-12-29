import { isUniversalEditor } from '@/utils/env.js';
import type { Slider } from '@/utils/carousel-slider';

// fraction of a card a mouse drag / a trackpad swipe must cover to commit to the next one, and the release
// speed (px/ms) that commits a drag on its own; the same tuning as the featured-highlights carousel
const DRAG_COMMIT_RATIO = 0.2;

const WHEEL_COMMIT_RATIO = 0.1;

const FLICK_SPEED = 0.35;

const DRAG_START_PX = 6;

// only the pointer's last moments set the release speed, so a pause before letting go settles gently
const VELOCITY_WINDOW_MS = 100;

// a notched mouse wheel opens with one large delta; trackpads start with small ones
const WHEEL_NOTCH_PX = 50;

const WHEEL_SETTLE_MS = 150;

const WHEEL_LINE_PX = 16;

// minimum spacing between wheel-driven card steps, so a burst of events can't skip several cards
const WHEEL_STEP_MS = 60;

/** Snap point a gesture released at `position` settles on: a flick wins, else `ratio` of a card commits. */
function settleTarget(points: number[], position: number, moved: number, velocity: number, ratio: number): number {
  const upper = points.find((point) => point >= position) ?? points.at(-1)!;
  const lower = [...points].reverse().find((point) => point <= position) ?? points[0]!;
  if (upper === lower) return upper;
  if (Math.abs(velocity) > FLICK_SPEED) return velocity > 0 ? upper : lower;
  const span = upper - lower;
  if (moved > 0) return position - lower > span * ratio ? upper : lower;
  if (moved < 0) return upper - position > span * ratio ? lower : upper;
  return position - lower < upper - position ? lower : upper;
}

// Horizontal wheel distance in px, or 0 when the gesture is vertical (that one belongs to the page).
function horizontalWheelDelta(event: WheelEvent, pagePx: number): number {
  let unit = 1;
  if (event.deltaMode === 1) unit = WHEEL_LINE_PX;
  else if (event.deltaMode === 2) unit = pagePx;
  // Shift + vertical wheel is the mouse convention for scrolling sideways
  const shifted = event.shiftKey && !event.deltaX;
  const dx = shifted ? event.deltaY : event.deltaX;
  const dy = shifted ? 0 : event.deltaY;
  return Math.abs(dx) > Math.abs(dy) ? dx * unit : 0;
}

/**
 * Mousewheel (Swiper `forceToAxis`, as in featured-highlights): a trackpad swipe moves the track 1:1, momentum
 * included, and settles on a card once the wheel falls silent; a notched wheel (or Shift + wheel) slides one
 * card per notch; vertical input stays with the page.
 */
export function bindWheel(track: HTMLElement, slider: Slider): void {
  let gesture: 'notch' | 'follow' | null = null;
  let moved = 0;
  let silence = 0;
  let lastDx = 0;
  let lastStep = -Infinity;

  const finish = (): void => {
    const wasFollowing = gesture === 'follow';
    gesture = null;
    lastDx = 0;
    if (!wasFollowing) return;
    track.classList.remove('is-wheeling');
    const target = settleTarget(slider.snapPoints(), slider.position(), moved, 0, WHEEL_COMMIT_RATIO);
    moved = 0;
    slider.slideTo(target);
  };

  track.addEventListener(
    'wheel',
    (event) => {
      if (!slider.scrollable() || isUniversalEditor()) return;
      const dx = horizontalWheelDelta(event, track.clientWidth);
      if (!dx) return;
      // also at either end, so a sideways swipe never turns into the browser's back/forward gesture
      event.preventDefault();

      window.clearTimeout(silence);
      silence = window.setTimeout(finish, WHEEL_SETTLE_MS);
      const notch = event.deltaMode !== 0 || Math.abs(dx) >= WHEEL_NOTCH_PX;
      gesture ??= notch ? 'notch' : 'follow';

      if (gesture === 'follow') {
        if (!track.classList.contains('is-wheeling')) {
          // grabbing mid-slide continues from where the track visibly is
          slider.stop();
          track.classList.add('is-wheeling');
          track.style.scrollSnapType = 'none';
          moved = 0;
        }
        // deltas grow toward the physical right, which is backwards in RTL; the track clamps at either end
        const before = slider.position();
        slider.setPosition(before + dx * slider.sign());
        moved += slider.position() - before;
        return;
      }

      // a wheel notch repeats its delta, while trackpad momentum decays: only non-shrinking input is a new step
      const fresh = !lastDx || Math.sign(dx) !== Math.sign(lastDx) || Math.abs(dx) >= Math.abs(lastDx);
      lastDx = dx;
      const now = performance.now();
      if (!notch || !fresh || now - lastStep < WHEEL_STEP_MS) return;
      lastStep = now;
      slider.slideTo(slider.stepTarget(Math.sign(dx) * slider.sign()));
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
    // a slide in flight keeps going until the pointer actually drags: stopping on a plain press would
    // restore snapping off a snap point and jump the track
    drag = { id: event.pointerId, x: event.clientX, from: slider.position(), dragging: false, samples: [] };
  });

  track.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.dragging) {
      if (Math.abs(event.clientX - drag.x) < DRAG_START_PX) return;
      drag.dragging = true;
      track.setPointerCapture(event.pointerId);
      track.classList.add('is-dragging');
      // grabbing mid-slide continues from where the track visibly is
      slider.stop();
      if (Math.abs(slider.position() - drag.from) > 0.5) {
        drag.from = slider.position();
        drag.x = event.clientX;
      }
      track.style.scrollSnapType = 'none';
    }
    const dx = event.clientX - drag.x;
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
    slider.slideTo(settleTarget(slider.snapPoints(), position, position - from, velocity, DRAG_COMMIT_RATIO), velocity);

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
