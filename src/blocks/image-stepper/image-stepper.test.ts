import decorate from './image-stepper';

jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: jest.fn() }));

const item = (n: number) => `
  <div>
    <div>Step ${n}</div>
    <div><a href="/content/dam/v${n}.mp4">/content/dam/v${n}.mp4</a></div>
    <div>Description ${n}</div>
  </div>`;

function build(items: string, url = '/bangkok/en', newTab = false): HTMLElement {
  document.body.innerHTML = `<div class="image-stepper">
    <div><div>my-id</div></div><div><div>my-key</div></div>
    <div><div>Eyebrow</div></div><div><div>Heading</div></div><div><div>Intro</div></div>
    <div><div>Go</div></div><div><div><a href="${url}">${url}</a></div></div><div><div>${newTab}</div></div>${items}</div>`;
  const block = document.querySelector<HTMLElement>('.image-stepper')!;
  decorate(block);
  return block;
}

describe('image-stepper', () => {
  beforeEach(() => {
    window.IntersectionObserver = jest.fn(() => ({ observe: jest.fn(), disconnect: jest.fn() })) as never;
    window.matchMedia = jest.fn(() => ({ matches: true })) as never;
    HTMLMediaElement.prototype.play = jest.fn(() => Promise.resolve());
    HTMLMediaElement.prototype.pause = jest.fn();
  });

  it('renders one CTA outside the items, opening in a new tab only when toggled', () => {
    const external = build([1, 2, 3].map(item).join(''), 'https://example.com/', true);
    const link = external.querySelector<HTMLAnchorElement>('.image-stepper-cta-link')!;
    expect(external.querySelectorAll('.image-stepper-cta-link')).toHaveLength(1);
    expect(link.closest('.image-stepper-step')).toBeNull();
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');

    const internal = build([1, 2, 3].map(item).join('')).querySelector<HTMLAnchorElement>('.image-stepper-cta-link')!;
    expect(internal.target).toBe('_self');
    expect(internal.getAttribute('href')).toBe('/bangkok/en');
  });

  it('applies the block id and renders the heading as an h2', () => {
    const block = build([1, 2, 3].map(item).join(''));
    expect(block.id).toBe('my-id');
    expect(block.querySelector('.image-stepper-heading h2')?.textContent).toBe('Heading');
  });

  it('shows three steps and hides extra items', () => {
    const block = build([1, 2, 3, 4].map(item).join(''));
    expect(block.querySelectorAll('.image-stepper-bar')).toHaveLength(3);
    expect(block.querySelectorAll<HTMLElement>('.image-stepper-step')[3].hidden).toBe(true);
  });

  it('switches the active step when a pagination bar is clicked', () => {
    const block = build([1, 2, 3].map(item).join(''));
    block.querySelectorAll<HTMLButtonElement>('.image-stepper-bar')[2].click();
    const steps = [...block.querySelectorAll('.image-stepper-step')];
    expect(steps.map((step) => step.classList.contains('is-active'))).toEqual([false, false, true]);
  });
});
