import { el } from './dom';

/** Button/text-standard at the bottom of every flyout. */
export function buildDoneButton(label: string, onDone: () => void, testIdPrefix: string): HTMLButtonElement {
  const button = el('button', 'booking-controls-done', label);
  button.type = 'button';
  button.dataset.testid = `${testIdPrefix}-done`;
  button.addEventListener('click', onDone);
  return button;
}
