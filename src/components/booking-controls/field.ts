import { el, nextId } from './dom';
import type { Field, FieldKind } from './types';

const BLOCK = 'booking-controls';

const isListbox = (kind: FieldKind): boolean => kind === 'location' || kind === 'restaurant';

/** A selector button plus the flyout panel it controls. */
export function buildField(kind: FieldKind, labelText: string, panelLabel: string, testIdPrefix: string): Field {
  const id = `${BLOCK}-${kind}-${nextId()}`;
  const root = el('div', `${BLOCK}-field ${BLOCK}-field-${kind}`);

  const trigger = el('button', `${BLOCK}-trigger`);
  trigger.type = 'button';
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', `${id}-panel`);
  trigger.setAttribute('aria-haspopup', isListbox(kind) ? 'listbox' : 'dialog');
  trigger.dataset.testid = `${testIdPrefix}-${kind}`;

  const label = el('span', `${BLOCK}-label`, labelText);
  const chevron = el('span', `${BLOCK}-chevron`);
  chevron.setAttribute('aria-hidden', 'true');
  const main = el('span', `${BLOCK}-trigger-main`);
  if (kind !== 'restaurant') {
    const icon = el('span', `${BLOCK}-icon ${BLOCK}-icon-${kind}`);
    icon.setAttribute('aria-hidden', 'true');
    main.append(icon);
  }
  main.append(label);
  trigger.append(main, chevron);

  const panel = el('div', `${BLOCK}-panel ${BLOCK}-panel-${kind}`);
  panel.id = `${id}-panel`;
  panel.hidden = true;
  // A listbox panel's list carries its own role.
  if (!isListbox(kind)) {
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', panelLabel);
  }

  root.append(trigger, panel);
  return { kind, root, trigger, label, panel };
}

export const isOpen = (field: Field): boolean => !field.panel.hidden;

export function setOpen(field: Field, open: boolean): void {
  field.panel.hidden = !open;
  field.root.classList.toggle('is-open', open);
  field.trigger.setAttribute('aria-expanded', String(open));
}
