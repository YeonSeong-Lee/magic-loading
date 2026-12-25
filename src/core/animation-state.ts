import type { MagicCircleParams, AnimationState } from './types.js';
import { chantSchedule } from './chant.js';

export const REVEAL_DURATION = 0.9; // seconds for the draw-on inscription
/** burstPhase units: 1 = climax reached, then fade out until BURST_END. */
export const BURST_RISE = 0.5; // seconds per burstPhase unit
export const BURST_END = 1.3;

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
    shown: 0,
    inscription: [0, 0, 0, 0],
    gaugeOpacity: 0,
    motes: 0,
    finished: false,
  };
}

/**
 * Advance the animation one frame. Shared by both shader backends so timing is
 * identical. `ringOpacities`/`ringRotations` index the four groups.
 * `still` (reduced motion) jumps straight to the target drawing.
 */
export function computeAnimationState(
  params: MagicCircleParams,
  s: AnimationState,
  now: number,
  dt: number,
  still = false,
): void {
  if (s.finished) {
    s.ringOpacities.fill(0);
    s.gaugeOpacity = 0;
    s.motes = 0;
    s.glowIntensity = 0;
    s.corePulse = 0;
    return;
  }

  advanceShown(s, dt, still);
  s.inscription = chantSchedule(s.shown);

  if (s.burstPhase >= 0) {
    updateBurst(params, s, dt);
  } else if (s.indeterminate) {
    updateIndeterminate(params, s, now, dt);
  } else {
    updateDeterminate(params, s, dt);
  }
}

export function progressOf(s: AnimationState): number {
  const p = s.max > 0 ? s.value / s.max : 0;
  return Math.max(0, Math.min(1, p));
}

function advanceShown(s: AnimationState, dt: number, still: boolean): void {
  const bursting = s.burstPhase >= 0;
  const target = bursting || s.indeterminate ? 1 : progressOf(s);
  if (still) {
    s.shown = target;
  } else if (s.indeterminate && !bursting) {
    s.shown = Math.min(1, s.shown + dt / REVEAL_DURATION);
  } else {
    // Glide, so a jump in value is drawn rather than popped in. A burst
    // hurries whatever is still undrawn.
    s.shown += (target - s.shown) * (1 - Math.exp(-dt * (bursting ? 20 : 6)));
    if (Math.abs(target - s.shown) < 0.0005) s.shown = target;
  }
}

function updateDeterminate(params: MagicCircleParams, s: AnimationState, dt: number): void {
  const p = s.shown;

  // Progress is told by how much is drawn, not by brightness.
  s.ringOpacities.fill(1);
  s.gaugeOpacity = 1;
  s.motes = p > 0 ? 0.3 + 0.7 * p : 0;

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
  s.gaugeOpacity = 0.7;
  s.motes = 0.7;
  s.glowIntensity = 0.35 + 0.25 * Math.sin(time * Math.PI * 0.5);
  s.corePulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 0.5);
}

function updateBurst(params: MagicCircleParams, s: AnimationState, dt: number): void {
  s.burstPhase += dt / BURST_RISE;
  const bp = s.burstPhase;

  if (bp >= 1) {
    const fadeP = Math.min(1, (bp - 1) / (BURST_END - 1));
    const alpha = 1 - fadeP;
    for (let i = 0; i < GROUP_COUNT; i++) {
      s.ringOpacities[i] = alpha;
      s.ringRotations[i] += 70 * dt * params.rotationDirections[i];
    }
    s.gaugeOpacity = alpha;
    s.motes = alpha;
    s.glowIntensity = 3 * alpha;
    s.corePulse = alpha;
    if (bp >= BURST_END) {
      s.burstPhase = -1;
      s.finished = true;
    }
    return;
  }

  for (let i = 0; i < GROUP_COUNT; i++) {
    s.ringOpacities[i] = 1;
    s.ringRotations[i] += (45 + 70 * bp) * dt * params.rotationDirections[i];
  }
  s.gaugeOpacity = 1;
  s.motes = 1;
  s.glowIntensity = 1 + 2 * bp;
  s.corePulse = 1;
}
