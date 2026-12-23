import { getPageLang } from '@/app/scripts';
import { buildBookingUrl, toSynxisLocale } from '@/components/booking-controls/booking-url';
import { el } from '@/components/booking-controls/dom';
import { buildField, isOpen } from '@/components/booking-controls/field';
import { createFlyouts } from '@/components/booking-controls/flyouts';
import { buildStayFields } from '@/components/booking-controls/stay-fields';
import { ensureStyles } from '@/components/booking-controls/styles';
import { DEFAULT_ADULTS } from '@/components/booking-controls/types';
import type { Selection } from '@/components/booking-controls/types';
import { buildLocationList } from './lib/location-list';
import { fetchLocations } from './lib/location-source';
import { parseConfig } from './lib/parse';
import { BLOCK } from './lib/types';

export default async function decorate(block: HTMLElement): Promise<void> {
  const { labels, limits, bookingUrl, openInNewTab, showLocation, hotelId, locationsPath, ...parsed } =
    parseConfig(block);
  let { locations } = parsed;
  const lang = getPageLang();
  const urlOptions = { requireLocation: showLocation, hotelId, locale: toSynxisLocale(lang) };
  const selection: Selection = { adults: Math.min(DEFAULT_ADULTS, limits.adults.max), children: 0 };

  block.dataset.testid = BLOCK;
  block.classList.add('booking-controls');
  await ensureStyles('booking-controls');

  const submit = el('a', `${BLOCK}-submit`, labels.checkRates);
  submit.dataset.testid = `${BLOCK}-submit`;
  if (openInNewTab) {
    submit.target = '_blank';
    submit.rel = 'noopener noreferrer';
  }
  const syncSubmit = (): void => {
    const href = buildBookingUrl(bookingUrl, selection, urlOptions);
    if (href) {
      submit.href = href;
      submit.removeAttribute('aria-disabled');
    } else {
      submit.removeAttribute('href');
      submit.setAttribute('aria-disabled', 'true');
    }
  };

  const locationField = buildField('location', labels.location, labels.location, BLOCK);
  const stay = buildStayFields({ labels, limits, lang, selection, testIdPrefix: BLOCK, onChange: syncSubmit });
  const { dates: datesField, guests: guestsField } = stay;
  const fields = showLocation ? [locationField, datesField, guestsField] : [datesField, guestsField];
  const flyouts = createFlyouts(block, fields);
  stay.connect(flyouts);

  const locationList = buildLocationList(locations, labels.location, (location) => {
    selection.location = location;
    locationField.label.textContent = location.label;
    locationField.label.title = location.label;
    locationList.mark(location);
    syncSubmit();
    flyouts.closeAll();
    locationField.trigger.focus();
  });
  if (showLocation) {
    locationField.panel.append(locationList.list, locationList.scrollbar);
    if (locationsPath) {
      void fetchLocations(locationsPath).then((fetched) => {
        if (!fetched.length) return;
        locations = fetched;
        locationList.setLocations(fetched);
        locationList.updateScrollbar();
      });
    }
  }

  const openLocation = (): void => {
    flyouts.open(locationField);
    locationList.mark(selection.location);
    locationList.updateScrollbar();
  };
  if (showLocation) {
    locationField.trigger.addEventListener('click', () => {
      if (isOpen(locationField)) flyouts.closeAll();
      else openLocation();
    });
    locationField.trigger.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      openLocation();
      locationList.focusOption(selection.location ? locations.indexOf(selection.location) : 0);
    });
  }

  const divider = (): HTMLElement => {
    const line = el('span', `${BLOCK}-divider`);
    line.setAttribute('aria-hidden', 'true');
    return line;
  };
  const fieldsWrapper = el('div', `${BLOCK}-fields`);
  if (showLocation) {
    fieldsWrapper.append(locationField.root, divider(), datesField.root, divider(), guestsField.root);
  } else {
    fieldsWrapper.classList.add(`${BLOCK}-fields-no-location`);
    fieldsWrapper.append(datesField.root, divider(), guestsField.root);
  }
  const form = el('div', `${BLOCK}-form`);
  if (!showLocation) form.classList.add(`${BLOCK}-form-no-location`);
  form.append(fieldsWrapper, submit);
  block.append(form);

  syncSubmit();
}
