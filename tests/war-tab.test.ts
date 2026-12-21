import { readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { mountWarTab, WAR_MODE_KEY } from '../src/war/warTab';
import { memoryStorage } from './helpers/tournament';

const screen = () => ({ mount: vi.fn(), leave: vi.fn() });

beforeEach(() => setLang('en'));

test('starts in single mode with the single war mounted in the body', () => {
  const single = screen(), tournament = screen();
  const tab = mountWarTab(single, tournament, screen(), memoryStorage());
  const el = document.createElement('div');
  tab.mount(el);
  expect(tab.mode()).toBe('single');
  expect(single.mount).toHaveBeenCalledWith(el.querySelector('.war-mode-body'));
  expect(el.querySelectorAll('.war-mode button[data-mode]')).toHaveLength(3);
});

test('switching leaves the old screen, mounts the new one and remembers the mode', () => {
  const single = screen(), tournament = screen();
  const storage = memoryStorage();
  const tab = mountWarTab(single, tournament, screen(), storage);
  const el = document.createElement('div');
  tab.mount(el);
  el.querySelector<HTMLButtonElement>('[data-mode="tournament"]')!.click();
  expect(single.leave).toHaveBeenCalled();
  expect(tournament.mount).toHaveBeenCalledWith(el.querySelector('.war-mode-body'));
  expect(storage.getItem(WAR_MODE_KEY)).toBe('tournament');
  expect(tab.mode()).toBe('tournament');
  const again = mountWarTab(screen(), screen(), screen(), storage);
  expect(again.mode()).toBe('tournament');
});

test('leave() leaves only the active screen', () => {
  const single = screen(), tournament = screen();
  const tab = mountWarTab(single, tournament, screen(), memoryStorage());
  tab.mount(document.createElement('div'));
  tab.leave();
  expect(single.leave).toHaveBeenCalledTimes(1);
  expect(tournament.leave).not.toHaveBeenCalled();
});

test('the mode switch is hidden while a war is on screen', () => {
  const css = readFileSync('src/ui/styles.css', 'utf8');
  expect(css).toMatch(/body\[data-war\]:not\(\[data-war="select"\]\) \.war-mode\s*{[^}]*display:\s*none/);
});

test('alliance mode mounts the third screen and is remembered', () => {
  const single = screen(), tournament = screen(), alliance = screen();
  const storage = memoryStorage();
  const tab = mountWarTab(single, tournament, alliance, storage);
  const el = document.createElement('div');
  tab.mount(el);
  el.querySelector<HTMLButtonElement>('[data-mode="alliance"]')!.click();
  expect(single.leave).toHaveBeenCalled();
  expect(alliance.mount).toHaveBeenCalledWith(el.querySelector('.war-mode-body'));
  expect(el.querySelector('[data-mode="alliance"]')!.textContent).toBe('Alliance');
  expect(mountWarTab(screen(), screen(), screen(), storage).mode()).toBe('alliance');
});

test('an unknown stored mode falls back to single', () => {
  const storage = memoryStorage();
  storage.setItem(WAR_MODE_KEY, 'chaos');
  expect(mountWarTab(screen(), screen(), screen(), storage).mode()).toBe('single');
});
