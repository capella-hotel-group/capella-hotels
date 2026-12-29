import { fillNumbers, formatNumber } from './locale-number';

jest.mock('@/configs/locale-numbers.js', () => ({
  LOCALE_NUMBERING: { ar: 'arab', 'zh-CN': 'hanidec', th: 'not a numbering system!' },
}));

describe('locale-number', () => {
  afterEach(() => {
    document.documentElement.lang = '';
  });

  it('keeps Latin digits for languages that are not configured', () => {
    expect(formatNumber(3, 'en')).toBe('3');
    expect(formatNumber(3, 'zh-TW')).toBe('3');
  });

  it('uses the configured numbering for the language and its regional variants', () => {
    expect(formatNumber(2, 'ar')).toBe('٢');
    expect(formatNumber(12, 'AR-eg')).toBe('١٢');
    expect(formatNumber(1200, 'zh-CN')).toBe('一二〇〇');
  });

  it('reads the page language from <html lang> by default', () => {
    document.documentElement.lang = 'ar';
    expect(formatNumber(3)).toBe('٣');
  });

  it('falls back to Latin digits when Intl rejects the configured numbering', () => {
    expect(formatNumber(3, 'th')).toBe('3');
  });

  it('fills numeric placeholders and leaves unknown ones as written', () => {
    expect(fillNumbers('{selected} من {max} {room}', { selected: 2, max: 3 }, 'ar')).toBe('٢ من ٣ {room}');
    expect(fillNumbers('Compare ({count})', { count: 2 }, 'en')).toBe('Compare (2)');
  });
});
