import { test, expect } from '@playwright/test';
import { burstAt, CLIMAX } from '../src/renderer/burst';
import { createView, ellipseOf, project } from '../src/renderer/view';

test('facing the viewer, the plane is the screen', () => {
  const [x, y] = project(createView(0), 0.3, -0.7);
  expect(x).toBeCloseTo(0.3);
  expect(y).toBeCloseTo(-0.7);
});

test('tilt is clamped, and nonsense means none', () => {
  expect(createView(500)).toEqual(createView(70));
  expect(createView(-20)).toEqual(createView(0));
  expect(createView(NaN)).toEqual(createView(0));
});

test('at every tilt the gauge stays on the canvas and on its ellipse', () => {
  for (const tilt of [0, 20, 45, 60, 70]) {
    const view = createView(tilt);
    const [a, b, cy] = ellipseOf(view, 0.82);
    for (let i = 0; i < 36; i++) {
      const t = (i * Math.PI) / 18;
      const [x, y] = project(view, 0.82 * Math.cos(t), 0.82 * Math.sin(t));
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.86);
      expect((x / a) ** 2 + ((y - cy) / b) ** 2).toBeCloseTo(1, 5);
    }
  }
});

test('the burst draws in, flashes, then burns everything away', () => {
  expect(burstAt(-1)).toMatchObject({ scale: 1, flash: 0, light: 0, dissolve: 0 });
  expect(burstAt(CLIMAX * 0.9).scale).toBeLessThan(0.95);
  expect(burstAt(CLIMAX).flash).toBeGreaterThan(0.8);
  expect(burstAt(0.45)).toMatchObject({ dissolve: 0 });
  expect(burstAt(0.45).light).toBeGreaterThan(0.9);
  expect(burstAt(1)).toMatchObject({ flash: 0, shock: 0, dissolve: 1 });
  expect(burstAt(1).light).toBeCloseTo(0);
});
