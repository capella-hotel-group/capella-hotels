import { isUniversalEditor } from '@/utils/env';
import type { Carousel } from './carousel-state';

// Swiper-like slide tuning (the slide speed lives in the stylesheet): the drag distance (fraction of a card) or flick
// velocity that commits a step, the rubber-band factor past either end, and the movement that
// decides whether a gesture is a horizontal drag or a vertical page scroll
const DRAG_COMMIT_RATIO = 0.2;

const FLICK_VELOCITY = 0.35;

const FLICK_MIN_PX = 12;

const AXIS_LOCK_PX = 6;

// Mousewheel (Swiper `forceToAxis`): horizontal wheel/trackpad input moves the track 1:1, trackpad momentum
// included, and the track settles on a card once the wheel falls silent; vertical input stays with the page
const WHEEL_COMMIT_RATIO = 0.1;

const WHEEL_SETTLE_MS = 150;

const WHEEL_LINE_PX = 16;

// a notched mouse wheel opens with one large delta; trackpads start with small ones
const WHEEL_NOTCH_PX = 50;

// cards a gesture of `distance` px commits to; 0 springs back to the current card
function commitSteps(distance: number, stepWidth: number, ratio: number): number {
  return distance > stepWidth * ratio ? Math.max(1, Math.round(distance / stepWidth)) : 0;
}

/**
 * Mouse and touch drag that follows the pointer with edge resistance and flick to advance, like
 * Swiper. Vertical gestures stay with the page (`touch-action: pan-y`).
 */
export function bindDrag(viewport: HTMLElement, carousel: Carousel): void {
  let drag: {
    id: number;
    x: number;
    y: number;
    from: number;
    axis: 'x' | 'y' | null;
    samples: { x: number; t: number }[];
  } | null = null;
  let suppressClick = false;

  viewport.addEventListener('pointerdown', (event) => {
    if (!carousel.isScrollable() || isUniversalEditor() || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: carousel.visualTranslate(),
      axis: null,
      samples: [{ x: event.clientX, t: event.timeStamp }],
    };
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;

    if (!drag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.axis === 'y') {
        drag = null;
        return;
      }
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
      carousel.pause('drag');
    }

    event.preventDefault();
    carousel.follow(drag.from, dx);

    drag.samples.push({ x: event.clientX, t: event.timeStamp });
    if (drag.samples.length > 5) drag.samples.shift();
  });

  const endDrag = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.id) return;
    const { axis, x, samples } = drag;
    drag = null;
    if (axis !== 'x') return;

    viewport.classList.remove('is-dragging');
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    carousel.resume('drag');

    const dx = event.clientX - x;
    const first = samples[0]!;
    const velocity = (event.clientX - first.x) / Math.max(1, event.timeStamp - first.t);
    const distance = Math.abs(dx);
    const flicked = Math.abs(velocity) > FLICK_VELOCITY && distance > FLICK_MIN_PX;
    carousel.settle(dx, commitSteps(distance, carousel.stepWidth(), DRAG_COMMIT_RATIO) || (flicked ? 1 : 0));

    // the click that ends a drag must not act on whatever sits under the pointer
    if (distance > AXIS_LOCK_PX) {
      suppressClick = true;
      window.setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
  };

  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener(
    'click',
    (event) => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  // stops the browser's native image drag from hijacking a mouse swipe
  viewport.addEventListener('dragstart', (event) => event.preventDefault());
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

export function bindWheel(viewport: HTMLElement, carousel: Carousel): void {
  let gesture: { from: number; offset: number } | null = null;
  let silence = 0;

  const finish = (): void => {
    if (!gesture) return;
    const { offset } = gesture;
    gesture = null;
    carousel.resume('wheel');
    carousel.settle(offset, commitSteps(Math.abs(offset), carousel.stepWidth(), WHEEL_COMMIT_RATIO));
  };

  const onWheel = (event: WheelEvent): void => {
    if (!carousel.isScrollable() || isUniversalEditor()) return;
    const dx = horizontalWheelDelta(event, viewport.clientWidth);
    if (!dx) return;
    // also at either end, so a sideways swipe never turns into the browser's back/forward gesture
    event.preventDefault();

    // a notch would jump the track in one frame, so it slides one card with the eased transition instead
    if (!gesture && (event.deltaMode !== 0 || Math.abs(dx) >= WHEEL_NOTCH_PX)) {
      carousel.settle(-dx, 1);
      return;
    }

    if (!gesture) {
      gesture = { from: carousel.visualTranslate(), offset: 0 };
      carousel.pause('wheel');
    }
    // scrolling right moves the content left; the wheel never overshoots the first or last card, and the
    // offset is kept at the edge so reversing responds at once
    gesture.offset = carousel.follow(gesture.from, gesture.offset - dx, true) - gesture.from;

    window.clearTimeout(silence);
    silence = window.setTimeout(finish, WHEEL_SETTLE_MS);
  };

  viewport.addEventListener('wheel', onWheel, { passive: false });
}
