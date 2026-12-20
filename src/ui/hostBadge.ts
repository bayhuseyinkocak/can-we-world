/**
 * Netlify's free plan injects a "Powered by Netlify" badge (64 px high) at the bottom of every page.
 * When it appears, set --host-badge so the tab bar and war controls sit above it instead of under it.
 */
const BADGE_IDS = ['nl-badge-frame'];
const BADGE_HEIGHT = '64px';

export function watchHostBadge(doc: Document = document) {
  const check = () => {
    if (BADGE_IDS.some((id) => doc.getElementById(id))) {
      doc.body.style.setProperty('--host-badge', BADGE_HEIGHT);
      obs.disconnect();
    }
  };
  const obs = new MutationObserver(check);
  obs.observe(doc.body, { childList: true, subtree: true });
  check();
}
