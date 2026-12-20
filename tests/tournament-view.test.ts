import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { drawBracket, setResult, type Tournament } from '../src/tournament/bracket';
import { renderBracket, revealOrder } from '../src/tournament/bracketView';
import { resolveQuickRounds } from '../src/tournament/quick';
import { mulberry32 } from '../src/war/rng';
import { chain } from './helpers/chain';

const codes16 = ['tr', 'gr', 'de', 'fr', 'us', 'ru', 'cn', 'jp', 'br', 'ar', 'eg', 'ng', 'in', 'pk', 'au', 'ca'];
const name = (c: string) => c.toUpperCase();
const res = (winner: 0 | 1) => ({ winner, tick: 50, reason: 'capital' as const });
const teams = (el: HTMLElement, key: string) => el.querySelectorAll<HTMLElement>(`.bracket-match[data-r="${key[0]}"][data-m="${key.slice(2)}"] .bracket-team`);

test('a 16 draw renders 4 rounds and 15 matches', () => {
  const el = renderBracket(drawBracket(codes16, mulberry32(1)), { name });
  expect(el.querySelectorAll('.bracket-round')).toHaveLength(4);
  expect(el.querySelectorAll('.bracket-match')).toHaveLength(15);
  expect(el.querySelector('.bracket-champion')).toBeNull();
});

test('a decided match marks the winner and the loser and fills the next slot', () => {
  const t0 = drawBracket(codes16, mulberry32(1));
  const t = setResult(t0, 0, 0, res(1));
  const el = renderBracket(t, { name });
  expect(el.querySelector('.bracket-match[data-r="0"][data-m="0"]')!.classList.contains('decided')).toBe(true);
  const [first, second] = teams(el, '0:0');
  expect(second.classList.contains('won')).toBe(true);
  expect(first.classList.contains('lost')).toBe(true);
  expect(teams(el, '1:0')[0].textContent).toContain(name(t0.rounds[0][0].b!));
});

test('hidden matches look undecided and do not feed the next round', () => {
  const t = setResult(drawBracket(codes16, mulberry32(1)), 0, 0, res(1));
  const el = renderBracket(t, { name, hidden: new Set(['0:0']) });
  expect(el.querySelector('.bracket-match[data-r="0"][data-m="0"]')!.classList.contains('decided')).toBe(false);
  expect(teams(el, '1:0')[0].textContent).toContain('?');
});

test('only decided matches are tappable', () => {
  const t = setResult(drawBracket(codes16, mulberry32(1)), 0, 0, res(0));
  const onMatch = vi.fn();
  const el = renderBracket(t, { name, onMatch });
  el.querySelector<HTMLElement>('.bracket-match[data-r="0"][data-m="1"]')!.click();
  expect(onMatch).not.toHaveBeenCalled();
  el.querySelector<HTMLElement>('.bracket-match[data-r="0"][data-m="0"]')!.click();
  expect(onMatch).toHaveBeenCalledWith(0, 0);
});

test('the champion appears once the final is decided', () => {
  let t: Tournament = drawBracket(codes16.slice(0, 8), mulberry32(2));
  for (let m = 0; m < 4; m++) t = setResult(t, 0, m, res(0));
  for (let m = 0; m < 2; m++) t = setResult(t, 1, m, res(1));
  expect(renderBracket(t, { name }).querySelector('.bracket-champion')).toBeNull();
  t = setResult(t, 2, 0, res(0));
  const champ = renderBracket(t, { name }).querySelector('.bracket-champion')!;
  expect(champ.textContent).toContain(name(t.rounds[2][0].a!));
});

test('revealOrder lists the quick matches in round order', async () => {
  const t = (await resolveQuickRounds(drawBracket(codes16, mulberry32(3)), { build: () => chain(10, 10), pA: () => 0.5, yieldUi: () => Promise.resolve() }, () => {}, () => false))!;
  const order = revealOrder(t);
  expect(order).toHaveLength(12);
  expect(order[0]).toBe('0:0');
  expect(order.indexOf('1:0')).toBeGreaterThan(order.indexOf('0:7'));
});

test('the bracket scrolls sideways and the panel stays above the host badge (review focus 5)', () => {
  const css = readFileSync('src/ui/styles.css', 'utf8');
  expect(css).toMatch(/\.bracket-scroll\s*{[^}]*overflow-x:\s*auto/);
  expect(css).toMatch(/\.panel\s*{[^}]*bottom:[^;]*var\(--host-badge/);
});
