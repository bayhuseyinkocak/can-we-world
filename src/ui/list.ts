import { countryName, t } from '../i18n/i18n';
import type { Dict } from '../i18n/en';
import { searchCountries } from '../i18n/normalize';
import { CONTINENTS, type Continent, type CountryMeta } from '../types';
import { flagUrl, h } from './dom';

export const continentKey = (c: Continent) => `continent${c.replace(' ', '')}` as keyof Dict;

/** Searchable country list grouped by continent. Returns an updater for the visited set. */
export function renderList(el: HTMLElement, countries: CountryMeta[], visited: Set<string>, onToggle: (code: string) => void) {
  let current = visited;
  const input = h('input', { class: 'list-search', type: 'search', placeholder: t('searchPlaceholder'), autocomplete: 'off' });
  const body = h('div', { class: 'list-body' });
  el.replaceChildren(input, body);

  const draw = () => {
    const sorted = [...countries].sort((a, b) => countryName(a).localeCompare(countryName(b)));
    const found = new Set(searchCountries(input.value, sorted).map((c) => c.code));
    body.replaceChildren();
    for (const cont of CONTINENTS) {
      const rows = sorted.filter((c) => c.continent === cont && found.has(c.code));
      if (!rows.length) continue;
      body.append(
        h('section', { class: 'list-group' }, h('h3', {}, t(continentKey(cont))),
          ...rows.map((c) =>
            h('button', { class: `list-row${current.has(c.code) ? ' on' : ''}`, 'data-code': c.code, type: 'button' },
              h('img', { src: flagUrl(c.code), alt: '', loading: 'lazy' }),
              h('span', { class: 'list-name' }, countryName(c)),
              h('span', { class: 'list-check' }, current.has(c.code) ? '✓' : ''),
            ),
          ),
        ),
      );
    }
    if (!found.size) body.append(h('p', { class: 'muted' }, t('noResults')));
  };
  input.addEventListener('input', draw);
  body.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.list-row');
    if (row?.dataset.code) onToggle(row.dataset.code);
  });
  draw();
  return {
    update(v: Set<string>) {
      current = v;
      draw();
    },
  };
}
