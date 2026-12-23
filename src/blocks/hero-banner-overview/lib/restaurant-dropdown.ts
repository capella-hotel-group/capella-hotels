import { el } from '@/components/booking-controls/dom';
import { buildField, isOpen } from '@/components/booking-controls/field';
import { createFlyouts } from '@/components/booking-controls/flyouts';
import type { Flyouts } from '@/components/booking-controls/flyouts';

// Not imported by production code yet, so neither this module nor its stylesheet is built.

const BLOCK = 'hero-banner-overview';
const CLASS = `${BLOCK}-restaurant`;

export interface Restaurant {
  image?: string;
  alt?: string;
  name: string;
  cuisine?: string;
}

export interface RestaurantDropdown {
  root: HTMLElement;
  flyouts: Flyouts;
  readonly selected: Restaurant | undefined;
}

function buildOption({ image, alt, name, cuisine }: Restaurant): HTMLLIElement {
  const option = el('li', `${CLASS}-option`);
  option.setAttribute('role', 'option');
  option.setAttribute('aria-selected', 'false');
  option.tabIndex = -1;
  option.dataset.testid = `${CLASS}-option`;

  if (image) {
    const thumbnail = el('img', `${CLASS}-image`);
    thumbnail.src = image;
    thumbnail.alt = alt ?? '';
    thumbnail.width = 72;
    thumbnail.height = 54;
    thumbnail.loading = 'lazy';
    option.append(thumbnail);
  }

  const text = el('span', `${CLASS}-text`);
  text.append(el('span', `${CLASS}-name`, name));
  if (cuisine) text.append(el('span', `${CLASS}-cuisine`, cuisine));
  option.append(text);
  return option;
}

/** A selector that opens a listbox of restaurants, above it when there is room. */
export function buildRestaurantDropdown(
  restaurants: Restaurant[],
  label: string,
  onSelect: (restaurant: Restaurant) => void,
): RestaurantDropdown {
  const root = el('div', `${CLASS} booking-controls`);
  root.dataset.testid = `${CLASS}-dropdown`;

  const field = buildField('restaurant', label, label, BLOCK);
  field.label.title = label;
  root.append(field.root);
  const flyouts = createFlyouts(root, [field], { prefer: 'above', fitViewport: true });

  let selected: Restaurant | undefined;

  const list = el('ul', `${CLASS}-options`);
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  const options = restaurants.map(buildOption);
  list.append(...options);
  field.panel.append(list);

  const selectedIndex = (): number => (selected ? restaurants.indexOf(selected) : -1);

  // The page must not scroll: the panel is not placed yet when the first option takes focus.
  const focusOption = (index: number): void => {
    options[Math.max(0, Math.min(index, options.length - 1))]?.focus({ preventScroll: true });
  };

  const open = (): void => {
    flyouts.open(field);
    // Queued after the flyout's own frame, so the panel is placed and capped by now.
    requestAnimationFrame(() => {
      if (!isOpen(field)) return;
      const focused = options.find((option) => option === document.activeElement);
      (focused ?? options[selectedIndex()])?.scrollIntoView({ block: 'nearest' });
    });
  };

  const select = (index: number): void => {
    const restaurant = restaurants[index];
    if (!restaurant) return;
    selected = restaurant;
    field.label.textContent = restaurant.name;
    field.label.title = restaurant.name;
    // The visible text is now only the name; keep what the selector is for in its accessible name.
    field.trigger.setAttribute('aria-label', `${label}: ${restaurant.name}`);
    options.forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    flyouts.closeAll();
    field.trigger.focus();
    onSelect(restaurant);
  };

  field.trigger.addEventListener('click', () => {
    if (isOpen(field)) flyouts.closeAll();
    else open();
  });
  field.trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    open();
    focusOption(selectedIndex());
  });

  options.forEach((option, index) => option.addEventListener('click', () => select(index)));
  list.addEventListener('keydown', (event) => {
    const current = options.indexOf(document.activeElement as HTMLLIElement);
    if (event.key === 'ArrowDown') focusOption(current + 1);
    else if (event.key === 'ArrowUp') focusOption(current - 1);
    else if (event.key === 'Home') focusOption(0);
    else if (event.key === 'End') focusOption(options.length - 1);
    else if (event.key === 'Enter' || event.key === ' ') select(current);
    else return;
    event.preventDefault();
    // `preventScroll` above also holds the panel still.
    if (isOpen(field)) (document.activeElement as HTMLElement).scrollIntoView({ block: 'nearest' });
  });

  return {
    root,
    flyouts,
    get selected() {
      return selected;
    },
  };
}
