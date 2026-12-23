import { loadCSS } from '@/app/aem.js';

const requests = new Map<string, Promise<boolean>>();

/**
 * Loads a shared stylesheet once; resolves `true` when it applies. A failure is logged, resolves
 * `false` so the caller can carry on, and leaves the next call free to try again.
 */
export function ensureStyles(name: 'booking-controls' | 'hero-floating-bar'): Promise<boolean> {
  let request = requests.get(name);
  if (!request) {
    const href = `${window.hlx?.codeBasePath || ''}/styles/${name}.css`;
    request = loadCSS(href).then(
      () => true,
      (error: unknown) => {
        console.error('[booking-controls] Failed to load stylesheet:', href, error);
        // loadCSS treats an existing link as loaded, so the failed one has to go.
        document.head.querySelector(`link[href="${href}"]`)?.remove();
        requests.delete(name);
        return false;
      },
    );
    requests.set(name, request);
  }
  return request;
}
