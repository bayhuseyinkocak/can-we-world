import { onLangChange, t } from '../i18n/i18n';
import type { Dict } from '../i18n/en';
import { continentStats } from '../store/stats';
import type { CountryMeta } from '../types';
import { h } from './dom';
import { renderList } from './list';
import { renderSettings, type SettingsOpts } from './settings';
import { renderStats } from './stats';

export type Tab = 'globe' | 'list' | 'stats' | 'war' | 'settings';
const TABS: { id: Tab; label: keyof Dict; icon: string }[] = [
  { id: 'globe', label: 'tabGlobe', icon: '◍' },
  { id: 'list', label: 'tabList', icon: '☰' },
  { id: 'stats', label: 'tabStats', icon: '▤' },
  { id: 'war', label: 'tabWar', icon: '⚔' },
  { id: 'settings', label: 'tabSettings', icon: '⚙' },
];

export interface ShellDeps {
  countries: CountryMeta[];
  getVisited: () => Set<string>;
  onToggle: (code: string) => void;
  /** Mounts the war screen into its panel; called when the War tab is first shown and after a language change. */
  mountWar?: (el: HTMLElement) => void;
  settings?: SettingsOpts;
  onTabChange?: (tab: Tab) => void;
}

export function mountShell(root: HTMLElement, deps: ShellDeps) {
  let tab: Tab = 'globe';
  let list: ReturnType<typeof renderList> | null = null;
  const counter = h('div', { class: 'counter' });
  const title = h('div', { class: 'brand' }, h('strong', {}, t('appName')));
  const header = h('header', { class: 'topbar' }, title, counter);
  const panel = h('section', { class: 'panel', hidden: '' });
  const nav = h('nav', { class: 'tabbar' });
  root.replaceChildren(header, panel, nav);

  const drawNav = () => {
    nav.replaceChildren(
      ...TABS.map((x) =>
        h('button', { class: `tab${x.id === tab ? ' active' : ''}`, 'data-tab': x.id, type: 'button' },
          h('span', { class: 'tab-icon' }, x.icon), h('span', { class: 'tab-label' }, t(x.label))),
      ),
    );
  };
  const drawCounter = () => {
    counter.textContent = t('countersVisited', { n: deps.getVisited().size, total: deps.countries.length });
  };
  const drawPanel = () => {
    list = null;
    panel.className = `panel panel-${tab}`;
    if (tab === 'globe') {
      panel.hidden = true;
      panel.replaceChildren();
      return;
    }
    panel.hidden = false;
    if (tab === 'list') list = renderList(panel, deps.countries, deps.getVisited(), deps.onToggle);
    else if (tab === 'stats') renderStats(panel, continentStats(deps.countries, deps.getVisited()));
    else if (tab === 'settings') renderSettings(panel, deps.settings);
    else if (tab === 'war') deps.mountWar?.(panel);
  };

  nav.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (b) show(b.dataset.tab as Tab);
  });
  onLangChange(() => {
    title.replaceChildren(h('strong', {}, t('appName')));
    drawNav();
    drawCounter();
    drawPanel();
  });

  function show(next: Tab) {
    if (tab === 'war' && next !== 'war') deps.onTabChange?.(next);
    tab = next;
    drawNav();
    drawPanel();
  }

  drawNav();
  drawCounter();
  return {
    show,
    current: () => tab,
    /** Call after the visited set changed. */
    refresh() {
      drawCounter();
      if (list) list.update(deps.getVisited());
      else if (tab === 'stats') drawPanel();
    },
  };
}
