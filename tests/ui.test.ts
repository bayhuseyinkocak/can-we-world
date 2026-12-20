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
