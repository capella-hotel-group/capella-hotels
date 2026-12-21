export function whenNear(block: HTMLElement, callback: () => void): () => void {
  // Soft navigation decorates the incoming page in a DOMParser document, which has no viewport to observe.
  if (typeof IntersectionObserver === 'undefined' || block.ownerDocument !== document) {
    callback();
    return () => {};
  }
  const observer = new IntersectionObserver(
    (records) => {
      if (!records.some((record) => record.isIntersecting)) return;
      observer.disconnect();
      callback();
    },
    { rootMargin: '100% 0px' },
  );
  observer.observe(block);
  return () => observer.disconnect();
}
