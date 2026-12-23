import type { AccommodationConfig } from './parse';

jest.mock('@/app/scripts', () => ({ getPageLang: () => 'en' }));

type Bar = typeof import('./accommodation-bar');

const CTA_URL = 'https://be.synxis.com/?hotel=75985';

const config = (overrides: Partial<AccommodationConfig['labels']> = {}, ctaUrl = CTA_URL): AccommodationConfig => ({
  labels: {
    dates: 'ARRIVAL/DEPARTURE',
    guestPlural: 'GUESTS',
    guestSingular: 'GUEST',
    adults: 'Adult',
    children: 'Children',
    done: 'Done',
    cta: 'CHECK AVAILABILITY',
    ...overrides,
  },
  ctaUrl,
});

const byId = (name: string): HTMLElement =>
  document.querySelector(`[data-testid="hero-banner-overview-${name}"]`) as HTMLElement;

const press = (name: string, times = 1): void => {
  for (let i = 0; i < times; i += 1) byId(name).click();
};

const pickDates = (): void => {
  byId('dates').click();
  for (const day of ['2027-01-10', '2027-01-12']) {
    document.querySelector<HTMLElement>(`[data-date="${day}"]`)?.click();
  }
};

describe('accommodation bar', () => {
  let buildAccommodationBar: Bar['buildAccommodationBar'];
  let buildStayUrl: Bar['buildStayUrl'];

  const mount = (value = config()): HTMLElement => {
    const { root } = buildAccommodationBar(value);
    document.body.append(root);
    return root;
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 0, 5));
    document.body.innerHTML = '';
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    ({ buildAccommodationBar, buildStayUrl } = await import('./accommodation-bar'));
  });

  afterEach(() => jest.useRealTimers());

  it('renders the bar with its test ids', () => {
    const root = mount();

    expect(root.classList.contains('hero-floating-bar')).toBe(true);
    expect(root.classList.contains('booking-controls')).toBe(true);
    expect(root.dataset.testid).toBe('hero-banner-overview-floating-bar');
    expect(byId('dates')).not.toBeNull();
    expect(byId('guests')).not.toBeNull();
    expect(byId('booking-cta').textContent).toBe('CHECK AVAILABILITY');
  });

  it('shows 2 GUESTS initially', () => {
    mount();
    expect(byId('guests').textContent).toBe('2 GUESTS');
  });

  it('uses 1 GUEST for one guest', () => {
    mount();
    byId('guests').click();
    press('adults-decrease');
    expect(byId('guests').textContent).toBe('1 GUEST');
  });

  it('CTA has no href and is aria-disabled until both dates are set', () => {
    mount();
    const cta = byId('booking-cta');
    expect(cta.hasAttribute('href')).toBe(false);
    expect(cta.getAttribute('aria-disabled')).toBe('true');

    byId('dates').click();
    document.querySelector<HTMLElement>('[data-date="2027-01-10"]')?.click();
    expect(cta.hasAttribute('href')).toBe(false);

    document.querySelector<HTMLElement>('[data-date="2027-01-12"]')?.click();
    expect(cta.hasAttribute('href')).toBe(true);
    expect(cta.hasAttribute('aria-disabled')).toBe(false);
  });

  it('CTA keeps the link role only while it has no href', () => {
    mount();
    expect(byId('booking-cta').getAttribute('role')).toBe('link');
    pickDates();
    expect(byId('booking-cta').hasAttribute('role')).toBe(false);
  });

  it('CTA stays disabled with an empty URL after picking dates', () => {
    mount(config({}, ''));
    pickDates();
    expect(byId('booking-cta').hasAttribute('href')).toBe(false);
    expect(byId('booking-cta').getAttribute('aria-disabled')).toBe('true');
    expect(buildStayUrl('', { arrival: new Date(), departure: new Date(), adults: 2, children: 0 }, 'en')).toBeNull();
  });

  it('keeps hotel=75985 from the authored URL and adds chain, arrive, depart, adult, child and locale', () => {
    mount();
    pickDates();
    expect(byId('booking-cta').getAttribute('href')).toBe(
      'https://be.synxis.com/?hotel=75985&chain=21430&arrive=2027-01-10&depart=2027-01-12&adult=2&child=0&locale=en-US',
    );
  });

  it('CTA has no target attribute', () => {
    mount();
    pickDates();
    expect(byId('booking-cta').hasAttribute('target')).toBe(false);
  });

  it('limits guests to 6 adults and 3 children', () => {
    mount();
    byId('guests').click();
    press('adults-increase', 10);
    press('children-increase', 10);
    expect(byId('guests').textContent).toBe('9 GUESTS');
    expect((byId('adults-increase') as HTMLButtonElement).disabled).toBe(true);
    expect((byId('children-increase') as HTMLButtonElement).disabled).toBe(true);
  });

  it('exposes the full label through title', () => {
    const long = 'A very long translated label of 40 chars';
    mount(config({ dates: long, guestPlural: long, cta: long }));

    for (const name of ['dates', 'guests']) {
      const label = byId(name).querySelector('.booking-controls-label') as HTMLElement;
      expect(label.title).toBe(label.textContent);
    }
    expect(byId('booking-cta').title).toBe(long);
  });
});
