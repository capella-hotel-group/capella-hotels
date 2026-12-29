// Scripted, eased motion for a native horizontal scroll track, shared by the site's carousels so they
// all move alike. Positions are logical px: 0 at the start edge in LTR and RTL alike.

export const SLIDE_MS = 800;

type BezierPoints = [number, number, number, number];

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

// ease-in-out with a soft start and a long settle; featured-highlights uses the same curve in CSS
const defaultEase: BezierPoints = [0.4, 0, 0.2, 1];

const SETTLE_MIN_MS = 280;

// below this speed (px/ms) a slide starts from rest with the regular ease
const REST_SPEED = 0.05;

export interface Slider {
  sign(): number;
  position(): number;
  setPosition(logical: number): void;
  scrollable(): boolean;
  sliding(): boolean;
  /** The next snap point in `direction` (1 forward, -1 back), counted from any slide in flight. */
  stepTarget(direction: number): number;
  snapPoints(): number[];
  slideTo(logical: number, velocity?: number, maxMs?: number): void;
  /** Moves the track and any slide in flight by `delta` at once, e.g. to swap loop clones for real cards. */
  shift(delta: number): void;
  stop(): void;
}

export interface SliderOptions {
  /** Control points of the slide's timing curve, as in CSS `cubic-bezier()`. */
  ease?: BezierPoints;
  /** Default slide duration in ms. */
  slideMs?: number;
}

/** `snapPoints` lists the logical positions the track can rest on, in ascending order. */
export function createSlider(
  track: HTMLElement,
  snapPoints: () => number[],
  { ease = defaultEase, slideMs = SLIDE_MS }: SliderOptions = {},
): Slider {
  const slideEase = cubicBezier(...ease);
  const sign = (): number => (getComputedStyle(track).direction === 'rtl' ? -1 : 1);
  const position = (): number => sign() * track.scrollLeft;
  const setPosition = (logical: number): void => {
    track.scrollLeft = sign() * logical;
  };
  const maxScroll = (): number => Math.max(0, track.scrollWidth - track.clientWidth);
  let frame = 0;
  let pending: number | null = null;
  let speed = 0;
  let shiftFlight: (delta: number) => void = () => {};

  // snapping would fight the per-frame scrollLeft writes, so it is paused while sliding
  const stop = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    pending = null;
    speed = 0;
    track.style.removeProperty('scroll-snap-type');
  };

  const stepTarget = (direction: number): number => {
    // rapid input stacks onto the card already being slid to, not the mid-slide position
    const base = pending ?? position();
    const points = snapPoints();
    if (direction > 0) return points.find((point) => point > base + 1) ?? points.at(-1) ?? base;
    return [...points].reverse().find((point) => point < base - 1) ?? points[0] ?? base;
  };

  const slideTo = (to: number, velocity = speed, maxMs = slideMs): void => {
    let from = position();
    let target = to;
    const distance = to - from;
    if (Math.abs(distance) < 0.5 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stop();
      setPosition(to);
      return;
    }
    // input arriving mid-motion keeps the current speed instead of restarting from rest, so chained
    // clicks, wheel notches and drag releases flow on without a stall
    let launch = Math.sign(velocity) === Math.sign(distance) && Math.abs(velocity) > REST_SPEED ? velocity : 0;
    let duration = maxMs;
    if (launch) {
      duration = Math.min(maxMs, Math.max(SETTLE_MIN_MS, (2 * Math.abs(distance)) / Math.abs(launch)));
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
    shiftFlight = (delta) => {
      from += delta;
      target += delta;
      pending = target;
      last = { t: last.t, x: last.x + delta };
    };
    const step = (now: number): void => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const x = progress < 1 ? at(progress) : target;
      setPosition(x);
      if (now > last.t) speed = (x - last.x) / (now - last.t);
      last = { t: now, x };
      if (progress < 1) frame = requestAnimationFrame(step);
      else stop();
    };
    frame = requestAnimationFrame(step);
  };

  const shift = (delta: number): void => {
    if (frame) shiftFlight(delta);
    setPosition(position() + delta);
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
    shift,
    stop,
  };
}
