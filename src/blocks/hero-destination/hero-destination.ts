// src/blocks/hero-destination/hero-destination.ts
import { isUniversalEditor } from '@/utils/env';
import { whenNear } from '@/utils/when-near';
import decorateSlider from './lib/slider-variant';

export default function decorate(block: HTMLElement): void {
  if (isUniversalEditor() || block.closest('main')?.querySelector('.block') === block) {
    decorateSlider(block);
    return;
  }

  block.classList.add('hero-destination-pending');
  whenNear(block, () => {
    block.classList.remove('hero-destination-pending');
    decorateSlider(block);
  });
}
