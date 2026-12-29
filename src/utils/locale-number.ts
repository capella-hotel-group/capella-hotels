import { LOCALE_NUMBERING } from '@/configs/locale-numbers.js';

const NUMBERING = new Map(Object.entries(LOCALE_NUMBERING).map(([lang, system]) => [lang.toLowerCase(), system]));

function numberingFor(lang: string): string | undefined {
  const key = lang.toLowerCase();
  return NUMBERING.get(key) ?? NUMBERING.get(key.split('-')[0] ?? '');
}

/**
 * Writes a number in the native digits configured for the page language (`LOCALE_NUMBERING`),
 * e.g. 2 → "٢" for Arabic. Unlisted languages, and any value Intl rejects, keep Latin digits.
 */
export function formatNumber(value: number, lang = document.documentElement.lang || 'en'): string {
  const numberingSystem = numberingFor(lang);
  if (!numberingSystem) return String(value);
  try {
    return new Intl.NumberFormat(lang, { numberingSystem, useGrouping: false }).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Replaces `{name}` placeholders in authored text with numbers in the page's native digits,
 * e.g. ("{selected} of {max} selected", { selected: 2, max: 3 }). Unknown placeholders stay as written.
 */
export function fillNumbers(template: string, values: Record<string, number>, lang?: string): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? formatNumber(values[name]!, lang) : placeholder,
  );
}
