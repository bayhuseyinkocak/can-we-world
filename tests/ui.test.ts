import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { mountShell } from '../src/ui/shell';
import type { CountryMeta } from '../src/types';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));

function setup(visited = new Set<string>()) {
  document.body.innerHTML = '<div id="root"></div>';
  const root = document.getElementById('root')!;
  const onToggle = vi.fn();
  const shell = mountShell(root, { countries, getVisited: () => visited, onToggle });
  return { root, onToggle, shell };
}

beforeEach(() => {
  localStorage.clear();
  setLang('en');
});

describe('list', () => {
  test('grouped by continent, search filters across languages', () => {
    const { root, shell } = setup();
    shell.show('list');
    expect(root.querySelectorAll('.list-group h3')).toHaveLength(6);
    const input = root.querySelector<HTMLInputElement>('.list-search')!;
    input.value = 'turkei';
    input.dispatchEvent(new Event('input'));
    const rows = [...root.querySelectorAll<HTMLElement>('.list-row')];
    expect(rows.map((r) => r.dataset.code)).toEqual(['tr']);
  });

  test('tapping a row toggles the country', () => {
    const { root, onToggle, shell } = setup();
    shell.show('list');
    root.querySelector<HTMLElement>('.list-row[data-code="tr"]')!.click();
    expect(onToggle).toHaveBeenCalledWith('tr');
  });
});

describe('stats and counter', () => {
  test('shows totals and continent rows', () => {
    const { root, shell } = setup(new Set(['tr']));
    shell.show('stats');
    expect(root.querySelector('.counter')!.textContent).toBe('1 / 195 countries');
    const asiaAll = countries.filter((c) => c.continent === 'Asia').length;
    const asia = root.querySelector('.stats-row[data-continent="Asia"]')!;
    expect(asia.textContent).toContain(`1 / ${asiaAll}`);
  });
});

describe('settings', () => {
  test('changing language relabels the tabs', () => {
    const { root, shell } = setup();
    shell.show('settings');
    const select = root.querySelector<HTMLSelectElement>('.lang-select')!;
    select.value = 'de';
    select.dispatchEvent(new Event('change'));
    const labels = [...root.querySelectorAll('.tab-label')].map((e) => e.textContent);
    expect(labels).toContain('Globus');
    expect(labels).toContain('Einstellungen');
  });
});

describe('sound settings and credits', () => {
  const credits = [
    { code: 'ru', title: 'State Anthem of Russia', license: 'CC BY 4.0', artist: 'Some Choir', source: 'https://commons.wikimedia.org/wiki/File:A.ogg' },
    { code: 'tr', title: 'İstiklal Marşı', license: 'Public domain', artist: 'US Navy Band', source: 'https://commons.wikimedia.org/wiki/File:B.ogg' },
  ];
  const mount = async (lang: 'en' | 'de' | 'tr' = 'en') => {
    const { renderSettings } = await import('../src/ui/settings');
    const { setLang } = await import('../src/i18n/i18n');
    setLang(lang);
    const el = document.createElement('div');
    let s = { on: true, volume: 0.8 };
    const set = vi.fn((v: typeof s) => (s = v));
    renderSettings(el, { sound: { get: () => s, set }, anthemCredits: async () => credits });
    await new Promise((r) => setTimeout(r, 0));
    return { el, set };
  };

  test('sound checkbox and volume slider save the setting', async () => {
    const { el, set } = await mount();
    const on = el.querySelector<HTMLInputElement>('.sound-on')!;
    expect(on.checked).toBe(true);
    on.checked = false;
    on.dispatchEvent(new Event('change'));
    expect(set).toHaveBeenLastCalledWith({ on: false, volume: 0.8 });
    const vol = el.querySelector<HTMLInputElement>('.sound-volume')!;
    vol.value = '30';
    vol.dispatchEvent(new Event('input'));
    expect(set).toHaveBeenLastCalledWith({ on: false, volume: 0.3 });
  });

  test.each(['en', 'de', 'tr'] as const)('credits list non-PD anthems plus a public-domain line (%s)', async (lang) => {
    const { el } = await mount(lang);
    const items = el.querySelectorAll('.anthem-credits li');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('State Anthem of Russia');
    expect(items[0].textContent).toContain('CC BY 4.0');
    expect(items[0].querySelector('a')!.getAttribute('href')).toBe(credits[0].source);
    expect(el.querySelector('.anthem-credits summary')!.textContent!.length).toBeGreaterThan(5);
  });
});
