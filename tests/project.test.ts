import { describe, expect, test } from 'vitest';
import { coverFit, isTiny, lonLatBoxToPx } from '../src/globe/project';

describe('coverFit', () => {
  test('covers the box keeping aspect, centered', () => {
    const r = coverFit({ w: 4, h: 3 }, { x: 0, y: 0, width: 100, height: 100 });
    expect(r.x).toBeCloseTo(-16.667, 2);
    expect(r.y).toBeCloseTo(0);
    expect(r.width).toBeCloseTo(133.333, 2);
    expect(r.height).toBeCloseTo(100);
  });
  test('wide box', () => {
    const r = coverFit({ w: 4, h: 3 }, { x: 10, y: 10, width: 400, height: 100 });
    expect(r.width).toBeCloseTo(400);
    expect(r.height).toBeCloseTo(300);
    expect(r.y).toBeCloseTo(-90);
  });
});

describe('coverFit with stretch', () => {
  test('very wide box stretches flag up to the limit', () => {
    const r = coverFit({ w: 4, h: 3 }, { x: 0, y: 0, width: 400, height: 100 }, 2.5);
    // target aspect 4, flag 4/3 → stretched to 4/3·2.5 = 3.33, then covers
    expect(r.height).toBeCloseTo(120);
    expect(r.width).toBeCloseTo(400);
  });
  test('box within stretch limit is filled exactly', () => {
    const r = coverFit({ w: 4, h: 3 }, { x: 0, y: 0, width: 200, height: 100 }, 2.5);
    expect(r).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });
});

describe('lonLatBoxToPx', () => {
  test('normal box', () => {
    const b = lonLatBoxToPx([[0, 0], [90, 45]], 3600, 1800);
    expect(b).toEqual({ x: 1800, y: 450, width: 900, height: 450 });
  });
  test('antimeridian-crossing box', () => {
    const b = lonLatBoxToPx([[170, -20], [-170, -10]], 3600, 1800);
    expect(b.x).toBeCloseTo(3500);
    expect(b.width).toBeCloseTo(200);
    expect(b.y).toBeCloseTo(1000);
    expect(b.height).toBeCloseTo(100);
  });
});

describe('isTiny', () => {
  test('threshold 36 px²', () => {
    expect(isTiny(30)).toBe(true);
    expect(isTiny(40)).toBe(false);
  });
});
