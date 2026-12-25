/**
 * Choreography of the completion burst. `phase` runs 0..1 over the burst, or is
 * negative when none is playing: the circle draws in, flashes, throws a
 * shockwave and light, then burns away into sparks.
 */
export interface Burst {
  /** Size of the whole circle. */
  scale: number;
  flash: number;
  shockRadius: number;
  shock: number;
  /** Pillar of light (tilted) or rays (face-on), 0..1. */
  light: number;
  /** How far the light has shot out, 0..1. */
  reach: number;
  /** How much of the circle has burned away, 0..1. */
  dissolve: number;
}

/** When the wind-up ends and the flash hits. */
export const CLIMAX = 0.18;

export function burstAt(phase: number): Burst {
  if (phase < 0) return { scale: 1, flash: 0, shockRadius: 0, shock: 0, light: 0, reach: 0, dissolve: 0 };
  const windup = clamp(phase / CLIMAX);
  const after = Math.max(0, phase - CLIMAX);
  const hit = phase >= CLIMAX ? 1 : 0;
  const spread = clamp(after / 0.5);
  const reach = easeOut(clamp(after / 0.25));
  return {
    scale: hit ? 0.9 + 0.1 * easeOut(clamp(after / 0.15)) : 1 - 0.1 * windup * windup,
    flash: hit ? 0.9 * (1 - clamp(after / 0.25)) ** 2 : 0.15 * windup * windup,
    shockRadius: easeOut(spread),
    shock: hit * 1.8 * (1 - spread),
    light: reach * (1 - ease(clamp((phase - 0.5) / 0.45))),
    reach,
    dissolve: clamp((phase - 0.5) / 0.45),
  };
}

export const clamp = (x: number): number => Math.max(0, Math.min(1, x));
export const ease = (t: number): number => t * t * (3 - 2 * t);
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
