// src/blocks/hero-video/lib/media-link.ts
import type { HeroVideoItem } from './types';

/** Points the suffix anchor at the active item's link; without a link it stays non-interactive. */
export function applyMediaLink(anchor: HTMLAnchorElement, item: HeroVideoItem, isAuthoring: boolean): void {
  if (!item.link || isAuthoring) {
    anchor.removeAttribute('aria-label');
    anchor.removeAttribute('href');
    anchor.removeAttribute('target');
    anchor.removeAttribute('rel');
    return;
  }

  anchor.setAttribute('aria-label', [item.label, anchor.textContent].filter(Boolean).join(' '));
  anchor.setAttribute('href', item.link);
  if (item.openInNewTab) {
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
  } else {
    anchor.removeAttribute('target');
    anchor.removeAttribute('rel');
  }
}

/** Names the visible media after the active item's alt text; without any, it stays decorative. */
export function applyMediaAlt(mediaEl: HTMLElement, item: HeroVideoItem): void {
  const alt = item.videoAlt || item.posterAlt;
  if (alt) {
    mediaEl.setAttribute('role', 'img');
    mediaEl.setAttribute('aria-label', alt);
    mediaEl.removeAttribute('aria-hidden');
  } else {
    mediaEl.removeAttribute('role');
    mediaEl.removeAttribute('aria-label');
    mediaEl.setAttribute('aria-hidden', 'true');
  }
}
