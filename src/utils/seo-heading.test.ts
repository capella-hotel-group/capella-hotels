import { takeSeoHeading } from './seo-heading';

function block(html: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

describe('takeSeoHeading', () => {
  it('detaches the h1 row and tags the heading with the block class', () => {
    const el = block('<div><div>a</div></div><div><div><h1>Capella</h1></div></div>');
    const heading = takeSeoHeading(el, 'hero-x');
    expect(heading?.textContent).toBe('Capella');
    expect(heading?.classList.contains('hero-x-seo-heading')).toBe(true);
    expect(el.children).toHaveLength(1);
  });

  it('returns null when no row holds a non-empty h1', () => {
    const el = block('<div><div>h1</div></div><div><div><h1> </h1></div></div>');
    expect(takeSeoHeading(el, 'hero-x')).toBeNull();
    expect(el.children).toHaveLength(2);
  });

  it('drops the heading but still removes its row when the page already has another h1', () => {
    document.body.innerHTML =
      '<main><h1>Visible title</h1><div id="b"><div><div><h1>Hidden</h1></div></div></div></main>';
    const el = document.getElementById('b')!;
    expect(takeSeoHeading(el, 'hero-x')).toBeNull();
    expect(el.children).toHaveLength(0);
  });

  it('keeps the heading when the only h1 on the page is its own', () => {
    document.body.innerHTML = '<main><div id="b"><div><div><h1>Capella</h1></div></div></div></main>';
    expect(takeSeoHeading(document.getElementById('b')!, 'hero-x')?.textContent).toBe('Capella');
    document.body.innerHTML = '';
  });

  it('ignores rows before startIndex', () => {
    const el = block('<div><div><h1>Rich text</h1></div></div><div><div>x</div></div>');
    expect(takeSeoHeading(el, 'hero-x', 1)).toBeNull();
    expect(el.children).toHaveLength(2);
  });
});
