import { expect, test } from 'vitest';
import { watchHostBadge } from '../src/ui/hostBadge';

test('reserves room at the bottom when the host injects its badge', async () => {
  document.body.innerHTML = '';
  watchHostBadge(document);
  expect(document.body.style.getPropertyValue('--host-badge')).toBe('');
  const f = document.createElement('iframe');
  f.id = 'nl-badge-frame';
  document.body.append(f);
  await new Promise((r) => setTimeout(r, 0));
  expect(document.body.style.getPropertyValue('--host-badge')).toBe('64px');
});
