jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: () => {} }));

import decorate from './text-with-image';

function buildBlock(classes = 'image-right', variant = 'little-stars'): HTMLElement {
  const block = document.createElement('div');
  block.className = `text-with-image ${classes}`;
  block.innerHTML =
    '<div><div>Eyebrow</div></div>' +
    '<div><div><p>THE GIFT OF</p><p>EXPERIENCES</p></div></div>' +
    '<div><div><p>Copy</p></div></div>' +
    '<div><div><p>Details</p><p><a href="/x">/x</a></p><p>false</p></div></div>' +
    `<div><div>${variant}</div></div>` +
    '<div><div><picture><img src="/a.jpg" alt="A"></picture></div></div>' +
    '<div><div></div></div>';
  document.body.append(block);
  return block;
}

describe('text-with-image title', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.matchMedia = jest.fn().mockReturnValue({ matches: false, addEventListener: jest.fn() });
  });

  it('renders the title text as a hidden h2 and the visible title as a non-heading', () => {
    const block = buildBlock();
    decorate(block);
    const headings = block.querySelectorAll('h1, h2, h3, h4, h5, h6');
    expect(headings).toHaveLength(1);
    expect(headings[0]?.className).toBe('text-with-image-seo-heading');
    expect(headings[0]?.textContent).toBe('THE GIFT OF EXPERIENCES');
    const title = block.querySelector('.text-col > p.title');
    expect(title?.innerHTML).toBe('THE GIFT OF<br>EXPERIENCES');
    expect(title?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('text-with-image image link', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.matchMedia = jest.fn().mockReturnValue({ matches: false, addEventListener: jest.fn() });
  });

  it.each([['little-stars'], ['gift-card']])('links the %s image to the CTA by default', (variant) => {
    const block = buildBlock('image-right', variant);
    decorate(block);
    const link = block.querySelector<HTMLAnchorElement>('.image-col > a.image-link');
    expect(link?.getAttribute('href')).toBe('/x');
    expect(link?.querySelector('img')).not.toBeNull();
  });

  it.each([['little-stars'], ['gift-card']])('leaves the %s image unlinked when disabled', (variant) => {
    const block = buildBlock('image-right noimagelink', variant);
    decorate(block);
    expect(block.querySelector('.image-link')).toBeNull();
    expect(block.querySelector('.image-col img')).not.toBeNull();
    expect(block.querySelector<HTMLAnchorElement>('.text-col .cta-link')?.getAttribute('href')).toBe('/x');
  });

  it('keeps the image-left layout when the option is combined with it', () => {
    const block = buildBlock('image-left noimagelink');
    decorate(block);
    expect(block.classList.contains('image-left')).toBe(true);
    expect(block.querySelector('.image-link')).toBeNull();
  });

  it('reads the option from the Universal Editor classes field', () => {
    const block = buildBlock('');
    block.insertAdjacentHTML('beforeend', '<div><div data-aue-prop="classes">image-left, noimagelink</div></div>');
    decorate(block);
    expect(block.classList.contains('image-left')).toBe(true);
    expect(block.querySelector('.image-link')).toBeNull();
  });
});
