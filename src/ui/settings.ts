import type { SoundSettings } from '../audio/settings';
import { getLang, setLang, t } from '../i18n/i18n';
import { LANGS, type Lang } from '../types';
import { h } from './dom';

const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch', tr: 'Türkçe' };

export type AnthemCredit = { code: string; title: string; license: string; artist: string; source: string };
export interface SettingsOpts {
  sound: { get(): SoundSettings; set(s: SoundSettings): void };
  anthemCredits: () => Promise<AnthemCredit[]>;
}

const isPd = (l: string) => l === 'Public domain' || l === 'CC0';

function soundFields(sound: SettingsOpts['sound']) {
  const on = h('input', { class: 'sound-on', type: 'checkbox' });
  on.checked = sound.get().on;
  on.addEventListener('change', () => sound.set({ ...sound.get(), on: on.checked }));
  const vol = h('input', { class: 'sound-volume', type: 'range', min: '0', max: '100', step: '5' });
  vol.value = String(Math.round(sound.get().volume * 100));
  vol.addEventListener('input', () => sound.set({ ...sound.get(), volume: Number(vol.value) / 100 }));
  return [
    h('label', { class: 'field' }, h('span', {}, t('settingsSound')), on),
    h('label', { class: 'field' }, h('span', {}, t('settingsVolume')), vol),
  ];
}

function creditsBlock(load: SettingsOpts['anthemCredits']) {
  const list = h('ul', { class: 'credits-list' });
  const block = h('details', { class: 'anthem-credits muted' }, h('summary', {}, t('anthemCreditsTitle')), list);
  void load()
    .then((all) => {
      const items = all
        .filter((c) => !isPd(c.license))
        .map((c) => h('li', {}, h('a', { href: c.source, target: '_blank', rel: 'noopener' }, c.title), ` — ${c.artist || '?'} (${c.license})`));
      list.replaceChildren(...items, h('li', {}, t('anthemCreditsPd')));
    })
    .catch(() => list.replaceChildren(h('li', {}, t('anthemCreditsPd'))));
  return block;
}

export function renderSettings(el: HTMLElement, opts?: SettingsOpts) {
  const select = h('select', { class: 'lang-select' }, ...LANGS.map((l) => h('option', { value: l }, LANG_NAMES[l])));
  select.value = getLang();
  select.addEventListener('change', () => setLang(select.value as Lang));
  el.replaceChildren(
    h('h2', {}, t('tabSettings')),
    h('label', { class: 'field' }, h('span', {}, t('settingsLanguage')), select),
    ...(opts ? soundFields(opts.sound) : []),
    h('h3', {}, t('settingsAbout')),
    h('p', { class: 'muted about' }, `${t('appName')} — ${t('appSubtitle')}`),
    h('p', { class: 'muted about' }, t('aboutText')),
    opts ? creditsBlock(opts.anthemCredits) : '',
  );
}
