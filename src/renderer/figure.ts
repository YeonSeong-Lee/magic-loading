/**
 * Geometry that is the same for every pixel of a frame, worked out here once
 * rather than per pixel (and per shading language).
 */

const TAU = Math.PI * 2;

export const MAX_STAR_EDGES = 9;
export const MOTE_COUNT = 16;

/**
 * Write the edges of star polygon {points/step} in drawing order, one vec4
 * (from.xy, to.xy) each. {8/2}, {9/3}... are several separate polygons, traced
 * one after another.
 */
export function packStar(
  out: Float32Array,
  at: number,
  points: number,
  step: number,
  radius: number,
  rot: number,
): void {
  const loopLength = points % step === 0 ? points / step : points;
  for (let k = 0; k < points; k++) {
    const from = (k * step + Math.floor(k / loopLength)) % points;
    const to = (from + step) % points;
    for (const [i, vertex] of [from, to].entries()) {
      const angle = Math.PI / 2 + rot - (TAU * vertex) / points; // clockwise from the top
      out[at + k * 4 + i * 2] = radius * Math.cos(angle);
      out[at + k * 4 + i * 2 + 1] = radius * Math.sin(angle);
    }
  }
}

/** Motes of light drifting up through the circle, each on its own loop: (x, y, brightness, _). */
export function packMotes(out: Float32Array, at: number, time: number, strength: number): void {
  for (let i = 0; i < MOTE_COUNT; i++) {
    const cycle = time * (0.1 + 0.13 * fract(i * 0.755)) + fract(i * 0.618);
    const phase = fract(cycle);
    const x = fract(i * 0.618 + Math.floor(cycle) * 0.382) * 1.5 - 0.75;
    out[at + i * 4] = x + 0.03 * Math.sin(phase * 9 + i);
    out[at + i * 4 + 1] = -0.75 + 1.6 * phase;
    out[at + i * 4 + 2] = strength * smoothstep(0, 0.2, phase) * (1 - smoothstep(0.55, 1, phase));
  }
}

const fract = (x: number): number => x - Math.floor(x);

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
