import { t } from '../i18n/i18n';
import type { continentStats } from '../store/stats';
import { CONTINENTS } from '../types';
import { h } from './dom';
import { continentKey } from './list';

type Stats = ReturnType<typeof continentStats>;

function bar(label: string, done: number, all: number, attrs: Record<string, string> = {}) {
  const pct = all ? Math.round((done / all) * 100) : 0;
  const fill = h('div', { class: 'bar-fill' });
  fill.style.width = `${pct}%`;
  return h('div', { class: 'stats-row', ...attrs },
    h('div', { class: 'stats-head' }, h('span', {}, label), h('span', { class: 'muted' }, `${done} / ${all} · ${pct}%`)),
    h('div', { class: 'bar' }, fill),
  );
}

export function renderStats(el: HTMLElement, stats: Stats) {
  el.replaceChildren(
    h('h2', {}, t('statsTitle')),
    bar(t('statsWorld'), stats.total.done, stats.total.all, { 'data-continent': 'World' }),
    ...CONTINENTS.map((c) => bar(t(continentKey(c)), stats.byContinent[c].done, stats.byContinent[c].all, { 'data-continent': c })),
  );
}
