import { applyBlockIdentity } from '@/utils/block-identity';
import { isUniversalEditor } from '@/utils/env';
import { isEnabled, textOf } from '@/utils/link';

const BLOCK = 'highlight-slider';
const ITEM_MODEL = 'highlight-slider-item';
const HIDDEN = `${BLOCK}-hidden`;
const CONTENT_ROWS = 7;
const CARD_LIMIT = 10;
// arrows glide card to card on a quartic ease-out (quick start, long gentle landing), as in the animation
// reference
const SLIDE_MS = 1000;
// A released swipe (or the browser's snap, taken over) glides onto its card from the track's actual position
// and speed, slowing steadily to rest right on the card - never past it. It runs as long as that speed allows
// (a cubic that starts at speed v and covers d can last up to 3d/v without overshooting), capped at
// SETTLE_MAX_MS; from (near) rest it eases in and out over SETTLE_REST_MS instead
const SETTLE_MAX_MS = 1100;
const SETTLE_REST_MS = 600;
// below this speed (px/ms) a settle starts from rest
const REST_SPEED = 0.05;
// a release keeps going for about this long at its speed (macOS trackpad momentum loses ~8% a frame),
// which projects where it would land; a mouse throw uses the same model
const MOMENTUM_TAU_MS = 200;
// share of a card a released swipe must cover to commit to the next one
const COMMIT_RATIO = 0.1;
const DRAG_START_PX = 4;
// Trackpad and wheel follow Swiper's `freeMode: { sticky: true }` mousewheel handling (swiper
// src/modules/mousewheel/mousewheel.ts): horizontal deltas move the track 1:1 (momentum included) with native
// scrolling and snapping off. Of the last WHEEL_LOG_SIZE events, a run inside WHEEL_LOG_MS that has shrunk to
// WHEEL_FADED_PX marks fading momentum: the track snaps to the closest card at once, leaning WHEEL_LEAN of a card
// toward the swipe's direction, and the rest of that momentum (same way, no larger, within WHEEL_TAIL_MS) is
// dropped. Otherwise WHEEL_IDLE_MS without events snaps it to the closest card
const WHEEL_LOG_SIZE = 15;
const WHEEL_LOG_MS = 500;
const WHEEL_FADED_PX = 6;
const WHEEL_LEAN = 0.2;
const WHEEL_TAIL_MS = 500;
const WHEEL_IDLE_MS = 300;
// deltas below this (a trackpad's single ~1.86px quantum, mostly the crawl at the end of its momentum) are
// dropped: they don't move the track, count towards the snap or hold it off
const WHEEL_MIN_DELTA_PX = 3;
// Swiper normalises line- and page-based wheel deltas with these
const WHEEL_LINE_PX = 40;
const WHEEL_PAGE_PX = 800;
// Smoothing on top of Swiper: wheel deltas arrive off the frame clock in ~2px quanta, so applying each at once
// steps the track unevenly; instead they move a goal the track closes WHEEL_FOLLOW of each frame (2-3 frames of
// lag). The snap then starts at the track's own speed rather than from a standstill, so there is no dip
const WHEEL_FOLLOW = 0.4;
const FRAME_MS = 16;
const STAGGER_S = 0.08;
// longest entrance transition on a card (transform, 1s in the CSS)
const REVEAL_MS = 1000;
// how far (as a share of the card) the photo drifts against the scroll: vertically with the page,
// sideways with the track, so it feels set deeper than its frame
const DRIFT_Y = 0.11;
const DRIFT_X = -0.05;

const CHEVRON_PREV =
  '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false"><path d="M19.71 4C15.98 7.16 12.47 10.56 9 14c1.79 1.78 3.59 3.56 5.44 5.27 1.52 1.41 3.69 3.42 5.27 4.73C16.71 20.46 11 14 11 14s7.21-8.24 8.71-10Z" fill="currentColor"/></svg>';
const CHEVRON_NEXT =
  '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false"><path d="M8.29 4c3.73 3.16 7.24 6.56 10.71 10-1.79 1.78-3.59 3.56-5.44 5.27-1.52 1.41-3.69 3.42-5.27 4.73C11.29 20.46 17 14 17 14S9.79 5.76 8.29 4Z" fill="currentColor"/></svg>';

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// in the editor every item row carries the item model; outside it the multi-cell shape gives a card away
function isCardRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === ITEM_MODEL;
  return row.children.length >= 2 || !!row.querySelector('picture, img');
}

/** Walks past the wrapper divs to the element that directly holds the authored content. */
function resolveField(row: HTMLElement): HTMLElement {
  let field = row;
  while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
    field = field.firstElementChild as HTMLElement;
  }
  return field;
}

/** Turns `element` into a heading: a real one on the live site, an ARIA one in the editor so inline editing survives. */
function toHeading(element: HTMLElement, level: number, className: string): HTMLElement {
  if (isUniversalEditor()) {
    element.classList.add(className);
    element.setAttribute('role', 'heading');
    element.setAttribute('aria-level', String(level));
    return element;
  }
  // a richtext field wraps its text in a single <p>; its children (line breaks included) become the heading
  const source =
    element.children.length === 1 && element.firstElementChild?.tagName === 'P' ? element.firstElementChild : element;
  const heading = document.createElement(`h${level}`);
  heading.className = className;
  heading.append(...source.childNodes);
  element.replaceWith(heading);
  return heading;
}

function decorateIntro(eyebrowRow?: HTMLElement, titleRow?: HTMLElement, listRow?: HTMLElement): HTMLElement {
  const intro = document.createElement('div');
  intro.className = `${BLOCK}-intro`;

  if (eyebrowRow && textOf(eyebrowRow)) {
    resolveField(eyebrowRow).classList.add(`${BLOCK}-eyebrow`);
    intro.append(eyebrowRow);
  } else eyebrowRow?.classList.add(HIDDEN);

  if (titleRow && (textOf(titleRow) || isUniversalEditor())) {
    toHeading(resolveField(titleRow), 2, `${BLOCK}-title`);
    intro.append(titleRow);
  } else titleRow?.classList.add(HIDDEN);

  if (listRow && (textOf(listRow) || isUniversalEditor())) {
    resolveField(listRow).classList.add(`${BLOCK}-list`);
    intro.append(listRow);
  } else listRow?.classList.add(HIDDEN);

  return intro;
}

/** Keeps a utility link only when it has both a URL and an authored label (an unlabelled link shows its URL). */
function decorateLink(linkRow?: HTMLElement, newTabRow?: HTMLElement): HTMLElement | null {
  newTabRow?.classList.add(HIDDEN);
  const anchor = linkRow?.querySelector<HTMLAnchorElement>('a[href]');
  const label = textOf(anchor);
  const href = anchor?.getAttribute('href')?.trim();
  if (!linkRow || !anchor || !label || !href || label === href || label === anchor.href) {
    linkRow?.classList.add(HIDDEN);
    return null;
  }
  const opensNewTab = isEnabled(newTabRow ? resolveField(newTabRow) : null);
  anchor.className = `${BLOCK}-link`;
  anchor.dataset.testid = `${BLOCK}-link`;
  anchor.removeAttribute('title');
  anchor.target = opensNewTab ? '_blank' : '_self';
  if (opensNewTab) anchor.rel = 'noopener noreferrer';
  else anchor.removeAttribute('rel');
  linkRow.classList.add(`${BLOCK}-link-row`);
  return linkRow;
}

// cells are identified by what they hold, since a field left empty may drop its cell entirely
function decorateCard(row: HTMLElement, index: number): void {
  row.classList.add(`${BLOCK}-card`);
  row.setAttribute('role', 'listitem');
  row.style.transitionDelay = `${index * STAGGER_S}s`;

  const cells = [...row.children] as HTMLElement[];
  let media = cells.find((cell) => cell.querySelector('picture, img'));
  const texts = cells.filter((cell) => cell !== media);
  const pick = (property: string, fallback?: HTMLElement): HTMLElement | undefined =>
    texts.find(
      (cell) => cell.matches(`[data-aue-prop="${property}"]`) || cell.querySelector(`[data-aue-prop="${property}"]`),
    ) ?? fallback;
  const titleCell = pick('cardTitle', texts[0]);
  const descriptionCell = pick(
    'cardDescription',
    texts.find((cell) => cell !== titleCell),
  );

  if (!media) {
    media = document.createElement('div');
    row.prepend(media);
  }
  media.classList.add(`${BLOCK}-card-media`);
  const img = media.querySelector('img');
  if (img) {
    img.loading = index < 2 ? 'eager' : 'lazy';
    img.decoding = 'async';
  }

  const text = document.createElement('div');
  text.className = `${BLOCK}-card-text`;
  if (titleCell && (textOf(titleCell) || isUniversalEditor())) {
    text.append(titleCell);
    toHeading(resolveField(titleCell), 3, `${BLOCK}-card-title`);
  } else titleCell?.classList.add(HIDDEN);
  if (descriptionCell && (textOf(descriptionCell) || isUniversalEditor())) {
    resolveField(descriptionCell).classList.add(`${BLOCK}-card-description`);
    text.append(descriptionCell);
  } else descriptionCell?.classList.add(HIDDEN);
  row.append(text);
}

function createArrow(direction: 'previous' | 'next'): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${BLOCK}-arrow ${BLOCK}-arrow-${direction}`;
  button.setAttribute('aria-label', direction === 'next' ? 'Next highlight' : 'Previous highlight');
  button.dataset.testid = `${BLOCK}-${direction}`;
  button.innerHTML = direction === 'next' ? CHEVRON_NEXT : CHEVRON_PREV;
  return button;
}

const easeOutQuart = (t: number): number => 1 - (1 - t) ** 4;

const direction = (track: HTMLElement): number => (getComputedStyle(track).direction === 'rtl' ? -1 : 1);

/**
 * Logical scroll position at which `card` sits at the track's start edge (scroll padding included).
 * Measured from the layout box (the track is the cards' offset parent), so the entrance transform doesn't skew it.
 */
function cardOffset(track: HTMLElement, card: HTMLElement): number {
  const max = Math.max(0, track.scrollWidth - track.clientWidth);
  const padding = parseFloat(getComputedStyle(track).scrollPaddingInlineStart) || 0;
  const edge = direction(track) > 0 ? card.offsetLeft : track.scrollWidth - card.offsetLeft - card.offsetWidth;
  return Math.min(max, Math.max(0, Math.round(edge - padding)));
}

/**
 * Arrows, keys and mouse drags move the track with a scripted glide; touch and trackpads keep native
 * scrolling, which the CSS scroll snapping lands on a card. Positions are logical: 0 at the start edge.
 */
function setupSlider(stage: HTMLElement, track: HTMLElement, cards: HTMLElement[]): void {
  const prev = createArrow('previous');
  const next = createArrow('next');
  stage.append(prev, next);

  const position = (): number => direction(track) * track.scrollLeft;
  const setPosition = (logical: number): void => {
    track.scrollLeft = direction(track) * logical;
  };
  const scrollable = (): boolean => track.scrollWidth - track.clientWidth > 1;
  const snapPoints = (): number[] => [...new Set(cards.map((card) => cardOffset(track, card)))].sort((a, b) => a - b);
  const nearest = (to: number): number =>
    snapPoints().reduce((best, point) => (Math.abs(point - to) < Math.abs(best - to) ? point : best), 0);

  let frame = 0;
  let target: number | null = null;

  const stop = (): void => {
    cancelAnimationFrame(frame);
    target = null;
    track.classList.remove('is-gliding');
  };

  /**
   * Scripted glide to `to`. With a `velocity` (logical px/ms) heading that way it starts at that speed and
   * decelerates evenly to rest (a cubic Hermite), so a released swipe flows straight into its settle; otherwise
   * it runs `ease` over `ms`. Scroll snapping would fight the per-frame writes, so CSS pauses it meanwhile.
   */
  /**
   * Scripted move to `to`: over `ms` on `ease`, or - with `velocity` (logical px/ms) - as a settle that starts
   * at that speed. Scroll snapping would fight the per-frame writes, so CSS pauses it (and cancels the
   * browser's own snap animation) meanwhile.
   */
  const glide = (to: number, ms: number, velocity: number | null = null, ease = easeOutQuart): void => {
    // snapping stays paused while the position is read and the next glide begins, or it would jump the track
    track.classList.add('is-gliding');
    cancelAnimationFrame(frame);
    if ((Math.abs(to - position()) < 1 && !velocity) || reducedMotion()) {
      setPosition(to);
      stop();
      return;
    }
    target = to;

    // cubic Hermite from (from, speed) to (to, 0): with speed·ms ≤ 3·distance it never passes the card
    const settleCurve = (from: number, speed: number) => {
      const distance = to - from;
      const launch = Math.sign(speed) === Math.sign(distance) && Math.abs(speed) > REST_SPEED ? speed : 0;
      const duration = launch
        ? Math.max(FRAME_MS, Math.min(SETTLE_MAX_MS, (3 * Math.abs(distance)) / Math.abs(launch)))
        : SETTLE_REST_MS;
      return {
        ms: duration,
        at: (s: number): number =>
          from + distance * (3 * s ** 2 - 2 * s ** 3) + duration * launch * (s ** 3 - 2 * s ** 2 + s),
      };
    };

    const from = position();
    const curve = velocity === null ? null : settleCurve(from, velocity);
    const distance = to - from;
    // timed on the frame clock alone: the first frame counts as one frame in, so motion (and any handed-over
    // speed) carries on evenly from the frame before
    let begin: number | null = null;
    const tick = (now: number): void => {
      begin ??= now - FRAME_MS;
      const elapsed = now - begin;
      const progress = Math.min(1, elapsed / (curve ? curve.ms : ms));
      let x = to;
      if (progress < 1) x = curve ? curve.at(progress) : from + distance * ease(progress);
      setPosition(x);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else stop();
    };
    frame = requestAnimationFrame(tick);
  };

  // the arrows follow the destination while a glide is in flight, so they settle before the cards do
  const sync = (at = target ?? position()): void => {
    const points = snapPoints();
    const atStart = at <= (points[0] ?? 0) + 1;
    const atEnd = !scrollable() || at >= (points.at(-1) ?? 0) - 1;
    [
      [prev, atStart, next],
      [next, atEnd, prev],
    ].forEach(([button, off, other]) => {
      const arrow = button as HTMLButtonElement;
      // a focused arrow that is about to vanish hands focus to its partner instead of dropping it to <body>
      if (off && document.activeElement === arrow && !(other as HTMLButtonElement).disabled) {
        (other as HTMLButtonElement).focus();
      }
      arrow.disabled = off as boolean;
    });
  };

  const goTo = (to: number, ms = SLIDE_MS): void => {
    glide(to, ms);
    sync(to);
  };

  /** Card a swipe released at `landing` settles on: it commits forward once COMMIT_RATIO of a card is covered. */
  const settleTarget = (landing: number, moved: number): number => {
    const points = snapPoints();
    const clamped = Math.min(points.at(-1) ?? 0, Math.max(points[0] ?? 0, landing));
    const upper = points.find((point) => point >= clamped) ?? points.at(-1) ?? 0;
    const lower = [...points].reverse().find((point) => point <= clamped) ?? points[0] ?? 0;
    if (upper === lower) return upper;
    const span = upper - lower;
    if (moved > 0) return clamped - lower > span * COMMIT_RATIO ? upper : lower;
    if (moved < 0) return upper - clamped > span * COMMIT_RATIO ? lower : upper;
    return nearest(clamped);
  };

  /** Settles a released swipe from its own speed. */
  const release = (moved: number, velocity: number): void => {
    const to = settleTarget(position() + velocity * MOMENTUM_TAU_MS, moved);
    glide(to, 0, velocity);
    sync(to);
  };

  // rapid clicks stack onto the card already being glided to, not the mid-glide position
  const step = (forward: number): void => {
    const base = target ?? position();
    const points = snapPoints();
    const to =
      forward > 0
        ? (points.find((point) => point > base + 1) ?? points.at(-1) ?? base)
        : ([...points].reverse().find((point) => point < base - 1) ?? points[0] ?? base);
    goTo(to);
  };

  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  track.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step((event.key === 'ArrowRight' ? 1 : -1) * direction(track));
  });

  let scrollFrame = 0;
  track.addEventListener(
    'scroll',
    () => {
      cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(() => {
        if (target === null) sync();
      });
    },
    { passive: true },
  );

  // Trackpad / wheel, after Swiper's freeMode + sticky mousewheel handling
  type WheelRecord = { time: number; delta: number; direction: number };
  let wheelLog: WheelRecord[] = [];
  let lastBeforeSnap: WheelRecord | null = null;
  let idle = 0;
  // where the wheel has moved the track to, which the rendered position follows a frame or two behind
  let wheelGoal: number | null = null;
  let wheelFrame = 0;
  let wheelSpeed = 0;
  let wheelLastFrame = 0;

  const followWheel = (now: number): void => {
    // an arrow's glide or a mouse drag has taken the track over
    if (wheelGoal === null || target !== null || track.classList.contains('is-dragging')) {
      wheelGoal = null;
      wheelFrame = 0;
      return;
    }
    const from = position();
    const to = Math.abs(wheelGoal - from) < 0.5 ? wheelGoal : from + (wheelGoal - from) * WHEEL_FOLLOW;
    setPosition(to);
    const elapsed = now - wheelLastFrame;
    wheelSpeed = elapsed > 0 && elapsed < 100 ? (position() - from) / elapsed : 0;
    wheelLastFrame = now;
    wheelFrame = to === wheelGoal ? 0 : requestAnimationFrame(followWheel);
  };

  /** Swiper's `slideToClosest(speed, …, threshold)`: the next card once `threshold` of the way to it. */
  const snapToClosest = (threshold: number): void => {
    // decided on where the swipe has taken the track; the glide starts from where it is drawn, at its speed
    const at = wheelGoal ?? position();
    cancelAnimationFrame(wheelFrame);
    wheelFrame = 0;
    wheelGoal = null;
    const points = snapPoints();
    const lower = [...points].reverse().find((point) => point <= at) ?? points[0] ?? 0;
    const upper = points.find((point) => point > lower) ?? lower;
    const to = upper > lower && at - lower > (upper - lower) * threshold ? upper : lower;
    // the glide pauses snapping before the wheel lets go of it, or snapping would jump the track
    glide(to, 0, wheelSpeed);
    sync(to);
    track.classList.remove('is-wheeling');
  };

  track.addEventListener(
    'wheel',
    (event) => {
      if (!scrollable() || isUniversalEditor()) return;
      let unit = 1;
      if (event.deltaMode === 1) unit = WHEEL_LINE_PX;
      else if (event.deltaMode === 2) unit = WHEEL_PAGE_PX;
      // Shift + vertical wheel is the mouse convention for scrolling sideways
      const shifted = event.shiftKey && !event.deltaX;
      const dx = (shifted ? event.deltaY : event.deltaX) * unit;
      const dy = (shifted ? 0 : event.deltaY) * unit;
      // forceToAxis: a mostly vertical wheel belongs to the page
      if (!dx || Math.abs(dx) <= Math.abs(dy)) return;
      event.preventDefault();

      const forward = dx * direction(track);
      const record: WheelRecord = { time: event.timeStamp, delta: Math.abs(forward), direction: Math.sign(forward) };
      if (record.delta < WHEEL_MIN_DELTA_PX) return;
      // the momentum left over after a snap: same way, no larger, shortly after
      if (
        lastBeforeSnap &&
        record.time < lastBeforeSnap.time + WHEEL_TAIL_MS &&
        record.delta <= lastBeforeSnap.delta &&
        record.direction === lastBeforeSnap.direction
      ) {
        return;
      }
      lastBeforeSnap = null;

      // a new swipe takes over from a glide in flight; snapping stays paused so the track can't jump
      track.classList.add('is-wheeling');
      if (target !== null) stop();
      const points = snapPoints();
      wheelGoal = Math.min(points.at(-1) ?? 0, Math.max(0, (wheelGoal ?? position()) + forward));
      if (!wheelFrame) {
        wheelLastFrame = performance.now();
        wheelFrame = requestAnimationFrame(followWheel);
      }

      window.clearTimeout(idle);
      idle = 0;
      if (wheelLog.length >= WHEEL_LOG_SIZE) wheelLog.shift();
      const previous = wheelLog.at(-1);
      const first = wheelLog[0];
      wheelLog.push(record);
      if (previous && (record.delta > previous.delta || record.direction !== previous.direction)) {
        // a growing or reversed delta means the fingers are moving again
        wheelLog = [];
      } else if (
        wheelLog.length >= WHEEL_LOG_SIZE &&
        first &&
        record.time - first.time < WHEEL_LOG_MS &&
        first.delta - record.delta >= 1 &&
        record.delta <= WHEEL_FADED_PX
      ) {
        lastBeforeSnap = record;
        wheelLog = [];
        snapToClosest(record.direction > 0 ? WHEEL_LEAN : 1 - WHEEL_LEAN);
        return;
      }
      idle = window.setTimeout(() => {
        lastBeforeSnap = record;
        wheelLog = [];
        snapToClosest(0.5);
      }, WHEEL_IDLE_MS);
    },
    { passive: false },
  );

  // mouse drag; touch keeps native scrolling
  let drag: {
    id: number;
    x: number;
    from: number;
    lastX: number;
    lastT: number;
    speed: number;
    moved: boolean;
  } | null = null;
  let suppressClick = false;
  track.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !scrollable() || isUniversalEditor()) return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      from: position(),
      lastX: event.clientX,
      lastT: event.timeStamp,
      speed: 0,
      moved: false,
    };
  });
  track.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_START_PX) return;
      drag.moved = true;
      track.classList.add('is-dragging');
      stop();
      drag.from = position();
      drag.x = event.clientX;
      track.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    // a smoothed pointer speed (px/ms), so one jittery sample can't decide the throw
    const elapsed = Math.max(1, event.timeStamp - drag.lastT);
    drag.speed = 0.8 * drag.speed + 0.2 * ((event.clientX - drag.lastX) / elapsed);
    drag.lastX = event.clientX;
    drag.lastT = event.timeStamp;
    setPosition(drag.from - direction(track) * (event.clientX - drag.x));
  });
  const endDrag = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, speed, from } = drag;
    drag = null;
    if (!moved) return;
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    release(position() - from, -direction(track) * speed);
    track.classList.remove('is-dragging');
    // the click that ends a drag must not follow a link under the pointer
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
  // stops the browser's native image drag from hijacking a mouse swipe
  track.addEventListener('dragstart', (event) => event.preventDefault());

  // selecting a card in the editor rail brings it to the start of the track
  stage.addEventListener('aue:ui-select', (event) => {
    const card = cards.find((item) => event.target instanceof Node && item.contains(event.target));
    if (card) goTo(cardOffset(track, card));
  });

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => sync()).observe(track);
  else window.addEventListener('resize', () => sync());
  sync();
}

/** Drifts each card's photo against the page scroll and the track scroll while the block is on screen. */
function setupParallax(block: HTMLElement, track: HTMLElement, cards: HTMLElement[]): void {
  const images = cards
    .map((card) => card.querySelector<HTMLElement>(`.${BLOCK}-card-media img`))
    .filter((img): img is HTMLElement => !!img);
  if (!images.length || !('IntersectionObserver' in window)) return;

  block.classList.add(`${BLOCK}-parallax`);
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const viewHeight = window.innerHeight;
    const trackRect = track.getBoundingClientRect();
    images.forEach((img) => {
      const rect = img.parentElement!.getBoundingClientRect();
      if (!rect.width) return;
      const clamp = (value: number): number => Math.max(-1, Math.min(1, value));
      const y = clamp((rect.top + rect.height / 2 - viewHeight / 2) / (viewHeight / 2 + rect.height / 2));
      const x = clamp(
        (rect.left + rect.width / 2 - (trackRect.left + trackRect.width / 2)) / (trackRect.width / 2 + rect.width / 2),
      );
      img.style.setProperty('--highlight-slider-drift-x', `${(x * rect.width * DRIFT_X).toFixed(1)}px`);
      img.style.setProperty('--highlight-slider-drift-y', `${(y * rect.height * DRIFT_Y).toFixed(1)}px`);
    });
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  let listening = false;
  new IntersectionObserver(([entry]) => {
    const visible = !!entry?.isIntersecting;
    if (visible === listening) return;
    listening = visible;
    const method = visible ? 'addEventListener' : 'removeEventListener';
    window[method]('scroll', schedule, { passive: true } as AddEventListenerOptions);
    window[method]('resize', schedule);
    track[method]('scroll', schedule, { passive: true } as AddEventListenerOptions);
    if (visible) schedule();
  }).observe(block);
}

/** Slides the cards in, one after another, the first time the block scrolls into view. */
function setupReveal(block: HTMLElement, cards: HTMLElement[]): void {
  if (!('IntersectionObserver' in window)) return;
  block.classList.add(`${BLOCK}-animate`);
  // snapping is held off until the cards land: snap areas follow the entrance transform, so the track
  // would otherwise jump to the shifted first card and drift back with it
  const settle = (): void => block.classList.add(`${BLOCK}-revealed`);
  const last = cards.at(-1);
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      block.classList.add(`${BLOCK}-visible`);
      observer.disconnect();
      if (!last) return settle();
      last.addEventListener('transitionend', (event) => {
        if (event.target === last && event.propertyName === 'transform') settle();
      });
      // fallback for a transition that never fires (e.g. the card is display: none)
      window.setTimeout(settle, (REVEAL_MS + cards.length * STAGGER_S * 1000) * 1.2);
    },
    { threshold: 0.25 },
  );
  observer.observe(block);
}

/** Readable text of an element whose line breaks are `<br>`s, which `textContent` would glue together. */
function spokenText(element: Element | null): string {
  if (!element) return '';
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  return textOf(copy).replace(/\s+/g, ' ');
}

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(`:scope > .${BLOCK}-intro`)) return;

  const rows = [...block.children] as HTMLElement[];
  const cardRows = rows.filter(isCardRow);
  const [eyebrowRow, titleRow, listRow, primaryRow, primaryTabRow, secondaryRow, secondaryTabRow] = applyBlockIdentity(
    block,
    rows.filter((row) => !cardRows.includes(row)),
    { contentRows: CONTENT_ROWS, hiddenClass: HIDDEN },
  );
  block.dataset.testid = BLOCK;

  const intro = decorateIntro(eyebrowRow, titleRow, listRow);
  const links = [decorateLink(primaryRow, primaryTabRow), decorateLink(secondaryRow, secondaryTabRow)].filter(
    (link): link is HTMLElement => !!link,
  );
  if (links.length) {
    const linkList = document.createElement('div');
    linkList.className = `${BLOCK}-links`;
    links.forEach((link, index) => {
      if (index) {
        const divider = document.createElement('span');
        divider.className = `${BLOCK}-divider`;
        divider.setAttribute('aria-hidden', 'true');
        linkList.append(divider);
      }
      linkList.append(link);
    });
    intro.append(linkList);
  }

  const cards = cardRows.slice(0, CARD_LIMIT);
  // extras stay in the DOM so the editor still lists them in the content tree
  cardRows.slice(CARD_LIMIT).forEach((row) => row.classList.add(HIDDEN));
  cards.forEach(decorateCard);

  const track = document.createElement('div');
  track.className = `${BLOCK}-track`;
  track.setAttribute('role', 'list');
  track.tabIndex = 0;
  track.append(...cards);

  const stage = document.createElement('div');
  stage.className = `${BLOCK}-stage`;
  stage.setAttribute('role', 'region');
  stage.setAttribute('aria-roledescription', 'carousel');
  stage.setAttribute('aria-label', spokenText(intro.querySelector(`.${BLOCK}-title`)) || 'Highlights');
  stage.append(track);

  block.append(intro, stage);

  if (cards.length) setupSlider(stage, track, cards);

  if (isUniversalEditor()) return;
  // hidden rows only exist for the editor's content tree
  block.querySelectorAll(`.${HIDDEN}`).forEach((element) => element.remove());
  if (reducedMotion()) return;
  setupReveal(block, cards);
  setupParallax(block, track, cards);
}
