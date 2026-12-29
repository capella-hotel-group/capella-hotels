import { applyBlockIdentity } from '@/utils/block-identity';
import { createCardCarousel } from '@/utils/card-carousel';
import { isUniversalEditor } from '@/utils/env';
import { isEnabled, textOf } from '@/utils/link';

const BLOCK = 'highlight-slider';
const ITEM_MODEL = 'highlight-slider-item';
const HIDDEN = `${BLOCK}-hidden`;
const CONTENT_ROWS = 7;
const CARD_LIMIT = 10;
const ARROW_LABELS = { previous: 'Previous highlight', next: 'Next highlight' };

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

  const carousel = createCardCarousel(cards, {
    testId: BLOCK,
    label: spokenText(intro.querySelector(`.${BLOCK}-title`)) || 'Highlights',
    labels: ARROW_LABELS,
    parallax: `.${BLOCK}-card-media img`,
  });
  block.append(intro, carousel);

  if (isUniversalEditor()) return;
  // hidden rows only exist for the editor's content tree
  block.querySelectorAll(`.${HIDDEN}`).forEach((element) => element.remove());
}
