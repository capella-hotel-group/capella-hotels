import { buildCalendar } from './calendar';
import { buildDoneButton } from './done-button';
import { el } from './dom';
import { buildField, isOpen } from './field';
import type { Flyouts } from './flyouts';
import { buildCounter } from './guest-counter';
import type { Field, Limits, Selection } from './types';

export interface StayLabels {
  dates: string;
  guestSingular: string;
  guestPlural: string;
  adults: string;
  children: string;
  done: string;
}

export interface StayFieldsOptions {
  labels: StayLabels;
  limits: Limits;
  lang: string;
  selection: Selection;
  testIdPrefix: string;
  /** Called after the selection changes, not for the initial render. */
  onChange: () => void;
}

export interface StayFields {
  dates: Field;
  guests: Field;
  /** Adds the Done buttons and wires the triggers to the bar's flyouts. */
  connect: (flyouts: Flyouts) => void;
}

/** The arrival/departure and guests selectors of a booking bar. */
export function buildStayFields({
  labels,
  limits,
  lang,
  selection,
  testIdPrefix,
  onChange,
}: StayFieldsOptions): StayFields {
  // Figma writes dates day-first ("30 Jul - 31 Jul 2026"), which plain `en` (US) would not.
  const dateLocale = lang === 'en' ? 'en-GB' : lang;
  const shortDate = new Intl.DateTimeFormat(dateLocale, { day: 'numeric', month: 'short' });
  const yearFormat = new Intl.DateTimeFormat(dateLocale, { year: 'numeric' });

  const dates = buildField('dates', labels.dates, labels.dates, testIdPrefix);
  const guests = buildField('guests', '', labels.guestPlural, testIdPrefix);

  const updateDatesLabel = (): void => {
    const { arrival, departure } = selection;
    const { label } = dates;
    if (arrival && departure) {
      // The year is its own node so CSS can drop it where the bar is too narrow.
      const year = el('span', 'booking-controls-label-year', `, ${yearFormat.format(departure)}`);
      label.replaceChildren(`${shortDate.format(arrival)} - ${shortDate.format(departure)}`, year);
    } else {
      label.textContent = arrival ? shortDate.format(arrival) : labels.dates;
    }
    label.title = label.textContent ?? '';
  };
  const updateGuestsLabel = (): void => {
    const total = selection.adults + selection.children;
    guests.label.textContent = `${total} ${total === 1 ? labels.guestSingular : labels.guestPlural}`;
    guests.label.title = guests.label.textContent;
  };
  updateGuestsLabel();

  const calendar = buildCalendar(
    lang,
    selection,
    () => {
      updateDatesLabel();
      onChange();
    },
    testIdPrefix,
  );
  dates.panel.append(calendar.root);

  const onGuestsChange = (): void => {
    updateGuestsLabel();
    onChange();
  };
  const counters = el('div', 'booking-controls-counters');
  counters.append(
    buildCounter('adults', limits.adults, labels.adults, selection, onGuestsChange, testIdPrefix),
    buildCounter('children', limits.children, labels.children, selection, onGuestsChange, testIdPrefix),
  );
  guests.panel.append(counters);

  const connect = (flyouts: Flyouts): void => {
    const openDates = (): void => {
      flyouts.open(dates);
      calendar.sync();
    };

    [dates, guests].forEach((field) => {
      const done = (): void => {
        flyouts.closeAll();
        field.trigger.focus();
      };
      field.panel.append(buildDoneButton(labels.done, done, testIdPrefix));
      field.trigger.addEventListener('click', () => {
        if (isOpen(field)) flyouts.closeAll();
        else if (field === dates) openDates();
        else flyouts.open(field);
      });
    });
    dates.trigger.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      openDates();
      calendar.focusDay();
    });
  };

  return { dates, guests, connect };
}
