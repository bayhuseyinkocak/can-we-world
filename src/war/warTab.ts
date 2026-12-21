import { t } from '../i18n/i18n';
import { h } from '../ui/dom';

export const WAR_MODE_KEY = 'cww.warMode';
type Mode = 'single' | 'tournament';
interface Screen { mount(el: HTMLElement): void; leave(): void }

/** The War tab: a "Single war / Tournament" switch above whichever screen is active. */
export function mountWarTab(single: Screen, tournament: Screen, storage: Storage = localStorage) {
  let mode: Mode = 'single';
  try {
    if (storage.getItem(WAR_MODE_KEY) === 'tournament') mode = 'tournament';
  } catch {
    /* storage unavailable: default mode */
  }
  let el: HTMLElement | null = null;
  const screen = () => (mode === 'single' ? single : tournament);

  function render() {
    if (!el) return;
    const sw = h('div', { class: 'war-mode seg' },
      ...(['single', 'tournament'] as const).map((m) => {
        const b = h('button', { class: mode === m ? 'active' : '', type: 'button', 'data-mode': m }, t(m === 'single' ? 'warModeSingle' : 'warModeTournament'));
        b.addEventListener('click', () => switchTo(m));
        return b;
      }));
    const body = h('div', { class: 'war-mode-body' });
    el.replaceChildren(sw, body);
    screen().mount(body);
  }

  function switchTo(m: Mode) {
    if (m === mode) return;
    screen().leave();
    mode = m;
    try {
      storage.setItem(WAR_MODE_KEY, m);
    } catch {
      /* not saved */
    }
    render();
  }

  return {
    mount(target: HTMLElement) {
      el = target;
      render();
    },
    leave() {
      screen().leave();
      el = null;
    },
    mode: () => mode,
  };
}
