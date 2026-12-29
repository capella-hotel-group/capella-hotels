import decorate from './separator';

function createBlock(values: string[]): HTMLElement {
  const block = document.createElement('div');
  block.className = 'separator block';
  block.innerHTML = values.map((value) => `<div><div>${value}</div></div>`).join('');
  document.body.append(block);
  return block;
}

describe('separator', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('sets the block test id without interpreting legacy author settings', () => {
    const block = createBlock(['30px', '80px', 'true']);
    const authoredRows = [...block.children];

    decorate(block);

    expect([...block.children]).toEqual(authoredRows);
    expect(block.classList.contains('separator--with-line')).toBe(false);
    expect(block.dataset.testid).toBe('separator');
  });

  it('preserves all legacy authored rows without applying old visibility settings', () => {
    const block = createBlock(['30px', '80px', 'false', 'true']);
    const authoredRows = [...block.children];

    decorate(block);

    expect([...block.children]).toEqual(authoredRows);
    expect(block.classList.contains('separator--publish-hidden')).toBe(false);
    expect(block.classList.contains('separator--with-line')).toBe(false);
  });
});
