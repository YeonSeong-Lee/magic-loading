import type { MagicCircleParams, AnimationState } from './types.js';

export const REVEAL_DURATION = 0.8; // seconds for the draw-on inscription

export function createState(params: MagicCircleParams): AnimationState {
  return {
    value: 0,
    max: 1,
    indeterminate: true,
    ringOpacities: new Array(params.ringCount).fill(0.15),
    ringRotations: new Array(params.ringCount).fill(0),
    ringRotationSpeeds: new Array(params.ringCount).fill(10),
    glowIntensity: 0,
    corePulse: 0,
    polyOpacity: 0.15,
    centerOpacity: 0.15,
    reveal: 0,
    burstPhase: -1,
  };
}

/**
 * Advance the animation one frame. Mirrors the original SVG Animator timing so
 * both backends (and any future renderer) share a single source of truth.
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
  const { ringCount } = params;

  for (let i = 0; i < ringCount; i++) {
    const threshold = (i + 1) / (ringCount + 2);
    const ringP = Math.max(0, Math.min(1, (p - threshold * 0.5) / (1 - threshold * 0.5)));
    s.ringOpacities[i] = 0.15 + 0.85 * ringP;
  }

  const baseSpeed = 10 + 40 * p;
  for (let i = 0; i < ringCount; i++) {
    s.ringRotationSpeeds[i] = baseSpeed * (1 - i * 0.15);
    s.ringRotations[i] += s.ringRotationSpeeds[i] * dt * params.rotationDirections[i];
  }

  s.glowIntensity = p * p;
  s.corePulse = p * p;
  s.polyOpacity = 0.15 + 0.85 * Math.max(0, Math.min(1, (p - 0.5) * 2));
  s.centerOpacity = 0.15 + 0.85 * p;
}

function updateIndeterminate(
  params: MagicCircleParams,
  s: AnimationState,
  now: number,
  dt: number,
): void {
  const { ringCount } = params;
  const time = now / 1000;

  for (let i = 0; i < ringCount; i++) {
    const phase = (i * Math.PI * 2) / ringCount;
    s.ringOpacities[i] = 0.3 + 0.4 * Math.sin(time * Math.PI + phase);
  }

  for (let i = 0; i < ringCount; i++) {
    s.ringRotations[i] += 20 * dt * params.rotationDirections[i];
  }

  s.glowIntensity = 0.3 + 0.3 * Math.sin(time * Math.PI * 0.5);
  s.corePulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 0.5);
  s.polyOpacity = 0.3 + 0.3 * Math.sin(time * Math.PI * 0.7);
  s.centerOpacity = 0.4 + 0.3 * Math.sin(time * Math.PI * 0.3);
}

function updateBurst(params: MagicCircleParams, s: AnimationState, dt: number): void {
  s.burstPhase += dt / 0.5; // 0.5s rising burst
  const bp = s.burstPhase;

  if (bp >= 1) {
    const fadeP = Math.min(1, (bp - 1) / 0.3);
    const alpha = 1 - fadeP;
    for (let i = 0; i < params.ringCount; i++) {
      s.ringOpacities[i] = alpha;
      s.ringRotations[i] += 80 * dt * params.rotationDirections[i];
    }
    s.glowIntensity = 3 * alpha;
    s.corePulse = alpha;
    s.polyOpacity = alpha;
    s.centerOpacity = alpha;
    if (bp >= 1.3) {
      s.burstPhase = -1;
    }
    return;
  }

  for (let i = 0; i < params.ringCount; i++) {
    s.ringOpacities[i] = 1;
    s.ringRotations[i] += (50 + 80 * bp) * dt * params.rotationDirections[i];
  }
  s.glowIntensity = 1 + 2 * bp;
  s.corePulse = 1;
  s.polyOpacity = 1;
  s.centerOpacity = 1;
}
