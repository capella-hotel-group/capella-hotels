import { isOpen, setOpen } from './field';
import type { Field } from './types';

const VIEWPORT_GAP = 8;

export interface FlyoutOptions {
  /** Side used when the panel fits there, or fits on neither side and it has at least as much room. */
  prefer?: 'below' | 'above';
  /** Cap the panel to the room on its side and let it scroll, instead of scrolling the page to it. */
  fitViewport?: boolean;
  /** How much of the viewport's top is covered, e.g. by a fixed header. */
  topInset?: () => number;
}

export interface Flyouts {
  closeAll: (except?: Field) => void;
  /** Opens one field, closing any other. */
  open: (field: Field) => void;
  /** Places the open panel again, e.g. after its bar has moved. */
  reposition: () => void;
  /** Removes every listener and observer. */
  destroy: () => void;
}

/** Padding and borders that `max-height` leaves out on a content-box panel. */
function frameHeight(panel: HTMLElement): number {
  const style = getComputedStyle(panel);
  if (style.boxSizing === 'border-box') return 0;
  return [style.paddingTop, style.paddingBottom, style.borderTopWidth, style.borderBottomWidth].reduce(
    (sum, value) => sum + (Number.parseFloat(value) || 0),
    0,
  );
}

/** Keeps at most one flyout open and closes it on Escape, outside click or focus leaving the root. */
export function createFlyouts(
  root: HTMLElement,
  fields: Field[],
  { prefer = 'below', fitViewport = false, topInset = () => 0 }: FlyoutOptions = {},
): Flyouts {
  const closeAll = (except?: Field): void => {
    fields.forEach((field) => {
      if (field !== except && isOpen(field)) setOpen(field, false);
    });
  };

  const place = (field: Field): void => {
    const { panel } = field;
    // Lifting the height cap below resets it.
    const scrolled = panel.scrollTop;
    panel.classList.remove('is-above');
    panel.style.removeProperty('translate');
    if (fitViewport) {
      panel.style.removeProperty('max-height');
      panel.style.removeProperty('overflow-y');
    }

    const anchor = field.root.getBoundingClientRect();
    const rect = panel.getBoundingClientRect();
    const space = {
      below: window.innerHeight - anchor.bottom - VIEWPORT_GAP,
      above: anchor.top - VIEWPORT_GAP - topInset(),
    };
    const other = prefer === 'below' ? 'above' : 'below';
    const side = rect.height > space[prefer] && space[other] > space[prefer] ? other : prefer;
    if (side === 'above') panel.classList.add('is-above');
    if (fitViewport && rect.height > space[side]) {
      panel.style.maxHeight = `${Math.max(0, space[side] - frameHeight(panel))}px`;
      panel.style.overflowY = 'auto';
      panel.scrollTop = scrolled;
    }

    // Horizontally only clamp to the edge: the tablet guests flyout is meant to sit flush with it.
    const overflowEnd = rect.right - document.documentElement.clientWidth;
    const overflowStart = -rect.left;
    const shift = overflowStart > 0 ? overflowStart : Math.min(0, Math.max(overflowStart, -overflowEnd));
    if (shift) panel.style.translate = `${shift}px 0`;
  };

  const placeOpen = (): void => {
    const opened = fields.find(isOpen);
    if (opened) place(opened);
  };

  const listeners = new AbortController();
  // A root that was attached and has since been removed takes its listeners with it.
  let attached = root.isConnected;
  const isStale = (): boolean => {
    if (root.isConnected) {
      attached = true;
      return false;
    }
    return attached;
  };

  // Panel heights change after opening (calendar months have 5 or 6 weeks).
  const resizeObserver = new ResizeObserver(() => placeOpen());
  fields.forEach((field) => resizeObserver.observe(field.panel));

  const onResize = (): void => {
    if (isStale()) destroy();
    else placeOpen();
  };
  const onPointerDown = (event: Event): void => {
    if (isStale()) {
      destroy();
      return;
    }
    const opened = fields.find(isOpen);
    if (!opened?.root.contains(event.target as Node)) closeAll();
  };

  function destroy(): void {
    listeners.abort();
    window.removeEventListener('resize', onResize);
    document.removeEventListener('pointerdown', onPointerDown);
    resizeObserver.disconnect();
  }

  const open = (field: Field): void => {
    attached ||= root.isConnected;
    closeAll(field);
    setOpen(field, true);
    // Wait for the caller to render the panel content before measuring.
    requestAnimationFrame(() => {
      if (!isOpen(field)) return;
      place(field);
      if (fitViewport) return;
      const rect = field.panel.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) field.panel.scrollIntoView({ block: 'nearest' });
    });
  };

  window.addEventListener('resize', onResize);
  document.addEventListener('pointerdown', onPointerDown);
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      const opened = fields.find(isOpen);
      if (!opened) return;
      closeAll();
      opened.trigger.focus();
    },
    { signal: listeners.signal },
  );
  root.addEventListener(
    'focusout',
    (event) => {
      const next = event.relatedTarget as Node | null;
      if (next && !root.contains(next)) closeAll();
    },
    { signal: listeners.signal },
  );

  return { closeAll, open, reposition: placeOpen, destroy };
}
