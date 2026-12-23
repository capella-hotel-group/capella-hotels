import decorate from './accordion';

jest.mock(
  '@/app/scripts.js',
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

function buildBlock(
  items: Array<[string, string, string?]>,
  {
    editor = false,
    expandFirstItem = true,
    includeExpandFirstItem = true,
    legacyOrder = false,
  }: { editor?: boolean; expandFirstItem?: boolean; includeExpandFirstItem?: boolean; legacyOrder?: boolean } = {},
): HTMLElement {
  const block = document.createElement('div');
  block.className = 'accordion';
  const container = document.createElement('div');
  if (editor) container.className = 'adobe-ue-edit';
  const itemAttr = editor ? ' data-aue-model="accordion-item"' : '';
  block.innerHTML = [
    '<div><div>faq-anchor</div></div>',
    '<div><div>faq-test</div></div>',
    '<div><div><p>Good to know</p></div></div>',
    ...(includeExpandFirstItem ? [`<div><div>${expandFirstItem}</div></div>`] : []),
    ...items.map(([first, second, third]) => {
      if (legacyOrder || (!editor && third === undefined)) {
        return `<div${itemAttr}><div>${first}</div><div><p>${second}</p></div>${third === undefined ? '' : `<div>${third}</div>`}</div>`;
      }
      const number = editor && third === undefined ? '' : first;
      const question = editor && third === undefined ? first : second;
      const answer = editor && third === undefined ? second : third || '';
      return `<div${itemAttr}><div>${number}</div><div>${question}</div><div><p>${answer}</p></div></div>`;
    }),
  ].join('');
  container.append(block);
  document.body.append(container);
  return block;
}

const triggers = (block: HTMLElement): HTMLButtonElement[] => [
  ...block.querySelectorAll<HTMLButtonElement>('.accordion-trigger'),
];

describe('accordion', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens only the first item on load and wires the disclosure attributes', () => {
    const block = buildBlock([
      ['Q1', 'A1'],
      ['Q2', 'A2'],
    ]);
    decorate(block);

    const [first, second] = triggers(block);
    expect(first!.getAttribute('aria-expanded')).toBe('true');
    expect(second!.getAttribute('aria-expanded')).toBe('false');
    const panel = block.querySelector<HTMLElement>(`#${first!.getAttribute('aria-controls')}`);
    expect(panel!.hasAttribute('inert')).toBe(false);
    expect(panel!.getAttribute('aria-labelledby')).toBe(first!.id);
    expect(block.querySelectorAll('.accordion-answer')[1]!.hasAttribute('inert')).toBe(true);
  });

  it('starts all items closed when expand first item is disabled', () => {
    const block = buildBlock(
      [
        ['Q1', 'A1'],
        ['Q2', 'A2'],
      ],
      { expandFirstItem: false },
    );
    decorate(block);

    expect(triggers(block).every((trigger) => trigger.getAttribute('aria-expanded') === 'false')).toBe(true);
  });

  it('keeps the first item open when the setting is absent from older content', () => {
    const block = buildBlock([['Q1', 'A1']], { includeExpandFirstItem: false });
    decorate(block);

    expect(triggers(block)[0]!.getAttribute('aria-expanded')).toBe('true');
  });

  it('renders a separate item number and leaves blank or absent numbers unnumbered', () => {
    const block = buildBlock([
      ['07', '<p>Q1</p>', 'A1'],
      ['<p>08</p>', '<p>Q2</p>', 'A2'],
      ['', '<p>Q2</p>', 'A2'],
      ['<p>07. Q3</p>', 'A3'],
    ]);
    decorate(block);

    const [authored, richTextNumber, blank, legacy] = triggers(block);
    expect(authored!.querySelector('.accordion-number')!.textContent).toBe('07.');
    expect(authored!.querySelector('.accordion-question-text')!.textContent).toBe('Q1');
    expect(richTextNumber!.querySelector('.accordion-number')!.textContent).toBe('08.');
    expect(richTextNumber!.querySelector('.accordion-question-text')!.textContent).toBe('Q2');
    expect(blank!.querySelector('.accordion-number')!.textContent).toBe('');
    expect(legacy!.querySelector('.accordion-number')).toBeNull();
    expect(legacy!.querySelector('.accordion-question-text')!.textContent).toBe('07. Q3');
  });

  it('keeps existing question-answer-number rows working', () => {
    const block = buildBlock(
      [
        ['Q1', 'A1', '08'],
        ['<p>2024</p>', 'A2', '09'],
      ],
      { legacyOrder: true },
    );
    decorate(block);

    expect(triggers(block)[0]!.querySelector('.accordion-number')!.textContent).toBe('08.');
    expect(triggers(block)[0]!.querySelector('.accordion-question-text')!.textContent).toBe('Q1');
    expect(triggers(block)[1]!.querySelector('.accordion-number')!.textContent).toBe('09.');
    expect(triggers(block)[1]!.querySelector('.accordion-question-text')!.textContent).toBe('2024');
    expect(block.querySelector('.accordion-answer-content')!.textContent).toContain('A1');
  });

  it('toggles an item on click', () => {
    const block = buildBlock([
      ['Q1', 'A1'],
      ['Q2', 'A2'],
    ]);
    decorate(block);
    const [first, second] = triggers(block);

    second!.click();
    expect(second!.getAttribute('aria-expanded')).toBe('true');
    first!.click();
    expect(first!.getAttribute('aria-expanded')).toBe('false');
    expect(block.querySelector<HTMLElement>(`#${first!.getAttribute('aria-controls')}`).hasAttribute('inert')).toBe(
      true,
    );
  });

  it('consumes the identity rows and keeps the heading row in place', () => {
    const block = buildBlock([['Q1', 'A1']]);
    decorate(block);

    expect(block.id).toBe('faq-anchor');
    expect(block.dataset.testId).toBe('faq-test');
    expect(block.querySelector('.accordion-heading-title')?.tagName).toBe('H2');
    expect(block.querySelector('.accordion-heading')!.textContent).toBe('Good to know');
    expect(block.querySelectorAll('.accordion-hidden')).toHaveLength(2);
    expect([...block.children].some((row) => row.textContent.trim().toLowerCase() === 'true')).toBe(false);
  });

  it('renders rich-text heading paragraphs as lines inside one semantic heading', () => {
    const block = buildBlock([['Q1', 'A1']]);
    const headingSource = block.children[2]!.querySelector('div')!;
    headingSource.innerHTML = '<p>Good <strong>to</strong> know</p><p>What to expect</p>';
    headingSource.setAttribute('data-aue-prop', 'heading');
    decorate(block);

    const heading = block.querySelector('.accordion-heading-title')!;
    expect(heading.tagName).toBe('H2');
    expect(heading.querySelectorAll('.accordion-heading-line')).toHaveLength(2);
    expect(heading.querySelector('strong')?.textContent).toBe('to');
    expect(heading.getAttribute('data-aue-prop')).toBe('heading');
  });

  it('renders the heading and retains the code-assigned test id without a legacy test id row', () => {
    const block = buildBlock([['Q1', 'A1']]);
    block.children[1]!.remove();
    decorate(block);

    expect(block.id).toBe('faq-anchor');
    expect(block.dataset.testid).toBe('accordion');
    expect(block.querySelector('.accordion-heading')!.textContent).toBe('Good to know');
    expect(triggers(block)[0]!.getAttribute('aria-expanded')).toBe('true');
  });

  it('skips empty published items but keeps an empty editor item with a placeholder', () => {
    const published = buildBlock([
      ['', 'orphan answer'],
      ['Q1', 'A1'],
    ]);
    decorate(published);
    expect(published.querySelectorAll('.accordion-item')).toHaveLength(1);

    const editor = buildBlock([['', '']], { editor: true });
    decorate(editor);
    expect(editor.querySelector('.accordion-question-text')!.textContent).toBe('New question');
  });

  it('opens the item that gets selected in the editor', () => {
    const block = buildBlock(
      [
        ['Q1', 'A1'],
        ['Q2', 'A2'],
      ],
      { editor: true },
    );
    decorate(block);

    block.querySelectorAll('.accordion-item')[1]!.dispatchEvent(new Event('aue:ui-select', { bubbles: true }));
    expect(triggers(block)[1]!.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the expand-first setting row available in the editor', () => {
    const block = buildBlock([['Q1', 'A1']], { editor: true });
    decorate(block);

    expect([...block.children].some((row) => row.textContent.trim().toLowerCase() === 'true')).toBe(true);
  });
});
