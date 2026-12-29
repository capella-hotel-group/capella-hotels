/**
 * Native digits per page language (CAP-235), used by `formatNumber()` in `src/utils/locale-number.ts`.
 *
 * Key: the page language detected from the URL path (`getPageLang()` → `<html lang>`), e.g. `ar` or `zh-CN`.
 * A primary subtag key (`ar`) also covers its regional variants (`ar-EG`); an exact key wins.
 * Value: a Unicode numbering system (Intl `numberingSystem`), e.g. `arab` (٠١٢), `hanidec` (〇一二), `thai` (๐๑๒).
 *
 * Languages not listed keep Latin digits.
 */
export const LOCALE_NUMBERING: Record<string, string> = {
  // CAP-235: Arabic-Indic digits (٠١٢٣)
  ar: 'arab',
  // CAP-235: Chinese decimal digits (〇一二三), written digit by digit (12 → 一二)
  zh: 'hanidec',
};
