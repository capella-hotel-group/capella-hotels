import decorate from './menu-v1';

jest.mock(
  '@/app/scripts',
  () => ({
    moveInstrumentation: (source: HTMLElement, target: HTMLElement | null) => {
      [...source.attributes]
        .filter(({ name }) => name.startsWith('data-aue-'))
        .forEach(({ name, value }) => {
          target?.setAttribute(name, value);
          source.removeAttribute(name);
        });
    },
  }),
  { virtual: true },
);

const picture = (src: string): string => `<p><picture><img src="${src}" alt=""></picture></p>`;
const link = (href: string): string => `<p><a href="${href}">${href}</a></p>`;
const text = (value: string): string => `<p>${value}</p>`;

/** A multifield whose entries carry several filled fields: a flat run separated by `<hr>`. */
const flat = (entries: string[][]): string => `<hr>${entries.map((fields) => fields.join('')).join('<hr>')}<hr>`;

interface Fields {
  title?: string;
  cta?: string;
  accolades?: string;
  details?: string;
  socials?: string;
  menus?: string;
}

// One single-cell row per model field: id, eyebrow, title, description, cta group,
// accolades, details, social label, socials, menu label, menus.
function render({
  title = 'A MODERN EXPRESSION<br>OF CANTONESE GRACE',
  cta = '<p>Book your table</p><p><a href="/book">/book</a></p><p>false</p>',
  accolades = flat([
    [picture('tatler.png'), text('Tatler Best Spotlight 2026'), text('Tatler Best'), text('Spotlight, 2026')],
    [picture('pearl.png'), text('Black Pearl'), text('Black Pearl')],
  ]),
  details = flat([
    [text('Cuisine'), text('Modern Cantonese')],
    [text('Lunch'), text('Daily, 12 pm to 2.30 pm')],
  ]),
  socials = flat([
    [picture('ig.svg'), text('Cassia on Instagram'), link('https://instagram.com/cassia')],
    [picture('fb.svg'), text('Cassia on Facebook')],
  ]),
  menus = flat([
    [text('A La Carte'), link('/a-la-carte.pdf'), text('true')],
    [text('Set Menu'), link('/set-menu.pdf'), text('false')],
  ]),
}: Fields = {}): HTMLElement {
  const cells = [
    'cassia-intro',
    'Modern Cantonese',
    title,
    'Set within the dining room.',
    cta,
    accolades,
    details,
    'Follow Cassia',
    socials,
    'Menu',
    menus,
  ];
  document.body.innerHTML = `<div class="menu-v1">${cells.map((cell) => `<div><div>${cell}</div></div>`).join('')}</div>`;
  const block = document.querySelector<HTMLElement>('.menu-v1')!;
  decorate(block);
  return block;
}

describe('menu-v1', () => {
  it('renders the heading as an h2 with one span per authored line', () => {
    const block = render({ title: '<p>A MODERN</p><p>EXPRESSION OF<br>CANTONESE GRACE</p>' });
    const heading = block.querySelector('h2.menu-v1-title')!;

    expect([...heading.children].map((line) => [line.tagName, line.textContent])).toEqual([
      ['SPAN', 'A MODERN'],
      ['SPAN', 'EXPRESSION OF'],
      ['SPAN', 'CANTONESE GRACE'],
    ]);
    expect(block.id).toBe('cassia-intro');
    expect(block.querySelector('.menu-v1-eyebrow')?.textContent).toBe('Modern Cantonese');
  });

  it('reads each multifield entry, using the authored alt text and dropping empty subtitles', () => {
    const block = render();

    const accolades = [...block.querySelectorAll('.menu-v1-accolade')];
    expect(accolades.map((item) => item.querySelector('img')?.alt)).toEqual([
      'Tatler Best Spotlight 2026',
      'Black Pearl',
    ]);
    expect(accolades.map((item) => item.querySelector('.menu-v1-accolade-title')?.textContent)).toEqual([
      'Tatler Best',
      'Black Pearl',
    ]);
    expect(accolades[1]!.querySelector('.menu-v1-accolade-subtitle')).toBeNull();

    const rows = [...block.querySelectorAll('.menu-v1-details > .menu-v1-row')];
    expect(rows.map((row) => [row.querySelector('dt')?.textContent, row.querySelector('dd')?.textContent])).toEqual([
      ['Cuisine', 'Modern Cantonese'],
      ['Lunch', 'Daily, 12 pm to 2.30 pm'],
      ['Follow Cassia', ''],
      ['Menu', 'A La CarteSet Menu'],
    ]);

    // the Facebook entry has no link yet, so only Instagram is rendered
    const socials = [...block.querySelectorAll<HTMLAnchorElement>('[data-testid="menu-v1-social-link"]')];
    expect(
      socials.map((anchor) => [anchor.getAttribute('href'), anchor.target, anchor.querySelector('img')?.alt]),
    ).toEqual([['https://instagram.com/cassia', '_blank', 'Cassia on Instagram']]);

    const menus = [...block.querySelectorAll<HTMLAnchorElement>('[data-testid="menu-v1-menu-link"]')];
    expect(menus.map((anchor) => [anchor.textContent, anchor.getAttribute('href'), anchor.target])).toEqual([
      ['A La Carte', '/a-la-carte.pdf', '_blank'],
      ['Set Menu', '/set-menu.pdf', ''],
    ]);
  });

  it('reads a multifield delivered as a list, one field per entry', () => {
    const block = render({ details: '<ul><li>Cuisine</li><li>Dinner</li></ul>', socials: '', menus: '' });

    expect([...block.querySelectorAll('.menu-v1-row dt')].map((term) => term.textContent)).toEqual([
      'Cuisine',
      'Dinner',
    ]);
    expect(block.querySelector('.menu-v1-row-social')).toBeNull();
    expect(block.querySelector('.menu-v1-row-menus')).toBeNull();
  });

  it('renders the booking CTA only when both its label and URL are set', () => {
    const withCta = render().querySelector<HTMLAnchorElement>('[data-testid="menu-v1-booking-cta"]')!;
    expect(withCta.textContent).toBe('Book your table');
    expect(withCta.getAttribute('href')).toBe('/book');
    expect(withCta.hasAttribute('target')).toBe(false);

    expect(render({ cta: '<p>Book your table</p><p>false</p>' }).querySelector('.menu-v1-cta')).toBeNull();
  });
});
