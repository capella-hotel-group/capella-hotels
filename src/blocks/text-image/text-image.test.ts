jest.mock('@/app/scripts.js', () => ({
  moveInstrumentation(from: Element, to: Element) {
    const prop = from.getAttribute('data-aue-prop');
    if (prop) to.setAttribute('data-aue-prop', prop);
    from.removeAttribute('data-aue-prop');
  },
}));

import decorate from './text-image';

function buildBlock(...cells: string[]): HTMLElement {
  const block = document.createElement('div');
  block.className = 'text-image';
  block.innerHTML = cells.map((cell) => `<div><div>${cell}</div></div>`).join('');
  return block;
}

const picture = '<picture><img src="/photo.jpg" alt="Breakfast"></picture>';

it.each(['image-left', 'image-right'])('preserves the authored picture and CTA for %s', (position) => {
  const block = buildBlock(
    'Nourish',
    '<p>Healthy</p><p>Breakfast</p>',
    '<p>Copy</p>',
    '<p>Explore more</p><p><a href="/explore">/explore</a></p><p>true</p>',
    picture,
  );
  block.classList.add(position);
  const image = block.querySelector('picture');
  decorate(block);
  expect(block.classList.contains(position)).toBe(true);
  expect(block.dataset.testid).toBe('text-image');
  expect(block.querySelector(':scope > div.text-image-visual > picture.text-image-media')).toBe(image);
  expect(block.querySelector('h2')?.textContent).toBe('Healthy\nBreakfast');
  const link = block.querySelector<HTMLAnchorElement>('[data-testid="text-image-cta"]');
  expect(link?.textContent).toBe('Explore more');
  expect(link?.getAttribute('href')).toBe('/explore');
  expect(link?.target).toBe('_blank');
  expect(link?.rel).toContain('noopener');
});

it('keeps inline links in copy when the CTA is absent', () => {
  const block = buildBlock('', 'Title', '<p><a href="/copy">Copy</a></p>', picture);
  decorate(block);
  expect(block.querySelector('.text-image-description a')?.textContent).toBe('Copy');
  expect(block.querySelector('.text-image-cta')).toBeNull();
  expect(block.querySelector('.text-image-eyebrow')).toBeNull();
});

it('preserves editor properties when optional rows are missing', () => {
  const block = buildBlock(
    '<span data-aue-prop="classes">image-right</span>',
    '<div data-aue-prop="title"><p>First<br>Second</p></div>',
    '<div data-aue-prop="image">' + picture + '</div>',
  );
  decorate(block);
  expect(block.classList.contains('image-right')).toBe(true);
  expect(block.querySelector('h2[data-aue-prop="title"]')?.textContent).toBe('First\nSecond');
  expect(block.querySelector('.text-image-eyebrow')).toBeNull();
  expect(block.querySelector('.text-image-media img')?.closest('[hidden]')).toBeNull();
});

const cta = '<p>Explore</p><p><a href="/demo">/demo</a></p><p>true</p>';

it.each([
  { cells: ['<p>Title</p>', '<p>Copy</p>'], eyebrow: undefined, description: 'Copy' },
  { cells: ['Nourish', '<p>Title</p>'], eyebrow: 'Nourish', description: undefined },
  { cells: ['<p>Title</p>'], eyebrow: undefined, description: undefined },
  { cells: ['', '<p>Title</p>', ''], eyebrow: undefined, description: undefined },
])('separates the CTA from published fields $cells', ({ cells, eyebrow, description }) => {
  const block = buildBlock(...cells, cta, picture);
  decorate(block);
  const copy = block.querySelector('.text-image-copy')!;
  expect(copy.querySelector('h2')?.textContent).toBe('Title');
  expect(copy.querySelector('.text-image-eyebrow')?.textContent).toBe(eyebrow);
  expect(copy.querySelector('.text-image-description')?.textContent).toBe(description);
  expect(copy.querySelector('.text-image-cta')?.getAttribute('target')).toBe('_blank');
  expect(copy.textContent).not.toMatch(/true|\/demo/);
});

it('does not use editor description as the missing title', () => {
  const block = buildBlock(
    '<span data-aue-prop="eyebrow">Nourish</span>',
    '<p data-aue-prop="description">Copy</p>',
    picture,
  );
  decorate(block);
  expect(block.querySelector('h2')).toBeNull();
  expect(block.querySelector('.text-image-copy')?.textContent).toBe('NourishCopy');
  expect(block.querySelector('[data-aue-prop="description"]')?.closest('[hidden]')).toBeNull();
});

it('keeps a linked paragraph in the description when the eyebrow and CTA are omitted', () => {
  const block = buildBlock('<p>Title</p>', '<p>Copy</p><p><a href="/details">Details</a></p>', picture);
  decorate(block);
  expect(block.querySelector('.text-image-description a')?.textContent).toBe('Details');
  expect(block.querySelector('.text-image-cta')).toBeNull();
});

it('removes consumed delivery rows and duplicate text', () => {
  const block = buildBlock('Nourish', '<p>Title</p>', 'Copy', cta, picture);
  decorate(block);
  expect(block.children).toHaveLength(2);
  expect(block.querySelector('[hidden]')).toBeNull();
  expect(block.textContent).toBe('NourishTitleCopyExplore');
});

it('keeps editor metadata while removing spent wrappers and showing the image row', () => {
  const block = buildBlock(
    '<span data-aue-prop="classes">image-right</span>',
    '<div data-aue-prop="title">Title</div>',
    '<span data-richtext-resource="copy"></span>',
    picture,
  );
  const imageRow = block.lastElementChild!;
  imageRow.setAttribute('data-aue-prop', 'image');
  decorate(block);
  expect(block.querySelector('[data-aue-prop="classes"]')?.closest('[hidden]')).toBeTruthy();
  expect(block.querySelector('[data-richtext-resource="copy"]')).not.toBeNull();
  expect(block.querySelectorAll(':scope > [hidden]')).toHaveLength(2);
  expect(block.querySelector('.text-image-visual')).toBe(imageRow);
  expect(imageRow.querySelector('picture.text-image-media')).not.toBeNull();
  expect(imageRow.hasAttribute('hidden')).toBe(false);
  expect(block.querySelector('h2[data-aue-prop="title"]')?.textContent).toBe('Title');
});

describe('scroll reveal', () => {
  const { IntersectionObserver, matchMedia } = window;
  let intersect: (target: Element, ratio: number) => Promise<void>;
  const unobserve = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });
    window.IntersectionObserver = jest.fn().mockImplementation((callback) => {
      intersect = (target, ratio) => callback([{ target, isIntersecting: true, intersectionRatio: ratio }]);
      return { observe: jest.fn(), unobserve };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    window.IntersectionObserver = IntersectionObserver;
    window.matchMedia = matchMedia;
    unobserve.mockClear();
  });

  it('reveals only the elements that have entered the viewport', async () => {
    // jsdom does not lay out text ranges.
    const range = document.createRange();
    range.getBoundingClientRect = jest.fn().mockReturnValue({ top: 0 });
    jest.spyOn(document, 'createRange').mockReturnValue(range);
    const block = buildBlock('Families', 'Title', 'Copy', cta, picture);
    decorate(block);
    const targets = block.querySelectorAll(
      '.text-image-visual, .text-image-eyebrow, h2, .text-image-description, .text-image-cta',
    );
    expect(targets).toHaveLength(5);
    for (const [index, target] of targets.entries()) {
      expect(target.classList.contains('is-in')).toBe(false);
      await intersect(target, 0.2);
      expect(unobserve).toHaveBeenCalledWith(target);
      expect(block.querySelectorAll('.is-in')).toHaveLength(index + 1);
    }
  });

  it('waits for 20% visibility and caps the image decode wait at 600ms', async () => {
    const block = buildBlock(picture);
    const image = block.querySelector('img')!;
    image.decode = jest.fn(() => new Promise<void>(() => {}));
    decorate(block);
    const visual = block.querySelector('.text-image-visual')!;
    await intersect(visual, 0.1);
    expect(image.decode).not.toHaveBeenCalled();
    const reveal = intersect(visual, 0.2);
    expect(unobserve).toHaveBeenCalledTimes(1);
    expect(image.decode).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(599);
    expect(visual.classList.contains('is-in')).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await reveal;
    expect(visual.classList.contains('is-in')).toBe(true);
  });

  it('shows the block without waiting out the timeout if decoding fails', async () => {
    const block = buildBlock(picture);
    block.querySelector('img')!.decode = jest.fn().mockRejectedValue(new Error('Image unavailable'));
    decorate(block);
    const visual = block.querySelector('.text-image-visual')!;
    await intersect(visual, 0.2);
    expect(visual.classList.contains('is-in')).toBe(true);
  });

  it('keeps content visible immediately for reduced motion', () => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });
    const block = buildBlock('Title', picture);
    decorate(block);
    expect(block.classList.contains('is-animated')).toBe(false);
    expect(window.IntersectionObserver).not.toHaveBeenCalled();
  });
});
