/**
 * i18n integrity — the RTL contract the whole UI depends on.
 * A missing key in a shipped language is a product bug: `t()` silently
 * falls back to `en`, which in an RTL layout reads as broken Persian.
 */

import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES, translations, type TranslationKey } from '../i18n/translations';
import { interpolate } from '../lib/interpolate';

describe('translations', () => {
  const languages = Object.keys(SUPPORTED_LANGUAGES) as Array<keyof typeof translations>;
  const enKeys = Object.keys(translations.en) as TranslationKey[];

  it('declares exactly the supported languages', () => {
    expect(languages.sort()).toEqual(['ar', 'en', 'fa', 'tr', 'zh']);
  });

  it('marks Persian and Arabic as RTL, others LTR', () => {
    expect(SUPPORTED_LANGUAGES.fa.dir).toBe('rtl');
    expect(SUPPORTED_LANGUAGES.ar.dir).toBe('rtl');
    expect(SUPPORTED_LANGUAGES.en.dir).toBe('ltr');
    expect(SUPPORTED_LANGUAGES.tr.dir).toBe('ltr');
    expect(SUPPORTED_LANGUAGES.zh.dir).toBe('ltr');
  });

  it.each(languages)('%s has every key and no empty string', (lang) => {
    const dict = translations[lang] as Record<TranslationKey, string>;
    for (const key of enKeys) {
      expect(dict[key], `${lang}.${key} missing`).toBeTypeOf('string');
      expect(dict[key].length, `${lang}.${key} empty`).toBeGreaterThan(0);
    }
    expect(Object.keys(dict).sort()).toEqual([...enKeys].sort());
  });

  it('fa is genuinely Persian, not an English copy', () => {
    expect(translations.fa.heroTitleLine1).toMatch(/[؀-ۿ]/);
    expect(translations.fa.ctaEnterArena).not.toBe(translations.en.ctaEnterArena);
  });

  it('interpolates {count} literally (no regex, no $ patterns)', () => {
    expect(interpolate(translations.fa.formatSprints, { count: 3 })).toBe('3 اسپرینت');
    expect(interpolate('hi {name}', { name: '$& $1' })).toBe('hi $& $1');
  });
});
