import { t } from '../i18n/i18n';
import { h } from '../ui/dom';

export const WAR_MODE_KEY = 'cww.warMode';
type Mode = 'single' | 'tournament' | 'alliance';
const MODES: readonly Mode[] = ['single', 'tournament', 'alliance'];
const LABEL = { single: 'warModeSingle', tournament: 'warModeTournament', alliance: 'warModeAlliance' } as const;
interface Screen { mount(el: HTMLElement): void; leave(): void }

/** The War tab: a "Single war / Tournament / Alliance" switch above whichever screen is active. */
export function mountWarTab(single: Screen, tournament: Screen, alliance: Screen, storage: Storage = localStorage) {
  let mode: Mode = 'single';
  try {
    const saved = storage.getItem(WAR_MODE_KEY) as Mode | null;
    if (saved && MODES.includes(saved)) mode = saved;
  } catch {
    /* storage unavailable: default mode */
  }
  let el: HTMLElement | null = null;
  const screen = () => ({ single, tournament, alliance })[mode];

  function render() {
    if (!el) return;
    const sw = h('div', { class: 'war-mode seg' },
      ...MODES.map((m) => {
        const b = h('button', { class: mode === m ? 'active' : '', type: 'button', 'data-mode': m }, t(LABEL[m]));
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
