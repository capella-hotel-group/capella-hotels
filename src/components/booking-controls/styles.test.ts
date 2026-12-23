jest.mock('@/app/aem.js', () => ({ loadCSS: jest.fn() }));

type Styles = typeof import('./styles');

const HREF = '/styles/hero-floating-bar.css';

describe('ensureStyles', () => {
  let ensureStyles: Styles['ensureStyles'];
  let loadCSS: jest.Mock;

  beforeEach(async () => {
    jest.resetModules();
    document.head.innerHTML = '';
    ({ loadCSS } = jest.requireMock('@/app/aem.js'));
    loadCSS.mockReset();
    ({ ensureStyles } = await import('./styles'));
  });

  afterEach(() => jest.restoreAllMocks());

  it('resolves false on failure, removes the link and requests again next time', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('404');
    loadCSS.mockImplementation((href: string) => {
      const link = document.createElement('link');
      link.setAttribute('href', href);
      document.head.append(link);
      return Promise.reject(error);
    });

    await expect(ensureStyles('hero-floating-bar')).resolves.toBe(false);
    expect(document.head.querySelector(`link[href="${HREF}"]`)).toBeNull();
    expect(log).toHaveBeenCalledWith('[hero-floating-bar] Failed to load stylesheet:', HREF, error);

    await ensureStyles('hero-floating-bar');
    expect(loadCSS).toHaveBeenCalledTimes(2);
  });

  it('resolves true and shares one request between concurrent calls', async () => {
    loadCSS.mockResolvedValue(undefined);

    const results = await Promise.all([ensureStyles('hero-floating-bar'), ensureStyles('hero-floating-bar')]);

    expect(results).toEqual([true, true]);
    expect(loadCSS).toHaveBeenCalledTimes(1);
    expect(loadCSS).toHaveBeenCalledWith(HREF);
  });
});
