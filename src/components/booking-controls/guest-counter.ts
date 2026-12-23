import { el, nextId } from './dom';
import type { Range, Selection } from './types';

const BLOCK = 'booking-controls';

export function buildCounter(
  name: 'adults' | 'children',
  { min, max }: Range,
  labelText: string,
  selection: Selection,
  onChange: () => void,
  testIdPrefix: string,
): HTMLElement {
  const row = el('div', `${BLOCK}-counter`);
  const id = `${BLOCK}-counter-${name}-${nextId()}`;

  const label = el('span', `${BLOCK}-counter-label`, labelText);
  label.id = id;

  const button = (action: 'decrease' | 'increase'): HTMLButtonElement => {
    const node = el('button', `${BLOCK}-counter-button ${BLOCK}-counter-${action}`);
    node.type = 'button';
    node.setAttribute('aria-label', `${action === 'decrease' ? 'Decrease' : 'Increase'} ${labelText}`);
    node.dataset.testid = `${testIdPrefix}-${name}-${action}`;
    return node;
  };
  const decrease = button('decrease');
  const increase = button('increase');

  const value = el('output', `${BLOCK}-counter-value`);
  value.setAttribute('aria-labelledby', id);

  // `aria-disabled`, not `disabled`: a focused button that disables itself drops focus to the body.
  const setLimit = (node: HTMLButtonElement, reached: boolean): void => {
    if (reached) node.setAttribute('aria-disabled', 'true');
    else node.removeAttribute('aria-disabled');
  };
  const refresh = (): void => {
    value.textContent = String(selection[name]);
    setLimit(decrease, selection[name] <= min);
    setLimit(increase, selection[name] >= max);
  };
  const step = (delta: number): void => {
    const next = Math.max(min, Math.min(max, selection[name] + delta));
    if (next === selection[name]) return;
    selection[name] = next;
    refresh();
    onChange();
  };
  decrease.addEventListener('click', () => step(-1));
  increase.addEventListener('click', () => step(1));
  refresh();

  const controls = el('div', `${BLOCK}-counter-controls`);
  controls.append(decrease, value, increase);
  row.append(label, controls);
  return row;
}
