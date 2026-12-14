jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: () => {} }));

import decorate from './text-with-image';

function buildBlock(): HTMLElement {
  const block = document.createElement('div');
  block.className = 'text-with-image image-right';
  block.innerHTML =
    '<div><div>Eyebrow</div></div>' +
    '<div><div><p>THE GIFT OF</p><p>EXPERIENCES</p></div></div>' +
    '<div><div><p>Copy</p></div></div>' +
    '<div><div><p>Details</p><p><a href="/x">/x</a></p><p>false</p></div></div>' +
    '<div><div>little-stars</div></div>' +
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
