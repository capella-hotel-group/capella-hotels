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

interface FieldOptions {
  title?: string;
  cta?: string;
  socialLabel?: string;
}

// Block fields in model order: id, dataTestId, eyebrow, title, description, cta group,
// social row label, menu row label. Empty fields still emit their row.
function fieldRows({
  title = '<p>A MODERN EXPRESSION<br>OF CANTONESE GRACE</p>',
  cta = '<p>Book your table</p><p><a href="/book">/book</a></p><p>false</p>',
  socialLabel = 'Follow Cassia',
}: FieldOptions = {}): string {
  return ['cassia-intro', '', 'Modern Cantonese', title, '<p>Set within the dining room.</p>', cta, socialLabel, 'Menu']
    .map((cell) => `<div><div>${cell}</div></div>`)
    .join('');
}

const ACCOLADE =
  '<div><div><picture><img src="tatler.png" alt="Tatler Best"></picture></div><div>Tatler Best</div><div>Spotlight, 2026</div></div>';
const INFO = '<div><div>Cuisine</div><div>Modern Cantonese</div></div>';
const SOCIAL =
  '<div><div><picture><img src="ig.svg" alt="Cassia on Instagram"></picture></div><div><a href="https://instagram.com/cassia">https://instagram.com/cassia</a></div></div>';
const MENU = (label: string, href = `/${label}`) =>
  `<div><div><p>${label}</p>${href ? `<p><a href="${href}">${href}</a></p>` : ''}<p>true</p></div></div>`;

function render(html: string): HTMLElement {
  document.body.innerHTML = `<div class="menu-v1">${html}</div>`;
  const block = document.querySelector<HTMLElement>('.menu-v1')!;
  decorate(block);
  return block;
}

describe('menu-v1', () => {
  it('renders the heading as an h2 with one span per authored line', () => {
    const block = render(fieldRows({ title: '<p>A MODERN</p><p>EXPRESSION OF<br>CANTONESE GRACE</p>' }));
    const heading = block.querySelector('h2.menu-v1-title')!;

    expect([...heading.children].map((line) => [line.tagName, line.textContent])).toEqual([
      ['SPAN', 'A MODERN'],
      ['SPAN', 'EXPRESSION OF'],
      ['SPAN', 'CANTONESE GRACE'],
    ]);
    expect(block.id).toBe('cassia-intro');
    expect(block.querySelector('.menu-v1-eyebrow')?.textContent).toBe('Modern Cantonese');
  });

  it('sorts items by what they hold, whatever order they are authored in', () => {
    const block = render(fieldRows() + MENU('A La Carte') + SOCIAL + INFO + ACCOLADE + MENU('Set Menu'));

    const accolade = block.querySelector('.menu-v1-accolade')!;
    expect(accolade.querySelector('img')?.alt).toBe('Tatler Best');
    expect(accolade.querySelector('.menu-v1-accolade-title')?.textContent).toBe('Tatler Best');
    expect(accolade.querySelector('.menu-v1-accolade-subtitle')?.textContent).toBe('Spotlight, 2026');

    const rows = [...block.querySelectorAll('.menu-v1-details > .menu-v1-row')];
    expect(rows.map((row) => row.querySelector('dt')?.textContent)).toEqual(['Cuisine', 'Follow Cassia', 'Menu']);
    expect(rows[0]!.querySelector('dd')?.textContent).toBe('Modern Cantonese');

    const social = block.querySelector<HTMLAnchorElement>('[data-testid="menu-v1-social-link"]')!;
    expect(social.getAttribute('href')).toBe('https://instagram.com/cassia');
    expect(social.target).toBe('_blank');
    expect(social.rel).toBe('noopener noreferrer');

    const menus = [...block.querySelectorAll<HTMLAnchorElement>('[data-testid="menu-v1-menu-link"]')];
    expect(menus.map((link) => [link.textContent, link.getAttribute('href'), link.target])).toEqual([
      ['A La Carte', '/A La Carte', '_blank'],
      ['Set Menu', '/Set Menu', '_blank'],
    ]);
  });

  it('renders the booking CTA only when both its label and URL are set', () => {
    const withCta = render(fieldRows() + INFO);
    const cta = withCta.querySelector<HTMLAnchorElement>('[data-testid="menu-v1-booking-cta"]')!;
    expect(cta.textContent).toBe('Book your table');
    expect(cta.getAttribute('href')).toBe('/book');
    expect(cta.hasAttribute('target')).toBe(false);

    const labelOnly = render(fieldRows({ cta: '<p>Book your table</p><p>false</p>' }) + INFO);
    expect(labelOnly.querySelector('.menu-v1-cta')).toBeNull();
  });

  it('drops menu links without a URL and the social row without icons on the published page', () => {
    const block = render(fieldRows() + INFO + MENU('Draft', ''));

    expect(block.querySelector('.menu-v1-row-social')).toBeNull();
    expect(block.querySelector('.menu-v1-row-menus')).toBeNull();
    expect(block.querySelectorAll('.menu-v1-row')).toHaveLength(1);
  });
});
