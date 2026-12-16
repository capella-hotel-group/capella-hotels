// src/blocks/hero-video/hero-video.ts
import { isUniversalEditor } from '@/utils/env';
import { emitHeroImpression, emitItemSelect, emitMediaError } from './lib/analytics';
import { AutoAdvance } from './lib/auto-advance';
import { CursorController } from './lib/cursor-controller';
import { runIntro, shouldSkipIntro, skipIntro } from './lib/intro';
import { MediaManager, PORTRAIT_QUERY } from './lib/media-manager';
import { applyMediaAlt, applyMediaLink } from './lib/media-link';
import { resolveActiveMode } from './lib/mode';
import { parseConfig, parseItems } from './lib/parse';
import { SelectorUI } from './lib/selector-ui';
import { initSoftNav } from './lib/soft-nav';
import type { HeroVideoConfig, HeroVideoElement, HeroVideoItem, HeroVideoState, IntroElements } from './lib/types';
import { TOGGLE_INDICATOR_SHIFT } from './lib/types';

// Set to false to disable the circle that follows the mouse over the hero.
const CURSOR_FOLLOW_ENABLED = false;

// ── DOM builder ───────────────────────────────────────────────────────────────

function buildToggle(
  config: HeroVideoConfig,
  isAuthoring: boolean,
): {
  toggleWrapper: HTMLElement;
  destLink: HTMLAnchorElement;
  expLink: HTMLAnchorElement;
} {
  const isExperience =
    resolveActiveMode(window.location.pathname, config.destinationHref, config.experienceHref, config.activeMode) ===
    'experiences';

  const toggleWrapper = document.createElement('div');
  toggleWrapper.className = 'hero-video-toggle';

  const inner = document.createElement('div');
  inner.className = 'mode-toggle-inner';
  inner.setAttribute('role', 'group');
  inner.setAttribute('aria-label', 'Site mode');
  // Persisted so soft-nav can recompute active state without re-reading the (detached) source row.
  inner.dataset.destinationHref = config.destinationHref;
  inner.dataset.experienceHref = config.experienceHref;
  if (config.activeMode) inner.dataset.activeMode = config.activeMode;

  const destLink = document.createElement('a');
  destLink.href = config.destinationHref;
  destLink.className = `mode-toggle-btn mode-toggle-btn--dest${!isExperience ? ' mode-toggle-btn--active' : ''}`;
  destLink.textContent = config.destinationLabel;
  if (!isExperience) destLink.setAttribute('aria-current', 'page');

  const track = document.createElement('div');
  track.className = 'mode-toggle-track';
  track.setAttribute('role', 'button');
  track.setAttribute('tabindex', '0');
  track.setAttribute('aria-label', 'Toggle site mode');
  const indicator = document.createElement('div');
  indicator.className = 'mode-toggle-indicator';
  indicator.style.setProperty('--toggle-indicator-x', isExperience ? TOGGLE_INDICATOR_SHIFT : '0px');
  track.append(indicator);

  const expLink = document.createElement('a');
  expLink.href = config.experienceHref;
  expLink.className = `mode-toggle-btn mode-toggle-btn--exp${isExperience ? ' mode-toggle-btn--active' : ''}`;
  expLink.textContent = config.experienceLabel;
  if (isExperience) expLink.setAttribute('aria-current', 'page');

  // Clicking/pressing the track switches to whichever side isn't active, reusing the same link
  // (and its soft-nav click handler) so behavior stays in sync with the labels.
  const toggleViaTrack = (): void => {
    const target = expLink.classList.contains('mode-toggle-btn--active') ? destLink : expLink;
    target.click();
  };
  if (isAuthoring) {
    [destLink, expLink].forEach((link) => {
      link.addEventListener('click', (event) => event.preventDefault());
    });
  } else {
    track.addEventListener('click', toggleViaTrack);
    track.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleViaTrack();
      }
    });
  }

  inner.append(destLink, track, expLink);
  toggleWrapper.append(inner);

  return { toggleWrapper, destLink, expLink };
}

function buildDOM(
  config: HeroVideoConfig,
  isAuthoring: boolean,
  ownsPageHeading: boolean,
): {
  root: DocumentFragment;
  headingEl: HTMLHeadingElement | null;
  mediaEl: HTMLElement;
  mediaLinkEl: HTMLAnchorElement;
  statusEl: HTMLElement;
  posterEl: HTMLElement;
  videoA: HTMLVideoElement;
  videoB: HTMLVideoElement;
  overlayEl: HTMLElement;
  introPhraseEl: HTMLElement;
  phrasePrefixEl: HTMLElement;
  phraseSuffixEl: HTMLElement;
  prefixEl: HTMLElement;
  suffixEl: HTMLElement;
  itemListEl: HTMLUListElement;
  itemsViewportEl: HTMLElement;
  controlsEl: HTMLElement;
  soundBtn: HTMLButtonElement;
  cursorEl: HTMLElement;
  destLink: HTMLAnchorElement;
  expLink: HTMLAnchorElement;
} {
  const fragment = document.createDocumentFragment();

  // ── Media layer ──────────────────────────────────────────────────────────
  const mediaEl = document.createElement('div');
  mediaEl.className = 'hero-video-media';

  const posterEl = document.createElement('div');
  posterEl.className = 'hero-video-poster';
  // Named per active item by applyMediaAlt(); decorative until then.
  posterEl.setAttribute('aria-hidden', 'true');

  const videoA = document.createElement('video');
  videoA.className = 'hero-video-video hero-video-video--a';
  videoA.muted = true;
  // The `muted` and `autoplay` HTML attributes (not just the JS properties) are what Chrome's
  // autoplay policy inspects to classify a video as autoplay-safe. Without them, muted playback
  // started from an async context (e.g. after a soft-nav fetch) can be blocked until a gesture.
  videoA.setAttribute('muted', '');
  videoA.setAttribute('autoplay', '');
  videoA.playsInline = true;
  videoA.setAttribute('aria-hidden', 'true');

  const videoB = document.createElement('video');
  videoB.className = 'hero-video-video hero-video-video--b';
  videoB.muted = true;
  videoB.setAttribute('muted', '');
  videoB.setAttribute('autoplay', '');
  videoB.playsInline = true;
  videoB.setAttribute('aria-hidden', 'true');

  mediaEl.append(posterEl, videoA, videoB);

  // Full-bleed link; inert until the intro finishes. Selector/overlay are pointer-events: none, so
  // only their interactive children (items, suffix, toggle) block clicks from reaching it. Appended
  // after the selector (not here) so keyboard order reaches the destination list first.
  const mediaLinkEl = document.createElement('a');
  mediaLinkEl.className = 'hero-video-media-link';
  mediaLinkEl.tabIndex = -1;

  // Announces user-initiated destination changes to screen readers.
  const statusEl = document.createElement('div');
  statusEl.className = 'hero-video-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');

  // ── Contrast overlay ──────────────────────────────────────────────────────
  const overlayEl = document.createElement('div');
  overlayEl.className = 'hero-video-overlay';
  overlayEl.setAttribute('aria-hidden', 'true');
  if (!config.showOverlay) {
    overlayEl.classList.add('hero-video-overlay--hidden');
  }

  // ── Intro phrase (single centered sentence, visible during intro only) ────
  // Prefix/suffix are wrapped in spans so the split can hand each word off to the real prefix/
  // suffix by position (FLIP) instead of cross-fading — so "with new eyes" never fades in twice.
  const introPhraseEl = document.createElement('div');
  introPhraseEl.className = 'hero-video-intro-phrase';
  introPhraseEl.setAttribute('aria-hidden', 'true');
  const phrasePrefixEl = document.createElement('span');
  phrasePrefixEl.textContent = config.prefix;
  const phraseSuffixEl = document.createElement('span');
  phraseSuffixEl.textContent = config.suffix;
  introPhraseEl.append(phrasePrefixEl, document.createTextNode(' '), phraseSuffixEl);

  // ── Selector UI ───────────────────────────────────────────────────────────
  const selectorEl = document.createElement('div');
  selectorEl.className = 'hero-video-selector';
  selectorEl.setAttribute('role', 'group');
  selectorEl.setAttribute('aria-label', 'Destination selector');

  const prefixEl = document.createElement('div');
  prefixEl.className = 'hero-video-prefix';
  prefixEl.textContent = config.prefix;
  prefixEl.setAttribute('aria-hidden', 'true');

  const itemListEl = document.createElement('ul');
  itemListEl.className = 'hero-video-items';
  // Explicit role: Safari drops list semantics from lists styled with list-style: none.
  itemListEl.setAttribute('role', 'list');
  itemListEl.setAttribute('aria-label', 'Select a destination');
  // Items are rendered by SelectorUI.renderItems() (single source of truth,
  // carries UE instrumentation and wires pointer/keyboard listeners).

  const suffixEl = document.createElement('div');
  suffixEl.className = 'hero-video-suffix';
  suffixEl.textContent = config.suffix;
  suffixEl.setAttribute('aria-hidden', 'true');

  // Static (never transformed) viewport around the list — its own vertical center always lines up
  // with the active item's fixed on-screen position (itemListEl only ever translates within it),
  // so the mask-image fade in CSS reliably tracks distance-from-active regardless of which item's
  // row happens to be selected, unlike putting the mask on itemListEl itself.
  const itemsViewportEl = document.createElement('div');
  itemsViewportEl.className = 'hero-video-items-viewport';
  itemsViewportEl.append(itemListEl);

  // "See" is now a real grid column (see hero-video.css) so it's naturally level with the list.
  selectorEl.append(prefixEl, itemsViewportEl, suffixEl);

  // ── Bottom controls (sound toggle only — mode toggling lives in a sibling block) ──
  const controlsEl = document.createElement('div');
  controlsEl.className = 'hero-video-controls';

  const soundBtn = document.createElement('button');
  soundBtn.className = 'hero-video-sound';
  soundBtn.type = 'button';
  soundBtn.setAttribute('aria-label', 'Unmute video');
  soundBtn.setAttribute('aria-pressed', 'false');

  controlsEl.append(soundBtn);

  const cursorEl = document.createElement('div');
  cursorEl.className = 'hero-video-cursor';
  cursorEl.setAttribute('aria-hidden', 'true');

  // Mode toggle lives inside hero-video so soft-nav can preserve it across swaps while the media
  // reloads. It is appended last but positioned as an overlay by CSS.
  const { toggleWrapper, destLink, expLink } = buildToggle(config, isAuthoring);

  fragment.append(
    mediaEl,
    overlayEl,
    introPhraseEl,
    selectorEl,
    mediaLinkEl,
    statusEl,
    controlsEl,
    cursorEl,
    toggleWrapper,
  );

  // Visually hidden page H1 mirroring the selector sentence; its text follows the active item.
  const headingEl = ownsPageHeading ? document.createElement('h1') : null;
  if (headingEl) {
    headingEl.className = 'hero-video-heading';
    fragment.prepend(headingEl);
  }

  return {
    root: fragment,
    headingEl,
    mediaEl,
    mediaLinkEl,
    statusEl,
    posterEl,
    videoA,
    videoB,
    overlayEl,
    introPhraseEl,
    phrasePrefixEl,
    phraseSuffixEl,
    prefixEl,
    suffixEl,
    itemListEl,
    itemsViewportEl,
    controlsEl,
    soundBtn,
    cursorEl,
    destLink,
    expLink,
  };
}

export default async function decorate(block: HTMLElement): Promise<void> {
  const isAuthoring = isUniversalEditor();
  block.classList.toggle('hero-video--authoring', isAuthoring);
  const rows = [...block.children] as HTMLElement[];
  if (rows.length < 2) return;

  // Config fields render as single-cell rows; items render as multi-cell rows (one cell per item
  // field). Splitting by cell count keeps config parsing correct even when legacy content omits
  // the later-added destination/experience rows and shifts positions.
  const configRows = rows.filter((row) => row.children.length <= 1);
  const itemRows = rows.filter((row) => row.children.length > 1);

  const config = parseConfig(configRows);
  const items = parseItems(itemRows);
  if (items.length === 0) return;

  const state: HeroVideoState = {
    activeIndex: 0,
    introComplete: false,
    muted: true,
  };

  const dom = buildDOM(
    config,
    isAuthoring,
    // Rows of this block (incl. a legacy SEO heading row) are replaced below, so they don't count.
    ![...block.ownerDocument.querySelectorAll('main h1')].some((h1) => !block.contains(h1)),
  );
  block.replaceChildren(dom.root);
  const syncHeading = (item: HeroVideoItem): void => {
    if (dom.headingEl) {
      dom.headingEl.textContent = [config.prefix, item.label, config.suffix].filter(Boolean).join(' ');
    }
  };
  syncHeading(items[state.activeIndex]!);
  // A lone item loops forever; with several, `ended` drives auto-advance to the next item.
  dom.videoA.loop = items.length < 2;
  dom.videoB.loop = items.length < 2;
  // Videos are always muted — the sound/unmute control is intentionally removed.
  dom.soundBtn.hidden = true;

  // Soft-nav toggle: wire mode switching on the toggle links now that they're in the DOM.
  if (!isAuthoring) initSoftNav([dom.destLink, dom.expLink]);

  const cursor = new CursorController(block, dom.cursorEl);
  if (!isAuthoring && CURSOR_FOLLOW_ENABLED) cursor.mount();

  const media = new MediaManager(dom.videoA, dom.videoB, dom.posterEl);
  media.setTransition(config.transition);
  media.setErrorHandler((item, errorType) => emitMediaError(item.label, item.videoUrl, errorType));

  const portraitQuery = window.matchMedia(PORTRAIT_QUERY);
  const onOrientationChange = (): void => {
    // Detached by a soft-nav swap (already adopted into this document, so not the scratch parse doc).
    if (!block.isConnected && block.ownerDocument === document) {
      portraitQuery.removeEventListener('change', onOrientationChange);
      return;
    }
    const activeItem = items[state.activeIndex];
    if (activeItem) media.applyFocalPosition(activeItem);
  };
  portraitQuery.addEventListener('change', onOrientationChange);

  // Readiness gate: soft-nav awaits this before revealing hero-video on a mode swap so the fade-in
  // coincides with the video crossfade. Resolves on the first decoded frame, or a fallback timeout
  // so blocked autoplay never stalls the transition.
  let resolveFirstFrame: () => void = () => {};
  (block as HeroVideoElement).__heroFirstFrameReady = new Promise<void>((resolve) => {
    resolveFirstFrame = resolve;
  });
  media.setFirstFrameHandler(() => resolveFirstFrame());
  window.setTimeout(() => resolveFirstFrame(), 1500);

  const selectorUI = new SelectorUI(dom.itemListEl, dom.itemsViewportEl);
  selectorUI.renderItems(items, state.activeIndex);

  let pendingAdvance: number | null = null;
  const syncSuffixLink = (): void => {
    dom.suffixEl.classList.toggle(
      'hero-video-suffix--link',
      !isAuthoring && state.introComplete && dom.mediaLinkEl.hasAttribute('href'),
    );
  };
  // "with new eyes ›" is a pointer shortcut to the media link (which stays the keyboard/AT target).
  dom.suffixEl.addEventListener('click', () => {
    if (dom.suffixEl.classList.contains('hero-video-suffix--link')) dom.mediaLinkEl.click();
  });

  const autoAdvance = new AutoAdvance(isAuthoring ? 0 : items.length, (next) => {
    // Never yank the wheel out from under the user; advance once they let it settle.
    if (selectorUI.isUserInteracting()) {
      pendingAdvance = next;
      return;
    }
    selectorUI.activateItem(next, true);
    goTo(next, true);
  });
  media.setEndedHandler(() => autoAdvance.handleEnded(state.activeIndex));

  function goTo(index: number, restartIfSame: boolean): void {
    const item = items[index];
    if (!item) return;
    state.activeIndex = index;
    syncHeading(item);
    applyMediaLink(dom.mediaLinkEl, item, isAuthoring);
    applyMediaAlt(dom.posterEl, item);
    syncSuffixLink();
    autoAdvance.cancel();
    media
      .switchTo(item, { restartIfSame })
      .then((outcome) => {
        if (outcome === 'blank' || outcome === 'failed') autoAdvance.scheduleFallback(index);
      })
      .catch(() => {});
  }

  // Load first item — deferred until the block is attached to a *live, rendered* document.
  // `Node.isConnected` only means "rooted in some Document", which is true even for a block
  // still living inside mode-toggle soft-nav's `DOMParser().parseFromString()` scratch document
  // (that document is never inserted into the browsing context). Starting video playback there
  // makes Chrome's media pipeline reject the load outright with a permanent
  // "MEDIA_ELEMENT_ERROR: Media load rejected by URL safety check" — the video never recovers
  // once it's later grafted into the real page. A Document only gets a `defaultView` once it's
  // associated with a browsing context, so checking that (in addition to isConnected) reliably
  // tells apart the scratch document from the real one.
  const isLiveConnected = (node: Element): boolean => node.isConnected && node.ownerDocument.defaultView !== null;
  const firstItem = items[state.activeIndex];
  if (firstItem) {
    if (isAuthoring) media.setPoster(firstItem);
    const startFirstLoad = (): void => {
      goTo(state.activeIndex, false);
      // Self-healing "auto-click": on soft-nav mounts play() sometimes succeeds silently (no
      // rejection logged) but the crossfade leaves the video paused/invisible. Re-check shortly
      // after mount settles and force it visible+playing, same effect as a manual click.
      setTimeout(() => media.ensureActivePlaying(), 500);
    };
    const scheduleStart = (): void => {
      // Two-stage defer: microtask (queueMicrotask) + macrotask (setTimeout 0). Microtask lets
      // any outgoing MutationObserver callback fire first, macrotask lets any load-abort settle.
      queueMicrotask(() => setTimeout(startFirstLoad, 0));
    };
    if (!isAuthoring && isLiveConnected(block)) {
      scheduleStart();
    } else if (!isAuthoring) {
      const waitForAttach = (): void => {
        if (isLiveConnected(block)) scheduleStart();
        else requestAnimationFrame(waitForAttach);
      };
      requestAnimationFrame(waitForAttach);
    }
  }

  // Recalculate row offsets after fonts load and on resize
  if (document.fonts) {
    document.fonts.ready.then(() => selectorUI.measureRows());
  } else {
    selectorUI.measureRows();
  }

  const ro = new ResizeObserver(() => {
    selectorUI.measureRows();
    // Re-snap the list transform to the current active item once real dimensions become
    // available. Critical for the soft-nav skipIntro path, where decorate() runs on a detached
    // block and the first measureRows() returns zero — leaving item 0 highlighted but the list
    // untranslated (so it looks like a middle item is centered instead of the first).
    if (state.introComplete) selectorUI.positionForItem(state.activeIndex);
  });
  ro.observe(block);

  // Wire item selection to media switch
  selectorUI.onSelect((index, source) => {
    const queued = pendingAdvance;
    pendingAdvance = null;
    if (index === state.activeIndex) {
      if (queued !== null) {
        selectorUI.activateItem(queued, true);
        goTo(queued, true);
      }
      return;
    }
    const prevItem = items[state.activeIndex];
    const item = items[index];
    if (item) {
      goTo(index, false);
      dom.statusEl.textContent = `Showing ${item.label}`;
      emitItemSelect(prevItem?.label ?? '', item.label, source);
    }
  });

  // Keyboard focus left the list after previewing: apply any auto-advance held back meanwhile.
  selectorUI.onPreviewEnd(() => {
    const queued = pendingAdvance;
    pendingAdvance = null;
    if (queued === null || queued === state.activeIndex) return;
    selectorUI.activateItem(queued, true);
    goTo(queued, true);
  });

  const introElements: IntroElements = {
    introPhrase: dom.introPhraseEl,
    phrasePrefix: dom.phrasePrefixEl,
    phraseSuffix: dom.phraseSuffixEl,
    prefix: dom.prefixEl,
    suffix: dom.suffixEl,
    itemList: dom.itemListEl,
    controls: dom.controlsEl,
  };

  const finishWithoutIntro = (): void => {
    skipIntro(introElements);
    selectorUI.measureRows();
    selectorUI.activateItem(state.activeIndex, false);
    selectorUI.setIntroComplete(true);
    state.introComplete = true;
    dom.mediaLinkEl.tabIndex = 0;
    syncSuffixLink();
    autoAdvance.setReady(true);
  };

  const startIntro = (): void => {
    // No WAAPI / reduced-motion / UE editor — jump straight to the final state.
    if (typeof Element.prototype.animate !== 'function' || shouldSkipIntro()) {
      finishWithoutIntro();
      return;
    }
    runIntro(
      introElements,
      () => {
        // Position list so active item is centered before split starts
        selectorUI.measureRows();
        return selectorUI.positionForItem(state.activeIndex);
      },
      () => {
        // Fade in active item while See/with... are splitting apart
        selectorUI.activateItem(state.activeIndex, true);
      },
    ).then(() => {
      selectorUI.setIntroComplete(true);
      state.introComplete = true;
      dom.mediaLinkEl.tabIndex = 0;
      syncSuffixLink();
      autoAdvance.setReady(true);

      // Preload metadata for next item to reduce switching latency
      const nextIdx = (state.activeIndex + 1) % items.length;
      const nextItem = items[nextIdx];
      if (nextItem) {
        const preloadVid = document.createElement('video');
        preloadVid.preload = 'metadata';
        preloadVid.src = nextItem.videoUrl;
      }
    });
  };

  // Defer the intro until the block is live-connected. On a mode-toggle soft-nav this block is
  // decorated while still detached in a DOMParser scratch document, so waiting until it's grafted
  // into the real page replays the full landing intro at reveal time — in sync with the video
  // crossfade, matching the initial page load. On initial load the block is already connected, so
  // this runs synchronously with no flash.
  if (isLiveConnected(block)) {
    startIntro();
  } else {
    const waitForAttachIntro = (): void => {
      if (isLiveConnected(block)) startIntro();
      else requestAnimationFrame(waitForAttachIntro);
    };
    requestAnimationFrame(waitForAttachIntro);
  }

  // Sound toggle removed — videos stay permanently muted.

  // Impression: emit after block is visible for > 2s
  const impressionTimer = setTimeout(() => {
    const item = items[state.activeIndex];
    emitHeroImpression(block.id || 'hero-video', item?.label ?? '');
  }, 2000);

  // Pause/resume on visibility. Threshold 0 (only pause when the block is entirely out of the
  // viewport) instead of a partial threshold — during soft-nav mount the block briefly reports a
  // reduced intersection ratio while its scale/opacity transition runs, which would spuriously
  // pause the fresh video before it gets a chance to be seen. Additionally, gate the very first
  // pause with `hasBeenVisible` so the initial IntersectionObserver callback (fired right after
  // observe() while the block is still being laid out post-adoption) can't stop the video.
  let hasBeenVisible = false;
  const observer = new IntersectionObserver(
    (entries) => {
      const [entry] = entries;
      if (!entry) return;
      if (entry.isIntersecting) {
        hasBeenVisible = true;
        media.resume();
      } else if (hasBeenVisible) {
        media.pause();
      }
    },
    { threshold: 0 },
  );
  observer.observe(block);

  const visibilityChangeHandler = (): void => {
    if (document.hidden) {
      media.pause();
    } else {
      media.resume();
    }
  };
  document.addEventListener('visibilitychange', visibilityChangeHandler);

  // Cleanup on disconnect
  const disconnectObserver = new MutationObserver(() => {
    if (!block.isConnected) {
      clearTimeout(impressionTimer);
      autoAdvance.destroy();
      cursor.destroy();
      selectorUI.destroy();
      media.destroy();
      observer.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', visibilityChangeHandler);
      disconnectObserver.disconnect();
    }
  });
  // Must observe with `subtree: true` on a node that's never itself replaced (document.body).
  // Mode-toggle's soft-nav swaps whole `.section` subtrees via `main.replaceChildren(...)`, which
  // only emits a childList mutation on `main` — observing `block.parentElement` directly (one or
  // two levels below the swapped section) would never see that mutation and cleanup would leak
  // (old video never paused/released, IntersectionObserver/visibilitychange listeners pile up).
  disconnectObserver.observe(document.body, { childList: true, subtree: true });
}
