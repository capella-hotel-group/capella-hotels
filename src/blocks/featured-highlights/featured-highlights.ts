import { applyBlockIdentity } from '@/utils/block-identity';
import { isUniversalEditor } from '@/utils/env';
import { CARD_LIMIT, HIDDEN_CLASS, isCardRow, decorateIntro, decorateCard } from './lib/content';
import { setupReveal } from './lib/reveal';
import { setupHover } from './lib/hover';
import { setupCarousel } from './lib/carousel';
import { createLoopClones } from './lib/clones';

export default function decorate(block: HTMLElement): void {
  if (block.querySelector(':scope > .featured-highlights-intro')) return;

  block.dataset.testid = 'featured-highlights';

  const rows = [...block.children] as HTMLElement[];
  const cardRows = rows.filter(isCardRow);
  const [eyebrowRow, titleRow, descriptionRow] = applyBlockIdentity(
    block,
    rows.filter((row) => !cardRows.includes(row)),
    { hiddenClass: HIDDEN_CLASS, contentRows: 3 },
  );

  const intro = decorateIntro(eyebrowRow, titleRow, descriptionRow);

  const track = document.createElement('div');
  track.className = 'featured-highlights-track';
  track.setAttribute('role', 'list');

  const cards = cardRows.slice(0, CARD_LIMIT);
  cards.forEach((row) => {
    decorateCard(row);
    track.append(row);
  });
  cardRows.slice(CARD_LIMIT).forEach((row) => row.classList.add(HIDDEN_CLASS));

  const dots = document.createElement('div');
  dots.className = 'featured-highlights-dots';
  dots.setAttribute('role', 'group');
  dots.setAttribute('aria-label', 'Highlights pagination');

  const viewport = document.createElement('div');
  viewport.className = 'featured-highlights-viewport';
  viewport.append(track);

  const carousel = document.createElement('div');
  carousel.className = 'featured-highlights-carousel';
  carousel.append(viewport, dots);

  block.append(intro, carousel);

  // authors edit the real cards only, so the editor never gets loop clones
  const twins = cards.length > 1 && !isUniversalEditor() ? createLoopClones(track, cards) : new Map();
  const revealSlides = setupReveal(block, intro, viewport, cards, twins);
  setupHover(block, [...cards, ...[...twins.values()].flat()]);
  if (cards.length) setupCarousel(block, viewport, track, cards, dots, twins, revealSlides);
}
