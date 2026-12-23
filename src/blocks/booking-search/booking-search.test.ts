import decorate from './booking-search';

jest.mock('@/app/scripts', () => ({ getPageLang: () => 'en' }));
jest.mock('@/app/aem.js', () => ({ loadCSS: jest.fn().mockResolvedValue(undefined) }));

const row = (...cells: string[]): string => `<div>${cells.map((cell) => `<div><p>${cell}</p></div>`).join('')}</div>`;

/** Builds a decorated block from field rows in the `ROW` order of `lib/parse.ts`, plus two location rows. */
async function render({ showLocation = true, hotelId = '' } = {}): Promise<HTMLElement> {
  const fields = [
    'LOCATION',
    'ARRIVAL/DEPARTURE',
    'GUEST',
    'GUESTS',
    'Adult',
    'Children',
    'Check rates',
    'https://be.synxis.com/',
    'true',
    'Done',
    '6',
    '3',
    String(showLocation),
    hotelId,
    '',
  ];
  const block = document.createElement('div');
  block.innerHTML = [...fields.map((cell) => row(cell)), row('Singapore', '75985'), row('Shanghai', '77645')].join('');
  document.body.append(block);
  await decorate(block);
  return block;
}

const all = (block: HTMLElement, id: string): HTMLElement[] => [
  ...block.querySelectorAll<HTMLElement>(`[data-testid="booking-search-${id}"]`),
];

function get(block: HTMLElement, id: string): HTMLElement {
  const [node] = all(block, id);
  if (!node) throw new Error(`Missing booking-search-${id}`);
  return node;
}

const panelOf = (trigger: HTMLElement): HTMLElement => {
  const panel = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
  if (!panel) throw new Error('Trigger controls no panel');
  return panel;
};

function expectOpen(trigger: HTMLElement, open: boolean): void {
  expect(trigger.getAttribute('aria-expanded')).toBe(String(open));
  expect(panelOf(trigger).hidden).toBe(!open);
}

/** Picks Sunday 10 and Tuesday 12 January 2027 in the calendar. */
function pickDates(block: HTMLElement): void {
  get(block, 'dates').click();
  ['Sunday, January 10, 2027', 'Tuesday, January 12, 2027'].forEach((label) => {
    const day = block.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!day) throw new Error(`Missing day ${label}`);
    day.click();
  });
}

const KINDS = ['location', 'dates', 'guests'] as const;

describe('booking-search', () => {
  beforeAll(() => {
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 0, 5, 12));
  });

  afterEach(() => {
    jest.useRealTimers();
    document.body.innerHTML = '';
  });

  it('keeps every test id', async () => {
    const block = await render();

    expect(block.dataset.testid).toBe('booking-search');
    [
      'location',
      'dates',
      'guests',
      'submit',
      'calendar-previous',
      'calendar-next',
      'adults-decrease',
      'adults-increase',
      'children-decrease',
      'children-increase',
    ].forEach((id) => expect([id, all(block, id).length]).toEqual([id, 1]));
    ['dates', 'guests'].forEach((kind) => {
      expect(panelOf(get(block, kind)).querySelector('[data-testid="booking-search-done"]')).not.toBeNull();
    });
  });

  it('links triggers to panels', async () => {
    const block = await render();

    KINDS.forEach((kind) => {
      const trigger = get(block, kind);
      expectOpen(trigger, false);
      expect(trigger.getAttribute('aria-haspopup')).toBe(kind === 'location' ? 'listbox' : 'dialog');
    });
  });

  it('opens one panel at a time', async () => {
    const block = await render();
    const triggers = KINDS.map((kind) => get(block, kind));

    triggers.forEach((current) => {
      current.click();
      triggers.forEach((trigger) => expectOpen(trigger, trigger === current));
    });
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const block = await render();

    KINDS.forEach((kind) => {
      const trigger = get(block, kind);
      trigger.click();
      const inside = panelOf(trigger).querySelector<HTMLElement>('[role="option"], button:not(:disabled)');
      inside?.focus();
      expect(document.activeElement).toBe(inside);

      inside?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expectOpen(trigger, false);
      expect(document.activeElement).toBe(trigger);
    });
  });

  it('disables the link until complete', async () => {
    const block = await render();
    const submit = get(block, 'submit');

    expect(submit.hasAttribute('href')).toBe(false);
    expect(submit.getAttribute('aria-disabled')).toBe('true');

    // Dates alone are not enough while the location selector is shown.
    pickDates(block);

    expect(get(block, 'dates').textContent).toContain('10 Jan');
    expect(submit.hasAttribute('href')).toBe(false);
    expect(submit.getAttribute('aria-disabled')).toBe('true');
  });

  it('builds the link', async () => {
    const block = await render();

    get(block, 'location').click();
    [...block.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option) => option.textContent === 'Singapore')
      ?.click();
    pickDates(block);

    const submit = get(block, 'submit');
    expect(submit.getAttribute('href')).toBe(
      'https://be.synxis.com/?chain=21430&hotel=75985&arrive=2027-01-10&depart=2027-01-12&adult=2&child=0&locale=en-US',
    );
    expect(submit.hasAttribute('aria-disabled')).toBe(false);
    // The fixture authors checkRatesOpenInNewTab as true.
    expect(submit.getAttribute('target')).toBe('_blank');
    expect(submit.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('omits the location selector when showLocation is false', async () => {
    const block = await render({ showLocation: false, hotelId: '12345' });

    expect(all(block, 'location')).toHaveLength(0);
    expect(block.querySelector('[role="listbox"]')).toBeNull();

    pickDates(block);

    expect(get(block, 'submit').getAttribute('href')).toBe(
      'https://be.synxis.com/?chain=21430&hotel=12345&arrive=2027-01-10&depart=2027-01-12&adult=2&child=0&locale=en-US',
    );
  });
});
