import decorate from './menu-v2';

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

interface CardOptions {
  title?: string;
  description?: string;
  link?: string;
  model?: boolean;
}

function card({
  title = 'Dim Sum',
  description = 'Served daily.',
  link = '',
  model = false,
}: CardOptions = {}): string {
  const attrs = model ? ' data-aue-model="menu-v2-card"' : '';
  return `<div${attrs}>
    <div><picture><img src="/card.jpg" alt="Dim sum in a steamer"></picture></div>
    <div>${title}</div>
    <div>${description}</div>
    <div>${link}</div>
  </div>`;
}

function render(heading: string, cards: string[]): HTMLElement {
  const block = document.createElement('div');
  block.className = 'menu-v2';
  block.innerHTML = `<div><div>menus</div></div>
    <div><div>${heading}</div></div>
    <div><div><p>A menu for every moment.</p></div></div>
    ${cards.join('')}`;
  document.body.replaceChildren(block);
  decorate(block);
  return block;
}

describe('menu-v2', () => {
  it('builds the intro and one list item per card', () => {
    const block = render('Menus', [card(), card({ title: 'Tea' })]);

    expect(block.id).toBe('menus');
    expect(block.dataset.testid).toBe('menu-v2');
    expect(block.querySelector('.menu-v2-intro h2')?.textContent).toBe('Menus');
    expect(block.querySelector('.menu-v2-carousel')?.getAttribute('aria-label')).toBe('Menus');
    const titles = [...block.querySelectorAll('[role="listitem"] h3')].map((h3) => h3.textContent);
    expect(titles).toEqual(['Dim Sum', 'Tea']);
  });

  it('hides an empty section heading instead of rendering an empty H2', () => {
    const block = render('', [card()]);

    expect(block.querySelector('h2')).toBeNull();
    expect(block.querySelector('.menu-v2-heading-row')?.classList).toContain('menu-v2-hidden');
  });

  it('falls back to "View Menu" for a link authored without a label', () => {
    const url = 'https://www.capellahotels.com/menu.pdf';
    const block = render('Menus', [
      card({ link: `<p class="button-container"><a class="button" href="${url}">${url}</a></p>` }),
    ]);
    const link = block.querySelector<HTMLAnchorElement>('.menu-v2-card-link');

    expect(link?.textContent).toBe('View Menu');
    expect(link?.getAttribute('aria-label')).toBe('View Menu: Dim Sum');
    expect(link?.classList).not.toContain('button');
    expect(link?.dataset.testid).toBe('menu-v2-card-link');
  });

  it('hides the description and link cells when they are empty', () => {
    const block = render('Menus', [card({ description: '' })]);

    expect(block.querySelector('.menu-v2-card-description')?.classList).toContain('menu-v2-hidden');
    expect(block.querySelector('.menu-v2-card-cta')).toBeNull();
  });

  it('keeps a freshly added, still empty card from the editor', () => {
    const block = render('Menus', [card({ model: true, title: '', description: '' })]);

    expect(block.querySelectorAll('.menu-v2-card')).toHaveLength(1);
  });

  it('starts with the previous arrow hidden', () => {
    const block = render('Menus', [card(), card()]);

    expect(block.querySelector<HTMLButtonElement>('[data-testid="menu-v2-previous"]')?.disabled).toBe(true);
  });
});
