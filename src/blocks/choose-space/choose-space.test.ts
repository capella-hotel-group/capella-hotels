import decorate, { videoDwell } from './choose-space';

jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: jest.fn() }), { virtual: true });

const BLOCK_ROWS =
  '<div><div>spaces</div></div><div><div>spaces-qa</div></div><div><div><p>Choose</p></div></div><div><div></div></div>';

function picture(src: string): string {
  return `<picture><img src="${src}" alt=""></picture>`;
}

function spaceRow(label: string, overlays?: { thumbnail: boolean; media: boolean }): string {
  const flag = (value: boolean | undefined): string => (overlays ? `<div>${value}</div>` : '');
  return `<div>
    <div>${label}</div>
    <div>${picture(`${label}-thumb.jpg`)}</div>
    ${flag(overlays?.thumbnail)}
    <div>image</div>
    <div>${picture(`${label}-hero.jpg`)}</div>
    ${flag(overlays?.media)}
    <div></div>
    <div>Eyebrow</div>
    <div><p>${label} title</p></div>
    <div><p>About ${label}</p></div>
    <div><p>Book</p><p><a href="/book">/book</a></p><p>false</p></div>
    <div></div>
  </div>`;
}

function build(rows: string, editor = false): HTMLElement {
  const block = document.createElement('div');
  block.className = 'choose-space';
  block.innerHTML = BLOCK_ROWS + rows;
  if (editor) {
    [...block.children].slice(4).forEach((row) => row.setAttribute('data-aue-model', 'space-option'));
  }
  document.body.append(block);
  decorate(block);
  return block;
}

const tinted = (block: HTMLElement, selector: string): boolean[] =>
  [...block.querySelectorAll(selector)].map((element) => element.classList.contains('has-dark-overlay'));

describe('choose-space dark overlays', () => {
  beforeAll(() => {
    window.matchMedia = jest.fn(() => ({ matches: false, addEventListener: jest.fn() })) as never;
    window.IntersectionObserver = class {
      observe(): void {}
      disconnect(): void {}
    } as never;
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('tints the thumbnail and the hero of each space independently', () => {
    const block = build(
      spaceRow('Manors', { thumbnail: true, media: false }) + spaceRow('Suites', { thumbnail: false, media: true }),
    );
    expect(tinted(block, '.choose-space-tab-media')).toEqual([true, false]);
    expect(tinted(block, '.choose-space-panel-media')).toEqual([false, true]);
    expect(block.querySelector('.choose-space-panel-title')?.textContent).toBe('Manors title');
  });

  it('reads spaces authored before the overlay toggles existed', () => {
    const block = build(spaceRow('Manors'));
    expect(tinted(block, '.choose-space-tab-media, .choose-space-panel-media')).toEqual([false, false]);
    expect(block.querySelector('.choose-space-panel-media img')?.getAttribute('src')).toBe('Manors-hero.jpg');
    expect(block.querySelector('.choose-space-eyebrow')?.textContent).toBe('Eyebrow');
    expect(block.querySelector<HTMLAnchorElement>('.choose-space-link-primary')?.getAttribute('href')).toBe('/book');
  });
});

describe('choose-space limits and autoplay', () => {
  const five = ['Manors', 'Villas', 'Suites', 'Rooms', 'Lofts'].map((label) => spaceRow(label)).join('');

  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
    window.matchMedia = jest.fn(() => ({ matches: false, addEventListener: jest.fn() })) as never;
    window.IntersectionObserver = class {
      observe(): void {}
      disconnect(): void {}
    } as never;
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('renders only the first three spaces on the site, without a warning', () => {
    const block = build(five);
    expect([...block.querySelectorAll('.choose-space-tab-label')].map((label) => label.textContent)).toEqual([
      'Manors',
      'Villas',
      'Suites',
    ]);
    expect(block.querySelectorAll('.choose-space-panel')).toHaveLength(3);
    expect(block.querySelector('.choose-space-limit-warning')).toBeNull();
  });

  it('keeps the extra spaces hidden in the editor and warns the author', () => {
    const block = build(five, true);
    expect(block.querySelectorAll('.choose-space-tab')).toHaveLength(3);
    const panels = [...block.querySelectorAll<HTMLElement>('.choose-space-panel')];
    expect(panels.map((panel) => panel.hidden)).toEqual([false, false, false, true, true]);
    expect(block.querySelector('.choose-space-limit-warning')?.textContent).toContain('first 3 space options');
    expect(block.classList.contains('is-autoplay')).toBe(false);
  });

  it('stops autoplay on a click but not on arrow keys', () => {
    const block = build(five);
    expect(block.classList.contains('is-autoplay')).toBe(true);
    const tabs = [...block.querySelectorAll<HTMLButtonElement>('.choose-space-tab')];
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
    expect(block.classList.contains('is-autoplay')).toBe(true);
    tabs[2]!.click();
    expect(tabs[2]!.getAttribute('aria-selected')).toBe('true');
    expect(block.classList.contains('is-autoplay')).toBe(false);
  });

  it('plays a video in whole loops, as close to the image duration as possible', () => {
    expect([1, 2, 2.4, 3, 4, 5, 20].map(videoDwell)).toEqual([6, 6, 4.8, 6, 4, 5, 20]);
  });
});
