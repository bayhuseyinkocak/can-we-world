import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseData } from '../src/data/load';
import { buildPickIndex, countryAt, lonLatToVec3, uvToLonLat } from '../src/globe/pick';

const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
const index = buildPickIndex(data.features, [{ code: 'va', lonLat: [12.4534, 41.9029] }]);

describe('countryAt', () => {
  test.each([
    ['tr', [32.85, 39.93]],
    ['fr', [2.35, 48.86]],
    ['va', [12.4534, 41.9029]],
    ['fj', [179.9, -16.6]],
    ['br', [-47.9, -15.8]],
    ['ru', [37.6, 55.75]],
  ] as const)('%s', (code, ll) => {
    expect(countryAt([ll[0], ll[1]], index)).toBe(code);
  });
  test('enclave Lesotho inside South Africa', () => {
    expect(countryAt([28.2, -29.6], index)).toBe('ls');
  });
  test('open ocean is null', () => {
    expect(countryAt([-30, 30], index)).toBeNull();
  });
});

describe('uv and vectors', () => {
  test('uvToLonLat', () => {
    expect(uvToLonLat(0.5, 0.5)).toEqual([0, 0]);
    expect(uvToLonLat(0, 1)).toEqual([-180, 90]);
  });
  test('lonLatToVec3 matches three.js SphereGeometry layout', () => {
    const a = lonLatToVec3([0, 0]);
    expect(a.x).toBeCloseTo(1);
    expect(a.y).toBeCloseTo(0);
    expect(a.z).toBeCloseTo(0);
    const b = lonLatToVec3([90, 0]);
    expect(b.z).toBeCloseTo(-1);
    expect(lonLatToVec3([0, 90]).y).toBeCloseTo(1);
  });
});
