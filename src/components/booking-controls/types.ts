export const DEFAULT_ADULTS = 2;

export interface Range {
  min: number;
  max: number;
}

export interface Limits {
  adults: Range;
  children: Range;
}

/** Adults always need at least one; the maximums are authored, these are the fallbacks. */
export const DEFAULT_LIMITS: Limits = { adults: { min: 1, max: 6 }, children: { min: 0, max: 3 } };

export interface Location {
  label: string;
  code: string;
}

export interface Selection {
  location?: Location;
  arrival?: Date;
  departure?: Date;
  adults: number;
  children: number;
}

export type FieldKind = 'location' | 'dates' | 'guests' | 'restaurant';

export interface Field {
  kind: FieldKind;
  root: HTMLElement;
  trigger: HTMLButtonElement;
  label: HTMLElement;
  panel: HTMLElement;
}
