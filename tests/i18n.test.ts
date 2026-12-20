import { beforeEach, describe, expect, test } from 'vitest';
import { detectLang, setLang, t } from '../src/i18n/i18n';
import { normalize, searchCountries } from '../src/i18n/normalize';
import type { CountryMeta } from '../src/types';
import { readFileSync } from 'node:fs';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));

describe('detectLang', () => {
  test('picks first supported language, else en', () => {
    expect(detectLang(['de-AT', 'en'])).toBe('de');
    expect(detectLang(['fr-FR'])).toBe('en');
    expect(detectLang(['tr'])).toBe('tr');
    expect(detectLang(['fr-FR', 'tr-TR'])).toBe('tr');
  });
});

describe('normalize', () => {
  test('strips diacritics and special letters', () => {
    expect(normalize('Türkiye')).toBe('turkiye');
    expect(normalize('İSTANBUL')).toBe('istanbul');
    expect(normalize('Straße')).toBe('strasse');
    expect(normalize('Côte d’Ivoire')).toBe("cote d'ivoire");
    expect(normalize('  Iğdır ')).toBe('igdir');
  });
});

describe('searchCountries', () => {
  const codes = (q: string) => searchCountries(q, countries).map((c) => c.code);
  test('finds across all languages without diacritics', () => {
    expect(codes('turkei')).toContain('tr');
    expect(codes('osterreich')).toContain('at');
    expect(codes('elfenbeinkuste')).toContain('ci');
    expect(codes('almanya')).toContain('de');
    expect(codes('turkiye')[0]).toBe('tr');
  });
  test('prefix matches first, then substring', () => {
    const r = codes('guinea');
    expect(r.slice(0, 2).sort()).toEqual(['gn', 'gw']);
    expect(r).toContain('gq');
    expect(r).toContain('pg');
    expect(r.indexOf('pg')).toBeGreaterThan(1);
  });
  test('empty query returns all', () => {
    expect(searchCountries('', countries)).toHaveLength(195);
  });
});

describe('t', () => {
  beforeEach(() => localStorage.clear());
  test('interpolates vars per language', () => {
    setLang('en');
    expect(t('countersVisited', { n: 3, total: 195 })).toBe('3 / 195 countries');
    setLang('de');
    expect(t('countersVisited', { n: 3, total: 195 })).toBe('3 / 195 Länder');
    setLang('tr');
    expect(t('countersVisited', { n: 3, total: 195 })).toBe('3 / 195 ülke');
  });
});
