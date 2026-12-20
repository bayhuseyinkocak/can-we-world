import { getLang, setLang, t } from '../i18n/i18n';
import { LANGS, type Lang } from '../types';
import { h } from './dom';

const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch', tr: 'Türkçe' };

export function renderSettings(el: HTMLElement) {
  const select = h('select', { class: 'lang-select' }, ...LANGS.map((l) => h('option', { value: l }, LANG_NAMES[l])));
  select.value = getLang();
  select.addEventListener('change', () => setLang(select.value as Lang));
  el.replaceChildren(
    h('h2', {}, t('tabSettings')),
    h('label', { class: 'field' }, h('span', {}, t('settingsLanguage')), select),
    h('h3', {}, t('settingsAbout')),
    h('p', { class: 'muted about' }, `${t('appName')} — ${t('appSubtitle')}`),
    h('p', { class: 'muted about' }, t('aboutText')),
  );
}
