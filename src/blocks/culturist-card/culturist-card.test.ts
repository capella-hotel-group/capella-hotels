jest.mock('@/app/scripts.js', () => ({ moveInstrumentation: () => {} }));
jest.mock('@/utils/env.js', () => ({ getPublishBaseUrl: () => 'https://publish.example.com' }));

import decorate from './culturist-card';

const originalFetch = global.fetch;

function createBlock(cfPath: string): HTMLElement {
  const block = document.createElement('div');
  block.innerHTML = `<div><div data-aue-prop="cfReference">${cfPath}</div></div>`;
  return block;
}

describe('culturist-card Content Fragment CTA links', () => {
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('maps internal destinations and preserves the external fallback and target settings', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: {
              ctaLabel: 'Discover',
              ctaLink: { _path: '/content/capella-hotels/global' },
              ctaExternalLink: 'https://external.example.com/discover',
              ctaOpenInNewTab: true,
            },
          },
        },
      }),
    }) as jest.Mock;

    const block = createBlock('/content/dam/culturists/internal-link-test');
    await decorate(block);

    const link = block.querySelector<HTMLAnchorElement>('.culturist-card-cta-link--details');
    expect(link?.getAttribute('href')).toBe('/global');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener noreferrer');
  });

  it('keeps the content path and adds the html suffix on author', async () => {
    jest.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      hostname: 'author-p152536-e1620746.adobeaemcloud.com',
      href: 'https://author-p152536-e1620746.adobeaemcloud.com/content/capella-hotels/test.html',
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: {
              ctaLabel: 'Discover',
              ctaLink: { _path: '/content/capella-hotels/global' },
            },
          },
        },
      }),
    }) as jest.Mock;

    const block = createBlock('/content/dam/culturists/author-link-test');
    await decorate(block);

    expect(block.querySelector<HTMLAnchorElement>('.culturist-card-cta-link--details')?.getAttribute('href')).toBe(
      '/content/capella-hotels/global.html',
    );
  });

  it('uses the external destination when there is no internal reference', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          culturistTabDetailsByPath: {
            item: {
              ctaLabel: 'Discover',
              ctaExternalLink: 'https://external.example.com/discover',
            },
          },
        },
      }),
    }) as jest.Mock;

    const block = createBlock('/content/dam/culturists/external-link-test');
    await decorate(block);

    expect(block.querySelector<HTMLAnchorElement>('.culturist-card-cta-link--details')?.getAttribute('href')).toBe(
      'https://external.example.com/discover',
    );
  });

  it('renders the primary image when Universal Editor puts the field attribute on the picture itself', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { culturistTabDetailsByPath: { item: { name: 'Test' } } } }),
    }) as jest.Mock;

    const block = createBlock('/content/dam/culturists/primary-image-test');
    block.insertAdjacentHTML(
      'beforeend',
      '<div><picture data-aue-prop="primaryImage"><img src="/content/dam/hero.jpg" alt=""></picture></div>',
    );
    await decorate(block);

    expect(block.querySelector('.culturist-card-media picture img')?.getAttribute('src')).toBe('/content/dam/hero.jpg');
  });
});
