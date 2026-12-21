import { isUniversalEditor } from '@/utils/env.js';

/**
 * Promotes an authored richtext title field to a real `<h2>`. A heading only accepts phrasing
 * content, so each authored `<p>` becomes a `<span>` line. A field that already holds an authored
 * heading is left alone. In Universal Editor the field keeps its markup and gets the heading role
 * instead, because the editor rewrites richtext from the DOM.
 */
export function toSectionHeading(field: Element, lineClass: string): Element {
  if (field.querySelector('h1, h2, h3, h4, h5, h6')) return field;
  if (isUniversalEditor()) {
    field.setAttribute('role', 'heading');
    field.setAttribute('aria-level', '2');
    return field;
  }
  const heading = document.createElement('h2');
  [...field.attributes].forEach(({ name, value }) => heading.setAttribute(name, value));
  [...field.childNodes].forEach((node) => {
    if (!(node instanceof HTMLParagraphElement)) {
      heading.append(node);
      return;
    }
    const line = document.createElement('span');
    line.className = lineClass;
    line.append(...node.childNodes);
    heading.append(line);
  });
  field.replaceWith(heading);
  return heading;
}
