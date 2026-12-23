import { getPageLang } from '@/app/scripts';
import { buildBookingUrl, toSynxisLocale } from '@/components/booking-controls/booking-url';
import { el } from '@/components/booking-controls/dom';
import { createFlyouts } from '@/components/booking-controls/flyouts';
import type { Flyouts } from '@/components/booking-controls/flyouts';
import { buildStayFields } from '@/components/booking-controls/stay-fields';
import { DEFAULT_ADULTS, DEFAULT_LIMITS } from '@/components/booking-controls/types';
import type { Selection } from '@/components/booking-controls/types';
import type { AccommodationConfig } from './parse';

const BLOCK = 'hero-banner-overview';
const BAR = 'hero-floating-bar';

export interface FloatingBar {
  root: HTMLElement;
  flyouts: Flyouts;
}

/** The only place the bar's link is built; `null` until there is an authored URL and both dates. */
export function buildStayUrl(ctaUrl: string, selection: Selection, lang: string): string | null {
  // An empty base would resolve to the current page.
  return ctaUrl ? buildBookingUrl(ctaUrl, selection, { locale: toSynxisLocale(lang) }) : null;
}

const headerBottom = (): number => Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);

export function buildAccommodationBar({ labels, ctaUrl }: AccommodationConfig): FloatingBar {
  const lang = getPageLang();
  const selection: Selection = { adults: DEFAULT_ADULTS, children: 0 };

  const root = el('div', `${BAR} booking-controls`);
  root.dataset.testid = `${BLOCK}-floating-bar`;

  const cta = el('a', `${BAR}-cta`, labels.cta);
  cta.title = labels.cta;
  cta.dataset.testid = `${BLOCK}-booking-cta`;
  const syncCta = (): void => {
    const href = buildStayUrl(ctaUrl, selection, lang);
    if (href) {
      cta.href = href;
      cta.removeAttribute('role');
      cta.removeAttribute('aria-disabled');
    } else {
      cta.removeAttribute('href');
      // An <a> without href is no longer a link to assistive technology.
      cta.setAttribute('role', 'link');
      cta.setAttribute('aria-disabled', 'true');
    }
  };

  const stay = buildStayFields({
    labels,
    limits: DEFAULT_LIMITS,
    lang,
    selection,
    testIdPrefix: BLOCK,
    onChange: syncCta,
  });
  stay.dates.label.title = labels.dates;
  const flyouts = createFlyouts(root, [stay.dates, stay.guests], { fitViewport: true, topInset: headerBottom });
  stay.connect(flyouts);

  const divider = el('span', `${BAR}-divider`);
  divider.setAttribute('aria-hidden', 'true');
  const fields = el('div', `${BAR}-fields`);
  fields.append(stay.dates.root, divider, stay.guests.root);
  root.append(fields, cta);

  syncCta();
  return { root, flyouts };
}
