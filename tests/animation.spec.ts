import { test, expect } from '@playwright/test';
import { chantSchedule } from '../src/core/chant';
import { createState, computeAnimationState } from '../src/core/animation-state';
import { hashToParams } from '../src/core/hash';

const params = hashToParams('test');
const run = (s: ReturnType<typeof createState>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) computeAnimationState(params, s, t * 1000, 1 / 60);
};

test('chant starts empty, ends complete, and never goes backwards', () => {
  expect(chantSchedule(0)).toEqual([0, 0, 0, 0]);
  expect(chantSchedule(1)).toEqual([1, 1, 1, 1]);
  let prev = chantSchedule(0);
  for (let i = 1; i <= 200; i++) {
    const next = chantSchedule(i / 200);
    next.forEach((v, ring) => {
      expect(v).toBeGreaterThanOrEqual(prev[ring]);
      expect(v).toBeLessThanOrEqual(1);
    });
    prev = next;
  }
});

test('a jump in value is drawn gradually, then settles exactly', () => {
  const s = createState(params);
  s.indeterminate = false;
  s.value = 0.8;
  run(s, 0.05);
  expect(s.shown).toBeGreaterThan(0);
  expect(s.shown).toBeLessThan(0.5);
  run(s, 3);
  expect(s.shown).toBe(0.8);
});

test('reduced motion (dt = 0) shows the value immediately', () => {
  const s = createState(params);
  s.indeterminate = false;
  s.value = 0.4;
  computeAnimationState(params, s, 0, 0);
  expect(s.shown).toBe(0.4);
});

test('a burst finishes drawing the circle, then leaves it gone', () => {
  const s = createState(params);
  s.indeterminate = false;
  s.value = 0.2;
  run(s, 2);
  s.burstPhase = 0;
  run(s, 0.45);
  expect(s.shown).toBeGreaterThan(0.99);
  run(s, 1);
  expect(s.finished).toBe(true);
  expect(s.ringOpacities).toEqual([0, 0, 0, 0]);
});
