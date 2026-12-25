import { test, expect } from '@playwright/test';
import { hashToParams } from '../src/core/hash';
import { packStar } from '../src/renderer/figure';
import { STYLES, VARIANTS } from '../src/core/variants';

const texts = Array.from({ length: 300 }, (_, i) => `text ${i}`);

test('the same text and variant always give the same circle', () => {
  expect(hashToParams('Loading...', 'seal')).toEqual(hashToParams('Loading...', 'seal'));
  expect(hashToParams('Loading...')).toEqual(hashToParams('Loading...', 'auto'));
});

test('an explicit variant is honored; an unknown one falls back to auto', () => {
  for (const variant of VARIANTS) expect(hashToParams('x', variant).variant).toBe(variant);
  expect(hashToParams('x', 'nope' as any)).toEqual(hashToParams('x'));
});

test('auto reaches every style, and each style reaches all of its figures', () => {
  expect(new Set(texts.map((t) => hashToParams(t).variant)).size).toBe(VARIANTS.length);
  for (const variant of VARIANTS) {
    const seen = new Set(texts.map((t) => hashToParams(t, variant)).map((p) => `${p.starPoints}/${p.starStep}`));
    expect(seen.size).toBe(STYLES[variant].stars.length);
  }
});

test('every style keeps the gauge at the same radius', () => {
  for (const { proportions } of Object.values(STYLES)) {
    const sum = Object.values(proportions).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(0.65, 6);
  }
});

test('stars are traced edge by edge, one closed polygon after another', () => {
  for (const [points, step, polygons] of [[5, 2, 1], [6, 2, 2], [7, 3, 1], [8, 2, 2], [8, 3, 1], [9, 3, 3]]) {
    const out = new Float32Array(points * 4);
    packStar(out, 0, points, step, 1, 0);
    const vertex = (i: number) => `${out[i].toFixed(3)},${out[i + 1].toFixed(3)}`;
    const starts = Array.from({ length: points }, (_, k) => vertex(k * 4));
    const jumps = starts.filter((_, k) => k > 0 && vertex(k * 4) !== vertex(k * 4 - 2)).length;
    expect(new Set(starts).size, `{${points}/${step}} visits every point`).toBe(points);
    expect(jumps + 1, `{${points}/${step}} polygons`).toBe(polygons);
  }
});
