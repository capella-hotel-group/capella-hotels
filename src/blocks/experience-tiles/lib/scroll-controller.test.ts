import { CarouselController } from './carousel-controller';
import { registerScrollController, SNAP_DISTANCE } from './scroll-controller';

let cleanups: (() => void)[];
let y = 0;
function setup(top = 0, count = 3) {
  const block = document.createElement('div');
  block.className = 'experience-tiles';
  block.innerHTML =
    '<ul class="experience-tiles-track">' +
    '<li><div class="experience-tiles-item"><div class="experience-tiles-overlay"><p>Copy</p></div></div></li>'.repeat(
      count,
    ) +
    '</ul>';
  document.body.append(block);
  block.getBoundingClientRect = () => ({
    top: top - y,
    bottom: top - y + 800,
    height: 800,
    width: 1000,
    left: 0,
    right: 1000,
    x: 0,
    y: top - y,
    toJSON() {},
  });
  const controller = new CarouselController([...block.querySelectorAll('li')]);
  controller.init();
  const binding = registerScrollController(block, controller);
  cleanups.push(() => {
    binding.cleanup();
    controller.destroy();
  });
  return { block, controller, binding };
}
function wheel(deltaY: number, target: Element = document.body, options: WheelEventInit = {}) {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...options });
  target.dispatchEvent(event);
  if (!event.defaultPrevented) y += deltaY;
  return event;
}
function fresh() {
  jest.advanceTimersByTime(201);
}
function touch(target: Element, type: string, clientY: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const list = type === 'touchend' ? [] : [{ identifier: 0, clientX: 100, clientY }];
  Object.defineProperties(event, {
    touches: { value: list },
    changedTouches: { value: [{ identifier: 0, clientX: 100, clientY }] },
  });
  target.dispatchEvent(event);
  return event;
}
/** One finger travelling `distance` px upwards (positive) or downwards, in `steps` even moves. */
function swipe(target: Element, distance: number, steps = 4, gap = 16) {
  let position = 400;
  touch(target, 'touchstart', position);
  for (let index = 0; index < steps; index += 1) {
    jest.advanceTimersByTime(gap);
    position -= distance / steps;
    touch(target, 'touchmove', position);
  }
  touch(target, 'touchend', position);
}
function settled() {
  jest.advanceTimersByTime(600);
}
// A lerp settle (0.1 per 60Hz frame) needs about 1.2s to close the last 0.5px from a few hundred px.
function glided() {
  jest.advanceTimersByTime(1500);
}
beforeEach(() => {
  jest.useFakeTimers();
  cleanups = [];
  y = 0;
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  window.scrollTo = jest.fn((options) => {
    y = (options as ScrollToOptions).top ?? y;
  });
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
});
afterEach(() => {
  cleanups.reverse().forEach((clean) => clean());
  document.body.replaceChildren();
  document.body.className = '';
  jest.useRealTimers();
});

it('clamps entry without skipping the first slide, then requires a new gesture', () => {
  const { controller } = setup(100);
  expect(wheel(150).defaultPrevented).toBe(true);
  wheel(80);
  expect(controller.index).toBe(0);
  settled();
  expect(y).toBe(100);
  fresh();
  wheel(40);
  expect(controller.index).toBe(1);
});
it('accumulates small deltas and consumes inertia including direction changes', () => {
  const { controller } = setup();
  wheel(20);
  expect(controller.index).toBe(0);
  wheel(20);
  expect(controller.index).toBe(1);
  for (const delta of [80, 40, 20, -80]) {
    jest.advanceTimersByTime(100);
    wheel(delta);
  }
  expect(controller.index).toBe(1);
  fresh();
  wheel(-40);
  expect(controller.index).toBe(0);
});
it('resets accumulation on direction reversal before the threshold', () => {
  const { controller } = setup();
  controller.select(1);
  wheel(30);
  wheel(-20);
  expect(controller.index).toBe(1);
  wheel(-20);
  expect(controller.index).toBe(0);
});
it('releases only on a fresh outward gesture at the last slide', () => {
  const { controller } = setup(0, 2);
  wheel(40);
  expect(controller.index).toBe(1);
  expect(wheel(80).defaultPrevented).toBe(true);
  fresh();
  expect(wheel(40).defaultPrevented).toBe(false);
  expect(y).toBe(40);
  expect(wheel(20).defaultPrevented).toBe(false);
});
it('enters from below at the last slide and navigates back on the next gesture', () => {
  y = 100;
  const { controller } = setup();
  wheel(-120);
  settled();
  expect(y).toBe(0);
  expect(controller.index).toBe(2);
  fresh();
  wheel(-40);
  expect(controller.index).toBe(1);
});
it('keeps your place when you come back up to a block you had already started', () => {
  const { controller } = setup(500);
  y = 500;
  wheel(40);
  expect(controller.index).toBe(1);
  // the page drifts past the block, then the reader turns around and scrolls back up to it
  y = 620;
  fresh();
  wheel(-40);
  settled();
  expect(y).toBe(500);
  expect(controller.index).toBe(1);
});
it('keeps your place when the block drifts off the top and you carry on scrolling down', () => {
  const { controller } = setup(500);
  y = 500;
  wheel(40);
  expect(controller.index).toBe(1);
  // e.g. trackpad momentum after preventDefault nudges the page a few px
  y = 480;
  fresh();
  wheel(40);
  settled();
  expect(y).toBe(500);
  expect(controller.index).toBe(1);
});
it('catches a block that a fast scroll carried past the alignment point', () => {
  const { controller } = setup(300);
  y = 340;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(300);
  expect(controller.index).toBe(0);
  fresh();
  wheel(40);
  expect(controller.index).toBe(1);
});
it('claims a block that a single large wheel delta would carry past the alignment point', () => {
  const { controller } = setup(600);
  expect(wheel(1200).defaultPrevented).toBe(true);
  settled();
  expect(y).toBe(600);
  expect(controller.index).toBe(0);
});
it('pulls a block back when a non-cancelable wheel carried the page far past it', () => {
  const { controller } = setup(600);
  expect(wheel(1200, document.body, { cancelable: false }).defaultPrevented).toBe(false);
  expect(y).toBe(1200);
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(600);
  expect(controller.index).toBe(0);
});
it('leaves a block far behind alone when no wheel carried the page there', () => {
  setup(600);
  y = 1200;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(1200);
});
function carry(delta: number) {
  wheel(delta, document.body, { cancelable: false });
  window.dispatchEvent(new Event('scroll'));
}
function momentumTail(deltas: number[], gap = 50) {
  deltas.forEach((delta) => {
    jest.advanceTimersByTime(gap);
    carry(delta);
    expect(y).toBe(600);
  });
}
it('holds a caught block while the momentum tail it cannot cancel keeps carrying the page', () => {
  const { controller } = setup(600);
  carry(1200);
  settled();
  expect(y).toBe(600);
  momentumTail([80, 60, 40, 30, 20, 10, 5]);
  // the block is still the reader's: the next gesture steps the slides
  fresh();
  wheel(40);
  expect(controller.index).toBe(1);
});
it('holds a block entered from below while an upward momentum tail keeps carrying the page', () => {
  setup(600);
  y = 1000;
  window.dispatchEvent(new Event('scroll'));
  carry(-800);
  settled();
  expect(y).toBe(600);
  momentumTail([-80, -60, -40, -20]);
});
it('holds the block through a long tail with uneven gaps between its events', () => {
  setup(600);
  carry(1200);
  settled();
  [16, 33, 120, 16, 250, 400].forEach((gap) => momentumTail([30], gap));
});
it('keeps the settle animation while the tail carries the page, then pins the block without animating', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  setup(600);
  carry(1200);
  jest.advanceTimersByTime(100);
  carry(80);
  expect(y).toBeGreaterThan(600);
  expect(y).toBeLessThan(1280);
  jest.advanceTimersByTime(1500);
  expect(y).toBe(600);
  carry(40);
  expect(y).toBe(600);
});
it('lets the page move on once the wheel has been quiet', () => {
  setup(600);
  carry(1200);
  settled();
  fresh();
  // e.g. the keyboard or the scrollbar
  y = 900;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(900);
});
it('does not hold the page after a cancelable wheel once the burst has ended', () => {
  const { controller } = setup(0);
  wheel(40);
  expect(controller.index).toBe(1);
  fresh();
  y = 300;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(300);
});
it('lets a momentum tail carry the page on once a modal has opened', () => {
  setup(600);
  carry(1200);
  settled();
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  jest.advanceTimersByTime(50);
  carry(80);
  expect(y).toBe(680);
  dialog.remove();
});
it('does not hold a block the reader left at its last slide while momentum carries the page on', () => {
  const { controller } = setup(0, 2);
  wheel(40);
  expect(controller.index).toBe(1);
  fresh();
  expect(wheel(40).defaultPrevented).toBe(false);
  [60, 40, 20].forEach((delta) => {
    jest.advanceTimersByTime(30);
    carry(delta);
  });
  settled();
  expect(y).toBe(160);
});
const root = () => document.documentElement.style;
it('stops the page itself scrolling while uncancelable momentum pushes on the block it caught', () => {
  setup(600);
  carry(1200);
  expect(y).toBe(600);
  // the compositor would otherwise paint every momentum frame before the block can pull the page back
  expect(root().overflow).toBe('hidden');
  expect(root().scrollbarGutter).toBe('stable');
  jest.advanceTimersByTime(199);
  expect(root().overflow).toBe('hidden');
  jest.advanceTimersByTime(1);
  expect(root().overflow).toBe('');
  expect(root().scrollbarGutter).toBe('');
});
it('keeps the page still for as long as the momentum tail keeps arriving', () => {
  setup(600);
  carry(1200);
  [50, 50, 120, 16, 180].forEach((gap) => {
    jest.advanceTimersByTime(gap);
    wheel(20, document.body, { cancelable: false });
    expect(root().overflow).toBe('hidden');
  });
  jest.advanceTimersByTime(200);
  expect(root().overflow).toBe('');
});
it('restores whatever the page had set on the root before locking it', () => {
  root().overflow = 'clip';
  root().scrollbarGutter = 'auto';
  setup(600);
  carry(1200);
  expect(root().overflow).toBe('hidden');
  jest.advanceTimersByTime(200);
  expect(root().overflow).toBe('clip');
  expect(root().scrollbarGutter).toBe('auto');
  root().overflow = '';
  root().scrollbarGutter = '';
});
it('frees the page the moment the reader leaves the block during the momentum tail', () => {
  setup(600);
  carry(1200);
  expect(root().overflow).toBe('hidden');
  // first slide, scrolling back up: a fresh gesture leaves the block
  expect(wheel(-40).defaultPrevented).toBe(false);
  expect(root().overflow).toBe('');
  expect(y).toBe(560);
});
it('does not lock the page for a block it did not catch', () => {
  setup(600);
  y = 1200;
  window.dispatchEvent(new Event('scroll'));
  wheel(40, document.body, { cancelable: false });
  expect(root().overflow).toBe('');
});
it('frees the page when the window loses focus or the block goes away mid-tail', () => {
  setup(600);
  carry(1200);
  window.dispatchEvent(new Event('blur'));
  expect(root().overflow).toBe('');
  carry(-40);
  carry(40);
  cleanups.forEach((clean) => clean());
  cleanups = [];
  expect(root().overflow).toBe('');
});
it('stops the page itself scrolling while a finger holds the block it caught', () => {
  setup(100);
  touch(document.body, 'touchstart', 400);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  expect(y).toBe(100);
  expect(root().overflow).toBe('hidden');
  jest.advanceTimersByTime(1000);
  expect(root().overflow).toBe('hidden');
  touch(document.body, 'touchend', 100);
  jest.advanceTimersByTime(50);
  expect(root().overflow).toBe('');
});
it('frees the page when the touch holding the block is cancelled', () => {
  setup(100);
  touch(document.body, 'touchstart', 400);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  expect(root().overflow).toBe('hidden');
  touch(document.body, 'touchcancel', 100);
  expect(root().overflow).toBe('');
});
it('does not grab back a block you just left downwards', () => {
  const { controller } = setup(0, 2);
  controller.select(1);
  wheel(40);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(60);
});
it('settles onto the alignment point with an animation instead of jumping', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const { controller } = setup(100);
  expect(wheel(120).defaultPrevented).toBe(true);
  expect(y).toBe(0);
  jest.advanceTimersByTime(150);
  expect(y).toBeGreaterThan(0);
  expect(y).toBeLessThan(100);
  glided();
  expect(y).toBe(100);
  expect(controller.index).toBe(0);
});
it('slows down every frame of a settle instead of stopping dead', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  setup(300);
  wheel(400);
  const steps: number[] = [];
  let last = y;
  for (let frame = 0; frame < 90; frame += 1) {
    jest.advanceTimersByTime(16);
    steps.push(y - last);
    last = y;
  }
  // the first frame covers a partial interval and the last one closes the final half pixel
  const moving = steps.filter((step) => step > 0).slice(1, -1);
  expect(Math.max(...steps)).toBeLessThan(40);
  expect(moving.every((step, index) => index === 0 || step <= moving[index - 1]! + 0.01)).toBe(true);
  expect(y).toBe(300);
});
it('catches uncancelable momentum as the block enters the snap band and glides it in without overshoot', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const { controller } = setup(1000);
  const band = window.innerHeight * SNAP_DISTANCE;
  while (1000 - y >= band) {
    jest.advanceTimersByTime(16);
    y += 40;
    carry(40);
  }
  expect(y).toBeLessThan(1000);
  const positions: number[] = [];
  for (let frame = 0; frame < 150; frame += 1) {
    jest.advanceTimersByTime(16);
    positions.push(y);
  }
  expect(Math.max(...positions)).toBeLessThanOrEqual(1000);
  expect(positions.every((position, index) => index === 0 || position >= positions[index - 1]!)).toBe(true);
  expect(positions[0]).toBeLessThan(1000);
  expect(y).toBe(1000);
  expect(controller.index).toBe(0);
});
it('captures the block on approach even with small trackpad deltas', () => {
  const { controller } = setup(150);
  expect(wheel(8).defaultPrevented).toBe(true);
  settled();
  expect(y).toBe(150);
  expect(controller.index).toBe(0);
});
it('snaps as soon as the block reaches the snap band', () => {
  const top = Math.round(window.innerHeight * SNAP_DISTANCE) - 10;
  const { controller } = setup(top);
  expect(wheel(8).defaultPrevented).toBe(true);
  settled();
  expect(y).toBe(top);
  expect(controller.index).toBe(0);
});
it('leaves the page alone while the block is still outside the snap band', () => {
  const { controller } = setup(Math.round(window.innerHeight * SNAP_DISTANCE) + 10);
  expect(wheel(8).defaultPrevented).toBe(false);
  expect(controller.index).toBe(0);
  expect(y).toBe(8);
});
it('finishes the alignment even when animation frames never arrive', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const frame = window.requestAnimationFrame;
  const cancel = window.cancelAnimationFrame;
  // a background tab freezes frames: the fallback timer has to land the block anyway
  window.requestAnimationFrame = jest.fn(() => 1) as unknown as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = jest.fn();
  try {
    const { controller } = setup(100);
    expect(wheel(120).defaultPrevented).toBe(true);
    expect(y).toBe(0);
    jest.advanceTimersByTime(5000);
    expect(y).toBe(100);
    expect(controller.index).toBe(0);
  } finally {
    window.requestAnimationFrame = frame;
    window.cancelAnimationFrame = cancel;
  }
});
it('ignores a block it has already scrolled past', () => {
  y = 400;
  const { controller } = setup();
  expect(wheel(8).defaultPrevented).toBe(false);
  expect(y).toBe(408);
  expect(controller.index).toBe(0);
});
it('stays out of the way until the block is within the approach band', () => {
  const { controller } = setup(400);
  expect(wheel(8).defaultPrevented).toBe(false);
  expect(y).toBe(8);
  expect(controller.index).toBe(0);
});
it('enters once per burst when alignment never settles', () => {
  window.scrollTo = jest.fn();
  const { controller } = setup(100);
  const select = jest.spyOn(controller, 'select');
  expect(wheel(120).defaultPrevented).toBe(true);
  expect(wheel(120).defaultPrevented).toBe(true);
  expect(select).toHaveBeenCalledTimes(1);
  expect(controller.index).toBe(0);
  settled();
  // a new burst re-enters, but a block already visited keeps its slide
  expect(wheel(120).defaultPrevented).toBe(true);
  expect(select).toHaveBeenCalledTimes(1);
  expect(controller.index).toBe(0);
});
it('re-settles instead of releasing when the browser keeps scrolling mid-burst', () => {
  const { controller } = setup(60);
  expect(wheel(120).defaultPrevented).toBe(true);
  // Chrome keeps animating its fling after preventDefault, dragging the block off the alignment point.
  y += 200;
  expect(wheel(120).defaultPrevented).toBe(true);
  settled();
  expect(y).toBe(60);
  expect(controller.index).toBe(0);
  fresh();
  wheel(60);
  expect(controller.index).toBe(1);
});
function animated(): () => void {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const computed = window.getComputedStyle;
  window.getComputedStyle = jest.fn().mockReturnValue({
    transitionProperty: 'transform',
    transitionDuration: '1200ms',
    transitionDelay: '0ms',
  }) as unknown as typeof window.getComputedStyle;
  return () => {
    window.getComputedStyle = computed;
  };
}
it('queues one fresh wheel gesture while a step is animating and swallows its inertia', () => {
  const restore = animated();
  const { controller } = setup(0, 4);

  wheel(60);
  expect(controller.index).toBe(1);
  expect(controller.isBusy).toBe(true);
  for (const delta of [40, 20, 10]) {
    jest.advanceTimersByTime(50);
    expect(wheel(delta).defaultPrevented).toBe(true);
  }
  jest.advanceTimersByTime(1100);
  expect(controller.index).toBe(1);
  expect(controller.isBusy).toBe(false);

  wheel(60);
  expect(controller.index).toBe(2);
  fresh();
  expect(wheel(60).defaultPrevented).toBe(true);
  fresh();
  expect(wheel(60).defaultPrevented).toBe(true);
  expect(controller.index).toBe(2);
  jest.advanceTimersByTime(1250);
  expect(controller.index).toBe(3);
  jest.advanceTimersByTime(1250);
  expect(controller.index).toBe(3);
  restore();
});
it('keeps stepping while the wheel keeps turning, then hands the page back at the last slide', () => {
  const restore = animated();
  const { controller } = setup(0, 3);
  const steps: number[] = [];
  let elapsed = 0;
  // one uninterrupted burst: a mouse wheel spun for 4s, never quiet for WHEEL_IDLE_MS
  while (elapsed < 4000) {
    wheel(100);
    jest.advanceTimersByTime(60);
    elapsed += 60;
    if (steps[steps.length - 1] !== controller.index) steps.push(controller.index);
  }
  expect(steps).toEqual([1, 2]);
  expect(y).toBeGreaterThan(0);
  restore();
});
it('still swallows trackpad inertia that outlasts the animation', () => {
  const restore = animated();
  const { controller } = setup(0, 3);
  let delta = 70;
  for (let frame = 0; frame < 160; frame += 1) {
    wheel(Math.max(1, Math.round(delta)));
    jest.advanceTimersByTime(16);
    delta *= 0.97;
  }
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  restore();
});
it('swallows noisy momentum (coalesced events) after the block snaps instead of flinging out', () => {
  const restore = animated();
  const { controller } = setup(0, 3);
  let delta = 160;
  for (let frame = 0; frame < 200; frame += 1) {
    // Chrome coalesces frames: every fourth event carries two frames' worth after a short gap
    const doubled = frame % 4 === 3;
    wheel(Math.max(1, Math.round(delta)) * (doubled ? 2 : 1));
    jest.advanceTimersByTime(frame % 4 === 2 ? 8 : 16);
    delta *= 0.965;
  }
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  restore();
});
it('swallows momentum whose deltas the browser quantises into runs of equal values', () => {
  const restore = animated();
  const { controller } = setup(0, 3);
  let delta = 160;
  for (let frame = 0; frame < 160; frame += 1) {
    // Chrome hands out even, doubled deltas: a slow decay repeats the same value several times
    wheel(Math.max(2, 2 * Math.round(delta / 4) * 2));
    jest.advanceTimersByTime(25);
    delta *= 0.985;
  }
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  restore();
});
// Recorded in Chrome after a trackpad flick snapped the block: per-event deltas keep decaying while the
// gaps between events wander, so speed per millisecond alone briefly reads as a hand speeding up.
const RECORDED_MOMENTUM = {
  gaps: [
    33, 33, 34, 34, 33, 34, 33, 35, 33, 33, 33, 33, 33, 35, 36, 39, 41, 32, 32, 34, 25, 26, 24, 28, 22, 26, 25, 25, 25,
    25, 24, 28, 23, 24, 26, 22, 29, 24, 23, 26, 26, 24, 27, 24, 25, 24, 26, 25, 25, 26, 23, 29, 23, 24, 26, 25, 25, 24,
    24, 25, 27, 26, 25, 24, 27, 25, 30, 26, 25, 25, 26, 25, 26, 25, 25, 26, 24, 23, 27, 23, 26, 28, 22, 24, 25, 24, 27,
    26, 25, 26, 23, 26, 26, 23, 25, 28, 24, 29, 28, 22, 28, 25, 25, 25, 25, 25, 26, 22, 26, 25, 26, 28, 23, 27, 26, 23,
    26, 24, 25, 25, 26, 24, 26, 25, 25, 26, 24, 24, 26, 26, 24, 24, 26, 25, 24, 26, 21, 28, 26, 24, 21, 26, 27, 24, 24,
    28, 23, 25, 33, 20, 19, 28, 24, 26, 25, 25, 27, 25, 25, 25, 24, 23, 27, 25, 26, 22, 28, 25, 21, 28, 26, 24, 26, 25,
    26, 24, 22, 37, 18, 21, 25, 22, 25, 28, 25, 24, 25, 26, 25, 32, 20, 21, 24, 24, 27, 26, 26, 23, 25, 25, 26, 25, 26,
    24, 22, 21, 25, 26, 23, 28, 21, 22, 21, 25,
  ],
  deltas: [
    292, 288, 284, 280, 276, 270, 266, 262, 258, 256, 252, 248, 244, 240, 236, 232, 230, 226, 222, 220, 216, 212, 210,
    206, 204, 200, 198, 194, 192, 188, 186, 182, 180, 178, 174, 172, 170, 168, 164, 162, 160, 158, 154, 152, 150, 148,
    146, 144, 142, 140, 138, 136, 134, 132, 130, 128, 126, 124, 122, 120, 118, 116, 114, 112, 112, 110, 108, 106, 104,
    104, 102, 100, 98, 96, 96, 94, 92, 92, 90, 88, 88, 86, 84, 84, 82, 80, 80, 78, 78, 76, 74, 74, 72, 72, 70, 70, 68,
    68, 66, 66, 64, 64, 62, 62, 60, 60, 58, 58, 58, 56, 56, 54, 54, 52, 52, 52, 50, 50, 50, 48, 48, 46, 46, 46, 44, 44,
    44, 42, 42, 42, 40, 40, 40, 40, 38, 38, 38, 36, 36, 36, 36, 34, 34, 34, 34, 32, 32, 32, 32, 30, 30, 30, 30, 28, 28,
    28, 28, 28, 26, 26, 26, 26, 26, 24, 24, 24, 24, 24, 24, 22, 22, 22, 22, 22, 22, 20, 20, 20, 20, 20, 20, 18, 18, 18,
    18, 18, 18, 18, 18, 16, 16, 16, 16, 16, 16, 16, 16, 14, 14, 14, 14, 14, 14, 14, 14, 14, 12, 12, 12, 12, 12, 12, 12,
    12,
  ],
};
it('swallows recorded momentum that arrives at an uneven rate', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const computed = window.getComputedStyle;
  window.getComputedStyle = jest.fn().mockReturnValue({
    transitionProperty: 'transform',
    transitionDuration: '600ms',
    transitionDelay: '0ms',
  }) as unknown as typeof window.getComputedStyle;
  const { controller } = setup(0, 3);
  RECORDED_MOMENTUM.deltas.forEach((delta, index) => {
    wheel(delta);
    jest.advanceTimersByTime(RECORDED_MOMENTUM.gaps[index]!);
  });
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  window.getComputedStyle = computed;
});
it('steps as soon as the finger has travelled far enough, without waiting for release', () => {
  const { block, controller } = setup();
  touch(block, 'touchstart', 400);
  touch(block, 'touchmove', 380);
  touch(block, 'touchmove', 350);
  expect(controller.index).toBe(1);
  touch(block, 'touchend', 350);
  expect(controller.index).toBe(1);
});
function drag(target: Element, distance: number, step = 6): void {
  let position = 800;
  touch(target, 'touchstart', position);
  for (let moved = 0; moved < Math.abs(distance); moved += step) {
    position -= Math.sign(distance) * step;
    touch(target, 'touchmove', position);
    jest.advanceTimersByTime(25);
  }
  touch(target, 'touchend', position);
}
it('steps one slide per drag however far the finger travels', () => {
  const restore = animated();
  const { block, controller } = setup(0, 4);
  drag(block, 720);
  expect(controller.index).toBe(1);
  jest.advanceTimersByTime(1500);
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  drag(block, 720);
  jest.advanceTimersByTime(1500);
  expect(controller.index).toBe(2);
  restore();
});
it('does not carry the page out of the block in the drag that reached the last slide', () => {
  const restore = animated();
  const { block, controller } = setup(0, 2);
  drag(block, 720);
  jest.advanceTimersByTime(1500);
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  restore();
});
it('leaves the block with the next swipe once the last slide is showing', () => {
  const restore = animated();
  const { block, controller } = setup(0, 2);
  drag(block, 300);
  jest.advanceTimersByTime(1500);
  expect(controller.index).toBe(1);
  drag(block, 300);
  expect(y).toBeGreaterThan(0);
  expect(controller.index).toBe(1);
  restore();
});
it('turns a swipe made during an animation into the next step', () => {
  const restore = animated();
  const { block, controller } = setup();
  controller.requestStep(1);
  swipe(block, 120);
  expect(controller.index).toBe(1);
  expect(y).toBe(0);
  jest.advanceTimersByTime(1250);
  expect(controller.index).toBe(2);
  restore();
});
it('stops a finger-dragged page exactly where the block lines up instead of dragging it past', () => {
  const { block, controller } = setup(300);
  swipe(block, 500);
  expect(y).toBe(300);
  expect(controller.index).toBe(0);
  swipe(block, 120);
  expect(controller.index).toBe(1);
  expect(y).toBe(300);
});
it('catches a block that native scrolling carries past through a sample inside the tolerance', () => {
  const { controller } = setup(100);
  y = 98;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(100);
  fresh();
  wheel(40);
  expect(controller.index).toBe(1);
});
it('stops native touch momentum when it carries the page onto the block', () => {
  setup(100);
  const root = document.documentElement;
  touch(document.body, 'touchend', 0);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  expect(root.style.overflow).toBe('hidden');
  jest.advanceTimersByTime(50);
  expect(root.style.overflow).toBe('');
  settled();
  expect(y).toBe(100);
});
it('leaves page scrolling alone when no touch is carrying the page', () => {
  setup(100);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  expect(document.documentElement.style.overflow).toBe('');
});
it('holds a caught block against a finger that keeps dragging the page', () => {
  const { controller } = setup(100);
  touch(document.body, 'touchstart', 400);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  expect(y).toBe(100);
  y = 500;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(100);
  expect(controller.index).toBe(0);
});
it('stops the fling that starts when the finger lifts off a block it had caught', () => {
  setup(100);
  touch(document.body, 'touchstart', 400);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  y = 500;
  touch(document.body, 'touchend', 100);
  expect(document.documentElement.style.overflow).toBe('hidden');
  settled();
  expect(y).toBe(100);
  expect(document.documentElement.style.overflow).toBe('');
});
it('stops the fling at lift-off even when the held block is lined up at that moment', () => {
  setup(100);
  touch(document.body, 'touchstart', 400);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  expect(y).toBe(100);
  touch(document.body, 'touchend', 100);
  expect(document.documentElement.style.overflow).toBe('hidden');
  jest.advanceTimersByTime(50);
  expect(document.documentElement.style.overflow).toBe('');
});
it('lines the block back up when the halted fling still delivers a queued scroll after lift-off', () => {
  setup(100);
  touch(document.body, 'touchstart', 400);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  touch(document.body, 'touchend', 100);
  y = 148;
  window.dispatchEvent(new Event('scroll'));
  settled();
  expect(y).toBe(100);
  jest.advanceTimersByTime(400);
  y = 500;
  window.dispatchEvent(new Event('scroll'));
  expect(y).toBe(500);
});
it('leaves the fling alone when the finger lifts without having caught a block', () => {
  setup(2000);
  touch(document.body, 'touchstart', 400);
  touch(document.body, 'touchend', 100);
  expect(document.documentElement.style.overflow).toBe('');
});
it('lets go of a block once the finger is up and the page moves on without a fling to stop', () => {
  setup(100);
  touch(document.body, 'touchstart', 400);
  touch(document.body, 'touchend', 100);
  jest.advanceTimersByTime(4000);
  y = 60;
  window.dispatchEvent(new Event('scroll'));
  y = 130;
  window.dispatchEvent(new Event('scroll'));
  settled();
  y = 500;
  window.dispatchEvent(new Event('scroll'));
  expect(y).toBe(500);
});
it('parks the first slide while the block waits below and the last while it waits above', () => {
  const { controller } = setup(2000);
  controller.select(1);
  window.dispatchEvent(new Event('scroll'));
  expect(controller.index).toBe(0);
  y = 3000;
  window.dispatchEvent(new Event('scroll'));
  expect(controller.index).toBe(2);
});
it('never swaps the slide a reader has already seen when entering from below', () => {
  const { controller } = setup(1000);
  window.dispatchEvent(new Event('scroll'));
  // a keyboard page-down leaves the block mostly on screen, above the alignment point, never claimed
  y = 1300;
  window.dispatchEvent(new Event('scroll'));
  wheel(-40);
  wheel(-40);
  settled();
  expect(y).toBe(1000);
  expect(controller.index).toBe(0);
});
it('lines a block it owned back up after a rotation reflows the page', () => {
  const { controller, binding } = setup();
  wheel(40);
  expect(controller.index).toBe(1);
  binding.beginResize();
  y = 120;
  window.dispatchEvent(new Event('scroll'));
  binding.resize();
  expect(y).toBe(0);
  fresh();
  wheel(40);
  expect(controller.index).toBe(2);
});
it('leaves a block it did not own alone after a resize', () => {
  const { binding } = setup(500);
  binding.beginResize();
  y = 120;
  window.dispatchEvent(new Event('scroll'));
  binding.resize();
  expect(y).toBe(120);
});
it('keeps your place off screen once you have used the block', () => {
  const { controller } = setup();
  wheel(40);
  expect(controller.index).toBe(1);
  y = 3000;
  window.dispatchEvent(new Event('scroll'));
  expect(controller.index).toBe(1);
});
it('keeps a copy gesture in the copy after reaching the bottom', () => {
  const { block, controller } = setup();
  const copy = block.querySelector<HTMLElement>('.experience-tiles-overlay')!;
  Object.defineProperties(copy, { scrollHeight: { value: 600 }, clientHeight: { value: 200 } });
  copy.classList.add('experience-tiles-overlay--scrollable');
  copy.scrollTop = 380;
  wheel(80, copy);
  expect(copy.scrollTop).toBe(400);
  wheel(80, copy);
  expect(controller.index).toBe(0);
  expect(y).toBe(0);
  fresh();
  wheel(40, copy);
  expect(controller.index).toBe(1);
});
it('does not spend a swipe on copy that overflows by only a few pixels', () => {
  const { block, controller } = setup();
  const copy = block.querySelector<HTMLElement>('.experience-tiles-overlay')!;
  Object.defineProperties(copy, { scrollHeight: { value: 202 }, clientHeight: { value: 200 } });
  copy.classList.add('experience-tiles-overlay--scrollable');
  swipe(copy, 120);
  expect(controller.index).toBe(1);
});
it('carries the page itself when a touch swipe has nowhere left to go in the block', () => {
  const { block, controller } = setup(0, 2);
  controller.select(1);
  // the track suppresses native panning, so the last slide must hand the page scroll to JS, not drop it
  swipe(block, 120);
  expect(y).toBe(120);
  expect(controller.index).toBe(1);
});
it('snaps the next block into place from the release momentum', () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  const { block, controller } = setup(0, 2);
  const next = setup(900);
  controller.select(1);
  swipe(block, 700);
  expect(y).toBe(700);
  glided();
  expect(y).toBe(900);
  expect(next.controller.index).toBe(0);
});
it('releases a modal immediately instead of scrolling the page under it', () => {
  const { block } = setup(0, 2);
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  swipe(block, 120);
  expect(y).toBe(0);
  dialog.remove();
});
it('does not capture horizontal input, zoom, prevented events, single slides or editor', () => {
  const { block, controller } = setup();
  expect(wheel(10, block, { deltaX: 100 }).defaultPrevented).toBe(false);
  expect(wheel(40, block, { ctrlKey: true }).defaultPrevented).toBe(false);
  expect(controller.index).toBe(0);
  cleanups.reverse().forEach((clean) => clean());
  cleanups = [];
  document.body.replaceChildren();
  y = 0;
  setup(0, 1);
  expect(wheel(40).defaultPrevented).toBe(false);
  document.body.className = 'adobe-ue-edit';
  y = 0;
  setup();
  expect(wheel(40).defaultPrevented).toBe(false);
});
it('drops ownership after external scrolling and lets another instance acquire it', () => {
  const first = setup();
  const second = setup(1000);
  wheel(40);
  y = 950;
  window.dispatchEvent(new Event('scroll'));
  fresh();
  wheel(80);
  expect(y).toBe(1000);
  expect(second.controller.index).toBe(0);
  fresh();
  wheel(40);
  expect(second.controller.index).toBe(1);
  expect(first.controller.index).toBe(1);
});
it('does not release while animation is busy or retain a request for later', () => {
  const { controller } = setup(0, 2);
  controller.beginResize();
  wheel(80);
  fresh();
  wheel(80);
  expect(controller.index).toBe(0);
  controller.endResize();
  wheel(80);
  expect(controller.index).toBe(0);
  fresh();
  wheel(40);
  expect(controller.index).toBe(1);
});
it('releases when a modal opens and cleans all listeners when unregistered', () => {
  const { controller } = setup();
  wheel(40);
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  fresh();
  expect(wheel(40).defaultPrevented).toBe(false);
  expect(controller.index).toBe(1);
  cleanups.forEach((clean) => clean());
  cleanups = [];
  dialog.remove();
  y = 0;
  fresh();
  expect(wheel(40).defaultPrevented).toBe(false);
});
it('watches for modals only while it owns the page', () => {
  const observe = jest.spyOn(MutationObserver.prototype, 'observe');
  const disconnect = jest.spyOn(MutationObserver.prototype, 'disconnect');
  setup();
  expect(observe).not.toHaveBeenCalled();
  wheel(40);
  expect(observe).toHaveBeenCalledTimes(1);
  fresh();
  y = 950;
  window.dispatchEvent(new Event('scroll'));
  expect(disconnect).toHaveBeenCalled();
  observe.mockRestore();
  disconnect.mockRestore();
});
async function flushMutations(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  jest.advanceTimersByTime(20);
}
it('stops a settle when a menu opens elsewhere on the page', async () => {
  window.matchMedia = jest
    .fn()
    .mockReturnValue({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() });
  setup(200);
  wheel(40);
  jest.advanceTimersByTime(100);
  const parked = y;
  expect(parked).toBeGreaterThan(0);
  expect(parked).toBeLessThan(200);
  const dialog = document.createElement('dialog');
  dialog.open = true;
  document.body.append(dialog);
  await flushMutations();
  const stopped = y;
  jest.advanceTimersByTime(1000);
  expect(y).toBe(stopped);
  expect(y).toBeLessThan(200);
  dialog.remove();
});
it('ignores the blocks own class and style churn while it owns the page', async () => {
  const { block } = setup();
  wheel(40);
  const query = jest.spyOn(document, 'querySelector');
  const track = block.querySelector('.experience-tiles-track') as HTMLElement;
  track.classList.add('experience-tiles-slide--settling');
  track.style.setProperty('--experience-tiles-copy-height', '10px');
  block.setAttribute('aria-hidden', 'false');
  await flushMutations();
  expect(query).not.toHaveBeenCalled();
  query.mockRestore();
});
it('checks the page once per batch however many elements mutate outside the blocks', async () => {
  setup();
  wheel(40);
  const query = jest.spyOn(document, 'querySelector');
  const other = document.createElement('div');
  document.body.append(other);
  for (let index = 0; index < 10; index += 1) other.className = `menu-${index}`;
  await flushMutations();
  expect(query).toHaveBeenCalledTimes(1);
  query.mockRestore();
  other.remove();
});
it('does not query the document for wheel input far from any block', () => {
  setup(3000);
  const query = jest.spyOn(document, 'querySelector');
  expect(wheel(40).defaultPrevented).toBe(false);
  expect(query).not.toHaveBeenCalled();
  query.mockRestore();
});
it('snaps a misaligned block to the top without changing the slide', () => {
  const { block, controller, binding } = setup(100);
  expect(binding.isAligned()).toBe(false);
  binding.snap();
  settled();
  expect(y).toBe(100);
  expect(binding.isAligned()).toBe(true);
  expect(controller.index).toBe(0);
  expect(block.isConnected).toBe(true);
});
