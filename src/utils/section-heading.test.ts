import { toSectionHeading } from './section-heading';
import { isUniversalEditor } from '@/utils/env.js';

jest.mock('@/utils/env.js', () => ({ isUniversalEditor: jest.fn(() => false) }));

function field(html: string): HTMLElement {
  const parent = document.createElement('div');
  parent.innerHTML = `<div class="grid-title" data-testid="title">${html}</div>`;
  return parent.firstElementChild as HTMLElement;
}

describe('toSectionHeading', () => {
  afterEach(() => jest.mocked(isUniversalEditor).mockReturnValue(false));

  it('replaces the field with an h2 whose paragraphs become line spans', () => {
    const title = field('<p>Explore <em>Capella</em></p><p>Experiences</p>');
    const parent = title.parentElement!;
    const heading = toSectionHeading(title, 'grid-title-line');
    expect(heading.tagName).toBe('H2');
    expect(parent.firstElementChild).toBe(heading);
    expect(heading.className).toBe('grid-title');
    expect((heading as HTMLElement).dataset.testid).toBe('title');
    expect(heading.innerHTML).toBe(
      '<span class="grid-title-line">Explore <em>Capella</em></span><span class="grid-title-line">Experiences</span>',
    );
  });

  it('keeps an authored heading instead of nesting a second one', () => {
    const title = field('<h2>Experiences</h2>');
    expect(toSectionHeading(title, 'grid-title-line')).toBe(title);
    expect(title.hasAttribute('role')).toBe(false);
  });

  it('keeps the authored richtext in Universal Editor and exposes it as a level 2 heading', () => {
    jest.mocked(isUniversalEditor).mockReturnValue(true);
    const title = field('<p>Experiences</p>');
    expect(toSectionHeading(title, 'grid-title-line')).toBe(title);
    expect(title.getAttribute('role')).toBe('heading');
    expect(title.getAttribute('aria-level')).toBe('2');
    expect(title.innerHTML).toBe('<p>Experiences</p>');
  });
});
