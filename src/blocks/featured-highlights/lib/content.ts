import { isUniversalEditor } from '@/utils/env';

const ITEM_MODEL = 'featured-highlights-item';

export const HIDDEN_CLASS = 'featured-highlights-hidden';

// the authoring spec allows up to ten cards; extras stay in the DOM for the editor but are not shown
export const CARD_LIMIT = 10;

// in the editor every item row carries the item model; outside it we fall back to the cell shape
export function isCardRow(row: HTMLElement): boolean {
  if (row.dataset.aueModel) return row.dataset.aueModel === ITEM_MODEL;
  return row.children.length >= 2 || !!row.querySelector('picture, img');
}

function getField(root: Element, property: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-aue-prop="${property}"]`);
}

// walks past the wrapper divs to the element that directly holds the authored content
function resolveField(row: HTMLElement): HTMLElement {
  let field = row;
  while (field.children.length === 1 && field.firstElementChild?.tagName === 'DIV') {
    field = field.firstElementChild as HTMLElement;
  }
  return field;
}

function hasText(element: Element | undefined): boolean {
  return !!element?.textContent?.trim();
}

// authored paragraphs become block-level spans, since <p> is not allowed inside a heading
function toHeading(field: HTMLElement): void {
  const heading = document.createElement('h2');
  [...field.attributes].forEach(({ name, value }) => heading.setAttribute(name, value));
  heading.classList.add('featured-highlights-title-text');
  [...field.childNodes].forEach((node) => {
    if (!(node instanceof HTMLParagraphElement)) {
      heading.append(node);
      return;
    }
    const line = document.createElement('span');
    line.className = 'featured-highlights-title-line';
    line.append(...node.childNodes);
    heading.append(line);
  });
  field.replaceWith(heading);
}

export function decorateIntro(
  eyebrowRow?: HTMLElement,
  titleRow?: HTMLElement,
  descriptionRow?: HTMLElement,
): HTMLElement {
  const intro = document.createElement('div');
  intro.className = 'featured-highlights-intro';

  const editing = isUniversalEditor();

  if (eyebrowRow && (hasText(eyebrowRow) || editing)) {
    eyebrowRow.classList.add('featured-highlights-eyebrow');
    intro.append(eyebrowRow);
  } else {
    eyebrowRow?.classList.add(HIDDEN_CLASS);
  }

  if (titleRow) {
    titleRow.classList.add('featured-highlights-title');
    const field = resolveField(titleRow);
    if (!field.querySelector('h1, h2, h3, h4, h5, h6')) {
      // the editor rewrites richtext from the DOM, so there the authored paragraphs must stay as they are
      if (editing || field === titleRow) {
        field.setAttribute('role', 'heading');
        field.setAttribute('aria-level', '2');
      } else {
        toHeading(field);
      }
    }
    intro.append(titleRow);
  }

  if (descriptionRow) {
    descriptionRow.classList.add('featured-highlights-description');
    intro.append(descriptionRow);
  }

  return intro;
}

// cells are identified by what they hold, since a field left empty may drop its cell entirely
export function decorateCard(row: HTMLElement): void {
  row.classList.add('featured-highlights-card');
  row.setAttribute('role', 'listitem');

  const cells = [...row.children] as HTMLElement[];
  let media = cells.find((cell) => cell.querySelector('picture, img'));
  const texts = cells.filter((cell) => cell !== media);

  const pick = (property: string, fallback: HTMLElement | undefined): HTMLElement | undefined =>
    texts.find((cell) => cell.matches(`[data-aue-prop="${property}"]`) || getField(cell, property)) || fallback;

  const title = pick('cardTitle', texts[0]);
  const description = pick(
    'cardDescription',
    texts.find((cell) => cell !== title),
  );

  // an image-less card still reserves the 4:5 frame so the row keeps its rhythm
  if (!media) {
    media = document.createElement('div');
    row.prepend(media);
  }
  media.classList.add('featured-highlights-card-media');
  const zoom = document.createElement('div');
  zoom.className = 'featured-highlights-card-zoom';
  zoom.append(...media.childNodes);
  media.append(zoom);

  if (title) {
    title.classList.add('featured-highlights-card-title');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '3');
  }
  description?.classList.add('featured-highlights-card-description');

  // keep the authored order regardless of which cells were present
  row.append(...[title, description].filter((cell): cell is HTMLElement => !!cell));
}
