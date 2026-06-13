import type { MagicCircleParams, AnimationState } from './types.js';

export const REVEAL_DURATION = 0.9; // seconds for the draw-on inscription

/** Rotating groups: [star, teeth, band0, band1]. */
export const GROUP_COUNT = 4;

export function createState(_params: MagicCircleParams): AnimationState {
  return {
    value: 0,
    max: 1,
    indeterminate: true,
    ringOpacities: new Array(GROUP_COUNT).fill(0.15),
    ringRotations: new Array(GROUP_COUNT).fill(0),
    ringRotationSpeeds: new Array(GROUP_COUNT).fill(10),
    glowIntensity: 0,
    corePulse: 0,
    polyOpacity: 0.15,
    centerOpacity: 0.15,
    reveal: 0,
    burstPhase: -1,
  };
}

/**
 * Advance the animation one frame. Shared by both shader backends so timing is
 * identical. `ringOpacities`/`ringRotations` index the four groups.
 */
export function computeAnimationState(
  params: MagicCircleParams,
  s: AnimationState,
  now: number,
  dt: number,
): void {
  if (s.burstPhase >= 0) {
    updateBurst(params, s, dt);
  } else if (s.indeterminate) {
    updateIndeterminate(params, s, now, dt);
  } else {
    updateDeterminate(params, s, dt);
  }
}

function progressOf(s: AnimationState): number {
  const p = s.max > 0 ? s.value / s.max : 0;
  return Math.max(0, Math.min(1, p));
}

function updateDeterminate(params: MagicCircleParams, s: AnimationState, dt: number): void {
  const p = progressOf(s);

  for (let i = 0; i < GROUP_COUNT; i++) {
    const threshold = (i + 1) / (GROUP_COUNT + 2);
    const groupP = Math.max(0, Math.min(1, (p - threshold * 0.5) / (1 - threshold * 0.5)));
    s.ringOpacities[i] = 0.15 + 0.85 * groupP;
  }

  const baseSpeed = 8 + 34 * p;
  for (let i = 0; i < GROUP_COUNT; i++) {
    s.ringRotationSpeeds[i] = baseSpeed * (1 - i * 0.12);
    s.ringRotations[i] += s.ringRotationSpeeds[i] * dt * params.rotationDirections[i];
  }

  s.glowIntensity = p * p;
  s.corePulse = p * p;
}

function updateIndeterminate(
  params: MagicCircleParams,
  s: AnimationState,
  now: number,
  dt: number,
): void {
  const time = now / 1000;
  for (let i = 0; i < GROUP_COUNT; i++) {
    const phase = (i * Math.PI * 2) / GROUP_COUNT;
    s.ringOpacities[i] = 0.45 + 0.35 * Math.sin(time * Math.PI * 0.8 + phase);
    s.ringRotations[i] += 16 * dt * params.rotationDirections[i];
  }
  s.glowIntensity = 0.35 + 0.25 * Math.sin(time * Math.PI * 0.5);
  s.corePulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 0.5);
}

function updateBurst(params: MagicCircleParams, s: AnimationState, dt: number): void {
  s.burstPhase += dt / 0.5; // 0.5s rising burst
  const bp = s.burstPhase;

  if (bp >= 1) {
    const fadeP = Math.min(1, (bp - 1) / 0.3);
    const alpha = 1 - fadeP;
    for (let i = 0; i < GROUP_COUNT; i++) {
      s.ringOpacities[i] = alpha;
      s.ringRotations[i] += 70 * dt * params.rotationDirections[i];
    }
    s.glowIntensity = 3 * alpha;
    s.corePulse = alpha;
    if (bp >= 1.3) s.burstPhase = -1;
    return;
  }

  for (let i = 0; i < GROUP_COUNT; i++) {
    s.ringOpacities[i] = 1;
    s.ringRotations[i] += (45 + 70 * bp) * dt * params.rotationDirections[i];
  }
  s.glowIntensity = 1 + 2 * bp;
  s.corePulse = 1;
}
